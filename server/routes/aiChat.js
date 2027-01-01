// routes/aiChat.js

const express = require('express');
const router = express.Router();
const { auth } = require('../middleware/auth');
const aiService = require('../services/aiService');
const responsePatterns = require('../utils/responseHelper');
const { APIError, catchAsync } = require('../utils/APIError');
const { logger } = require('../utils/errorHandler');
const { validationChains } = require('../utils/validationRules');
const { validationResult, body, param } = require('express-validator');
const { readOperationsLimiter, writeOperationsLimiter } = require('../utils/rateLimitUtils');
const { auditLog } = require('../utils/auditLogger');
const conversationService = require('../services/conversationService');
const { AICHAT_CONVERSATIONS_DEFAULT, AICHAT_CONVERSATIONS_MAX, AICHAT_MESSAGES_DEFAULT, AICHAT_MESSAGES_MAX } = require('../constants/pagination');
const {
  VALID_INTENTS,
  INTENT_SUGGESTIONS,
  AI_MODEL_CONFIG,
  ERROR_MESSAGES,
  HEALTH_STATUS,
  FEATURES
} = require('../config/aiChatConstants');

// Apply rate limiting
router.use(readOperationsLimiter);

/**
 * A question asked in a conversation is asked in the person's own: what was said before goes
 * with it to the AI and the answer is kept there. Another person's answers as one that isn't there.
 */
const refuseAnothersConversation = async (conversationId, userId) => {
  if (conversationId && !(await conversationService.getConversation(conversationId, userId))) {
    throw APIError.notFound('Conversation not found');
  }
};

/**
 * POST /api/ai/chat
 * Main chat endpoint — cognitive agent with tool use, memory, and domain expertise.
 */
router.post('/chat', [
  writeOperationsLimiter,
  auth(['ACCESS_AI_CHAT']),
  ...validationChains.validateMessage
], catchAsync(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw APIError.validation('Validation error', errors.array());
  }

  const { message, conversationId } = req.body;
  await refuseAnothersConversation(conversationId, req.user.id);

  const useConversation = FEATURES.CONVERSATION_PERSISTENCE && conversationId;

  const result = await aiService.chat(message, req.user.id, conversationId).catch(error => {
    if (error.isApiError) throw error; // it already says what the person can do
    if (error.error?.type === 'insufficient_quota') {
      throw APIError.rateLimitExceeded(ERROR_MESSAGES.AI_SERVICE_UNAVAILABLE);
    }
    throw APIError.operationFailed(ERROR_MESSAGES.FAILED_TO_GENERATE);
  });

  // Persist user + assistant messages and trigger summarization
  if (useConversation) {
    // Save user message first, then assistant response
    await conversationService.addMessage(conversationId, 'user', message);
    await conversationService.addMessage(conversationId, 'assistant', result.response, {
      agentMetadata: result.context.agentMetadata,
      toolResults: result.context.toolResults,
      proposals: result.context.proposals
    });

    // Non-blocking: summarize + auto-title in background
    conversationService.summarizeIfNeeded(conversationId).catch(e =>
      logger.warn('Background summarization failed', { error: e.message })
    );

    // Auto-title on first exchange (messageCount will be 2 after user + assistant)
    const conv = await conversationService.getConversation(conversationId, req.user.id);
    if (conv && conv.messageCount <= 2 && conv.title === 'New Conversation') {
      conversationService.generateTitle(conversationId).catch(e =>
        logger.warn('Background title generation failed', { error: e.message })
      );
    }
  }

  logger.info('AI chat response generated', {
    userId: req.user.id,
    intent: result.context.intent,
    riskTier: result.context.riskTier || null,
    messageLength: message.length,
    responseLength: result.response.length,
    usedTools: result.context.usedTools || false,
    toolCount: result.context.toolResults?.length || 0,
    conversationId: conversationId || null,
    pipeline: result.context.agentMetadata?.mode || 'v1'
  });

  // Audit log CRITICAL/HIGH risk tier interactions (safety-significant)
  const riskTier = result.context.riskTier;
  if (riskTier === 'CRITICAL' || riskTier === 'HIGH') {
    auditLog(req, {
      action: 'AI_SAFETY_QUERY',
      category: 'system',
      entityType: 'MerlinConversation',
      entityId: conversationId || 'no_conversation',
      entityName: `AI ${riskTier} risk query`,
      after: {
        riskTier,
        intent: result.context.intent,
        riskFactors: result.context.riskFactors,
        sufficiencyVerdict: result.context.agentMetadata?.sufficiencyVerdict,
        messagePreview: message.slice(0, 200),
        pipeline: result.context.agentMetadata?.pipeline || 'pipeline_v2'
      }
    });
  }

  responsePatterns.success(res, {
    response: result.response,
    context: result.context,
    conversationId: conversationId || null
  }, 'Response generated successfully');
}));

/**
 * POST /api/ai/chat/stream
 * SSE streaming version of the chat endpoint.
 * Streams status updates, tool results, and response tokens in real-time.
 */
router.post('/chat/stream', [
  writeOperationsLimiter,
  auth(['ACCESS_AI_CHAT']),
  ...validationChains.validateMessage
], catchAsync(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ status: 'error', message: 'Validation error', errors: errors.array() });
  }

  const { message, conversationId } = req.body;
  // (before the stream opens, so it can still be refused with a status)
  await refuseAnothersConversation(conversationId, req.user.id);

  const { initSSE } = require('../utils/sseHelper');
  const sse = initSSE(req, res);

  try {
    sse.send('status', { message: 'Analyzing your request...', phase: 'analyzing' });
    await aiService.chatStream(message, req.user.id, conversationId, sse);

    logger.info('AI chat stream completed', {
      userId: req.user.id,
      messageLength: message.length,
      conversationId: conversationId || null,
      pipeline: FEATURES.PIPELINE_V2 ? 'v2' : 'v1'
    });
  } catch (error) {
    logger.error('SSE chat error', { error: error.message, userId: req.user.id });
    sse.send('error', {
      message: error.message || 'Failed to generate response',
      code: error.error?.type === 'insufficient_quota' ? 'QUOTA_EXCEEDED' : (error.isApiError && error.code) || 'CHAT_ERROR'
    });
  } finally {
    sse.close();
  }
}));

/**
 * POST /api/ai/resolution-suggestions
 * Get AI-suggested resolution data for an issue.
 * Analyzes issue description, work notes, and similar past issues to suggest
 * root cause, actions taken, and specific details for the resolution form.
 */
router.post('/resolution-suggestions', [
  writeOperationsLimiter,
  auth(['MANAGE_AI_CHAT']),
  body('issueId').isMongoId().withMessage('Valid issue ID required'),
  body('lineId').isMongoId().withMessage('Valid line ID required')
], catchAsync(async (req, res) => {
  if (!FEATURES.RESOLUTION_SUGGESTIONS) {
    throw APIError.operationFailed('Resolution suggestions feature is not enabled');
  }

  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw APIError.validation('Validation error', errors.array());
  }

  const { issueId } = req.body;

  const Issue = require('../models/Issue');
  const issue = await Issue.findById(issueId)
    .populate('line', 'name')
    .populate('workNotes.createdBy', 'name');

  if (!issue) {
    throw APIError.notFound('Issue not found');
  }

  const resolutionSuggestionService = require('../services/resolutionSuggestionService');
  const suggestions = await resolutionSuggestionService.suggestResolution(issue);

  logger.info('Resolution suggestions generated', {
    userId: req.user.id,
    issueId,
    suggestedRootCauses: suggestions.suggestedRootCause.length,
    suggestedActions: suggestions.suggestedActions.length,
    hasPatternAlert: !!suggestions.patternAlert
  });

  responsePatterns.success(res, suggestions, 'Resolution suggestions generated');
}));

/**
 * GET /api/ai/insights/summary
 * Get AI-generated insights summary
 */
router.get('/insights/summary', [
  auth(['ACCESS_AI_CHAT']),
  ...validationChains.validateOptionalLineId
], catchAsync(async (req, res) => {
  // The rules above were declared but never checked
  const inputErrors = validationResult(req);
  if (!inputErrors.isEmpty()) {
    throw APIError.validation('Validation error', inputErrors.array());
  }

  const { lineId, timeRange = 7 } = req.query;

  const filters = {
    lineId: lineId !== 'all' ? lineId : null,
    timeRange: parseInt(timeRange)
  };

  const insights = await aiService.generateInsightsSummary(filters);

  logger.info('AI insights generated', {
    userId: req.user.id,
    filters,
    recommendationCount: insights.recommendations.length,
    alertCount: insights.alerts.length
  });

  responsePatterns.success(res, insights, 'Insights generated successfully');
}));

/**
 * GET /api/ai/suggestions/:intent
 * Get context-aware suggestions based on intent
 */
router.get('/suggestions/:intent', [
  auth(['ACCESS_AI_CHAT'])
], catchAsync(async (req, res) => {
  const { intent } = req.params;

  if (!VALID_INTENTS.includes(intent)) {
    throw APIError.validation(ERROR_MESSAGES.INVALID_INTENT);
  }

  responsePatterns.success(res, {
    intent,
    suggestions: INTENT_SUGGESTIONS[intent] || []
  }, 'Suggestions retrieved successfully');
}));

/**
 * GET /api/ai/health
 * Check AI service health
 */
router.get('/health', auth(['ACCESS_AI_CHAT']), catchAsync(async (req, res) => {
  const { llmRouter } = require('../services/llm');

  const health = {
    status: HEALTH_STATUS.OPERATIONAL,
    features: FEATURES,
    cacheStatus: aiService.isCacheValid() ? 'warm' : 'cold',
    lastCacheUpdate: aiService.cache.lastUpdate,
    configuration: {
      model: AI_MODEL_CONFIG.MODEL,
      maxTokens: AI_MODEL_CONFIG.MAX_TOKENS,
      temperature: AI_MODEL_CONFIG.TEMPERATURE
    },
    providers: llmRouter.getRegisteredProviders(),
    circuitBreakers: llmRouter.getCircuitBreakerStatus?.() || {}
  };

  responsePatterns.success(res, health, 'AI service is operational');
}));

/**
 * GET /api/ai/usage
 * Get aggregated AI token usage and cost summary.
 * Superadmin only.
 */
router.get('/usage', auth(['MANAGE_AI_CHAT']), catchAsync(async (req, res) => {
  const { costTracker } = require('../services/llm');
  const { from, to, groupBy = 'model' } = req.query;

  const summary = await costTracker.getUsageSummary({
    from: from || new Date(Date.now() - 30 * 24 * 60 * 60 * 1000), // Default: last 30 days
    to: to || new Date(),
    groupBy
  });

  responsePatterns.success(res, summary, 'Usage summary retrieved');
}));

/**
 * GET /api/ai/usage/conversation/:conversationId
 * Get cost breakdown for a specific conversation.
 * Superadmin only.
 */
router.get('/usage/conversation/:conversationId', auth(['MANAGE_AI_CHAT']), catchAsync(async (req, res) => {
  const { costTracker } = require('../services/llm');
  const { conversationId } = req.params;

  const cost = await costTracker.getConversationCost(conversationId);
  responsePatterns.success(res, cost, 'Conversation cost retrieved');
}));

// ============================================================================
// Conversation endpoints
// ============================================================================

/**
 * GET /api/ai/conversations
 * List user's conversations, newest first.
 */
router.get('/conversations', auth(['ACCESS_AI_CHAT']), catchAsync(async (req, res) => {
  const { limit = AICHAT_CONVERSATIONS_DEFAULT, offset = 0 } = req.query;

  const result = await conversationService.getUserConversations(req.user.id, {
    limit: Math.min(parseInt(limit) || AICHAT_CONVERSATIONS_DEFAULT, AICHAT_CONVERSATIONS_MAX),
    offset: parseInt(offset) || 0
  });

  responsePatterns.success(res, result, 'Conversations retrieved');
}));

/**
 * POST /api/ai/conversations
 * Create a new conversation.
 */
router.post('/conversations', [
  writeOperationsLimiter,
  auth(['ACCESS_AI_CHAT'])
], catchAsync(async (req, res) => {
  const conversation = await conversationService.createConversation(req.user.id);

  auditLog(req, {
    action: 'CREATE',
    category: 'system',
    entityType: 'MerlinConversation',
    entityId: conversation._id,
    entityName: conversation.title || 'New Conversation',
    after: { title: conversation.title, userId: req.user.id }
  });

  responsePatterns.success(res, conversation, 'Conversation created', 201);
}));

/**
 * GET /api/ai/conversations/:conversationId/messages
 * Get paginated messages for a conversation.
 */
router.get('/conversations/:conversationId/messages', [
  auth(['ACCESS_AI_CHAT']),
  param('conversationId').isMongoId().withMessage('Valid conversation ID required')
], catchAsync(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw APIError.validation('Validation error', errors.array());
  }

  const { conversationId } = req.params;
  const { limit = AICHAT_MESSAGES_DEFAULT, before } = req.query;

  // Verify ownership
  const conversation = await conversationService.getConversation(conversationId, req.user.id);
  if (!conversation) {
    throw APIError.notFound('Conversation not found');
  }

  const messages = await conversationService.getMessages(conversationId, {
    limit: Math.min(parseInt(limit) || AICHAT_MESSAGES_DEFAULT, AICHAT_MESSAGES_MAX),
    before
  });

  responsePatterns.success(res, { messages, conversationId }, 'Messages retrieved');
}));

/**
 * PATCH /api/ai/conversations/:conversationId
 * Update a conversation (archive, rename).
 */
router.patch('/conversations/:conversationId', [
  writeOperationsLimiter,
  auth(['ACCESS_AI_CHAT']),
  param('conversationId').isMongoId().withMessage('Valid conversation ID required')
], catchAsync(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw APIError.validation('Validation error', errors.array());
  }

  const { conversationId } = req.params;
  const { action, title } = req.body;

  let result;
  if (action === 'archive') {
    result = await conversationService.archiveConversation(conversationId, req.user.id);
  } else if (title) {
    result = await conversationService.renameConversation(conversationId, req.user.id, title);
  } else {
    throw APIError.validation('Provide action ("archive") or title');
  }

  if (!result) {
    throw APIError.notFound('Conversation not found');
  }

  auditLog(req, {
    action: 'UPDATE',
    category: 'system',
    entityType: 'MerlinConversation',
    entityId: conversationId,
    entityName: result.title || String(conversationId),
    after: action === 'archive' ? { archived: true } : { title }
  });

  responsePatterns.success(res, result, 'Conversation updated');
}));

module.exports = router;
