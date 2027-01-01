// services/aiService.js - Smart AI Service that understands context

const { logger } = require('../utils/errorHandler');
const Issue = require('../models/Issue');
const Line = require('../models/Line');
const User = require('../models/User');
const Asset = require('../models/Asset');
const {
  AI_MODEL_CONFIG,
  THRESHOLDS,
  FEATURES
} = require('../config/aiChatConstants');

const embeddingService = require('./embeddingService');
const { llmRouter } = require('./llm');
const { searchRegex, looseNamePattern } = require('../utils/textSearch');
const { saidBy } = require('./fieldService');

class AIService {
  constructor() {
    this.cache = {
      lastUpdate: null,
      data: null
    };
    this.cacheValidityMs = 5 * 60 * 1000; // 5 minutes
    // MerlinKnowledge cache now lives in shared merlinKnowledgeLoader.js
  }

  /**
   * Check if cache is valid
   */
  isCacheValid() {
    if (!this.cache.lastUpdate) return false;
    return (Date.now() - this.cache.lastUpdate) < this.cacheValidityMs;
  }

  /**
   * Invalidate the insights cache
   */
  invalidateCache() {
    this.cache.lastUpdate = null;
    this.cache.data = null;
  }

  /**
   * Load active MerlinKnowledge entries from DB, filtered by role.
   * Delegates to shared merlinKnowledgeLoader (used by agents too).
   */
  async getMerlinKnowledge(roleKey) {
    const knowledgeLoader = require('./merlinKnowledgeLoader');
    return knowledgeLoader.getMerlinKnowledge(roleKey);
  }

  /**
   * Invalidate the MerlinKnowledge cache (called after CRUD operations)
   */
  invalidateKnowledgeCache() {
    const knowledgeLoader = require('./merlinKnowledgeLoader');
    knowledgeLoader.invalidateCache();
  }

  /**
   * Main chat — routes to Pipeline V2 (tiered trust) or V1 (cognitive agent)
   * based on FEATURES.PIPELINE_V2 flag.
   */
  async chat(message, userId, conversationId = null) {
    if (FEATURES.PIPELINE_V2) {
      return this._chatV2(message, userId, conversationId);
    }
    return this._chatV1(message, userId, conversationId);
  }

  /**
   * V1: Cognitive agent with domain expertise (original path).
   */
  async _chatV1(message, userId, conversationId = null) {
    const { getCognitiveAgent } = require('./agents');
    const contextEngine = require('./contextEngine');

    try {
      const contextObject = await contextEngine.buildContext(userId, conversationId);
      const cognitiveContext = contextEngine.toOrchestratorContext(contextObject);

      const user = await User.findById(userId)
        .populate({
          path: 'dynamicRole',
          populate: { path: 'permissions', match: { deletedAt: null } }
        })
        .populate({
          path: 'additionalRoles',
          populate: { path: 'permissions', match: { deletedAt: null } }
        });
      const userPermissions = this._collectPermissions(user);

      const result = await getCognitiveAgent().execute({
        userMessage: message,
        context: cognitiveContext,
        userPermissions
      });

      return {
        response: result.content,
        context: {
          intent: 'cognitive',
          hasRealtimeData: result.toolResults.length > 0,
          dataPoints: {},
          toolResults: result.toolResults,
          proposals: result.proposals,
          usedTools: result.toolResults.length > 0 || result.proposals.length > 0,
          agentMetadata: {
            mode: 'cognitive',
            model: result.model,
            durationMs: result.durationMs,
            toolCallCount: result.toolResults.length,
            usage: result.usage
          },
          timestamp: new Date().toISOString()
        }
      };
    } catch (error) {
      logger.error('AI chat error (V1)', { error: error.message, userId });
      throw error;
    }
  }

  /**
   * V2: Tiered trust pipeline, shared by chat() and chatStream().
   * Context → hard block → Intent → Risk → clarification → Retrieve → Evidence →
   * Sufficiency → Generate (with the read tools on every tier) → PostProcess.
   * The risk tier decides how strictly Merlin answers, not whether it may look data up
   *; the tools only return what the person's permissions allow.
   * @param {Object} [events] - progress for streaming: status(message, phase), risk(tier, factors)
   * @returns {Promise<{response: string, context: Object}>}
   */
  async _chatV2(message, userId, conversationId = null, events = {}) {
    const contextEngine = require('./contextEngine');
    const intentEngine = require('./intentEngine');
    const { scoreRisk, checkHardBlock, RISK_TIERS } = require('./riskScorer');
    const documentRetrievalService = require('./documentRetrievalService');
    const dataRetrievalService = require('./dataRetrievalService');
    const { assembleEvidence } = require('./evidenceAssembler');
    const { checkSufficiency, VERDICTS } = require('./sufficiencyGate');
    const { buildGenerationPrompt } = require('../config/promptTemplates');
    const { postProcess } = require('./responsePostProcessor');
    const { MODEL_ASSIGNMENTS } = require('./llm/modelConfig');

    const status = events.status || (() => {});
    const reportRisk = events.risk || (() => {});
    const startTime = Date.now();

    // The answer and what the client and conversation history keep with it
    const reply = (response, { intent, riskTier, riskFactors = [], toolResults = [], proposals = [], agentMetadata }) => ({
      response,
      context: {
        intent,
        riskTier,
        riskFactors,
        hasRealtimeData: toolResults.length > 0,
        dataPoints: {},
        toolResults,
        proposals,
        usedTools: toolResults.length > 0 || proposals.length > 0,
        agentMetadata: { mode: 'pipeline_v2', ...agentMetadata, durationMs: Date.now() - startTime },
        timestamp: new Date().toISOString()
      }
    });

    try {
      // ── Phase 1: Context Assembly ──
      status('Building context...', 'context');
      const contextObject = await contextEngine.buildContext(userId, conversationId);

      // ── Hard-block check (after context, before retrieval/LLM) ──
      // Uses full contextObject: conversation history, user profile, operational state
      const hardBlock = checkHardBlock(message, contextObject);
      if (hardBlock.blocked) {
        logger.info('Hard-blocked safety question', { reason: hardBlock.reason, userId });
        const riskFactors = [`hard_block:${hardBlock.reason}`];
        reportRisk(RISK_TIERS.CRITICAL, riskFactors);
        return reply(hardBlock.response, {
          intent: 'safety_inquiry',
          riskTier: RISK_TIERS.CRITICAL,
          riskFactors,
          agentMetadata: { pipeline: 'hard_block', reason: hardBlock.reason }
        });
      }

      // ── Phase 2: Intent + Risk Classification ──
      status('Analyzing intent...', 'intent');
      const intentResult = await intentEngine.analyzeIntent(message, contextObject);
      intentResult._originalMessage = message; // Preserve for risk scorer safety keyword check

      const riskAssessment = scoreRisk(intentResult, contextObject);
      const { riskTier } = riskAssessment;
      reportRisk(riskTier, riskAssessment.factors);
      const base = { intent: intentResult.intent, riskTier, riskFactors: riskAssessment.factors };

      // ── Phase 2.5: Clarification Gate ──
      // Short-circuit vague queries (e.g. "mixer not working" with no line/symptoms)
      // before wasting retrieval + LLM tokens on data the user hasn't scoped yet.
      const { assessClarificationNeed } = require('./contextSufficiency');
      const clarification = assessClarificationNeed(intentResult, contextObject, message);

      if (clarification.needsClarification) {
        const { IDENTITY } = require('../config/cognitiveIdentity');
        const { buildTerminologyPromptSection, buildLanguagePromptSection } = require('./plantSettingsService');

        const clarificationPrompt = `${IDENTITY}${await buildTerminologyPromptSection()}${await buildLanguagePromptSection(contextObject.user?.language)}

The user said: "${message}"
Their intent appears to be: ${intentResult.intent}

You need more context before you can help. ${clarification.suggestedQuestion}

Ask a brief, natural clarifying question — like a veteran colleague would. Be specific about what you need (which machine, what symptoms).
Do NOT attempt to answer the question. Do NOT list possible causes. Do NOT include safety warnings.
Keep your response to 1-3 sentences maximum.`;

        const clarificationResponse = await llmRouter.chat({
          model: MODEL_ASSIGNMENTS.cognitive,
          messages: [
            { role: 'system', content: clarificationPrompt },
            { role: 'user', content: message }
          ],
          temperature: 0.4,
          maxTokens: 200,
          purpose: 'chat'
        });

        const responseText = clarificationResponse.content?.trim() || 'Which machine is this on, and what exactly is happening?';
        return reply(responseText, { ...base, agentMetadata: { pipeline: 'clarification', reason: clarification.reason } });
      }

      // ── Phase 3: Retrieval Orchestration (parallel) ──
      status('Retrieving data...', 'retrieval');
      const dataPlan = intentResult.dataPlan || {};
      const needsDocs = dataPlan.needsDocuments || intentResult.intent === 'document_lookup';
      const inventoryPattern = /\b(list|how many|count|all\s+doc|available\s+doc|what\s+doc|show.*doc)/i;

      // Validate intent line names — real line names contain a number and are short.
      // If intent provides garbage (LLM hallucinated a description), fall back to focusedLines.
      const intentLines = dataRetrievalService.realLineNames(dataPlan.entities?.lines);
      const docLineNames = intentLines.length > 0
        ? intentLines
        : (contextObject.conversation?.focusedLines || []);

      const [dataResults, documentResults] = await Promise.all([
        dataRetrievalService.retrieve(intentResult, contextObject, riskTier),
        needsDocs
          ? documentRetrievalService.search(
              message,
              docLineNames,
              riskTier,
              {
                includeInventory: inventoryPattern.test(message),
                includeSimilarIssues: dataPlan.needsSimilarIssues,
                includeDiagnosticTrees: intentResult.intent === 'troubleshooting'
              }
            )
          : Promise.resolve({ chunks: [], similarIssues: [], diagnosticTrees: [], inventory: null, _meta: {} })
      ]);

      // ── Phase 4: Evidence Assembly ──
      const evidencePackage = assembleEvidence({
        dataResults,
        documentResults,
        contextObject,
        riskAssessment,
        intentResult
      });

      // ── Phase 5: Sufficiency Gate ──
      const sufficiencyResult = checkSufficiency(evidencePackage);

      // If gate blocks (CRITICAL/HIGH insufficient), return safe response directly
      if (sufficiencyResult.verdict === VERDICTS.SAFE_RESPONSE) {
        return reply(sufficiencyResult.safeResponse, {
          ...base,
          agentMetadata: { pipeline: 'safe_response', riskTier, sufficiencyVerdict: sufficiencyResult.verdict }
        });
      }

      // ── Phase 5.5: Context Sufficiency ──
      // Purely situational: does the query have enough operational context (line,
      // component) to serve document content confidently?
      const { assessContextSufficiency } = require('./contextSufficiency');
      const contextSufficiency = assessContextSufficiency(intentResult, contextObject);

      // ── Phase 6: Response Generation ──
      status('Generating response...', 'generation');
      const systemPrompt = await buildGenerationPrompt({
        riskTier,
        evidencePackage,
        sufficiencyResult,
        contextObject,
        intentResult,
        contextSufficiency
      });

      // Build messages
      const messages = [{ role: 'system', content: systemPrompt }];

      // Add conversation history
      const recentMessages = contextObject.conversation?.recentMessages || [];
      for (const msg of recentMessages) {
        messages.push({ role: msg.role, content: msg.content });
      }
      // Attach work note photos as vision content blocks if available
      const workNotePhotos = (evidencePackage.data?.work_notes?.notes || [])
        // Only a photo with a web address of its own (Cloudinary): one on this server's disk or
        // in its S3 is a path, which OpenAI refuses, and the whole question with it. The note's
        // text is in the evidence either way.
        .filter(n => /^https?:\/\//.test(n.photo || ''))
        .slice(0, 3); // Cap at 3 images to control cost

      if (workNotePhotos.length > 0) {
        const contentBlocks = [{ type: 'text', text: message }];
        for (const note of workNotePhotos) {
          contentBlocks.push({
            type: 'text',
            text: `[Work note photo from ${note.author}, ${note.createdAt ? new Date(note.createdAt).toLocaleDateString() : 'unknown date'}: "${note.text}"]`
          });
          contentBlocks.push({
            type: 'image_url',
            image_url: { url: note.photo }
          });
        }
        messages.push({ role: 'user', content: contentBlocks });
      } else {
        messages.push({ role: 'user', content: message });
      }

      // Tools available at this tier, limited to what the person may see
      const userContext = { userId, permissions: contextObject.user?.permissions || [] };
      const tools = this._getV2Tools(riskTier, userContext.permissions);
      const temperature = riskTier === RISK_TIERS.CRITICAL ? 0.2 : riskTier === RISK_TIERS.HIGH ? 0.3 : 0.4;

      const llmResponse = await llmRouter.chat({
        model: MODEL_ASSIGNMENTS.cognitive,
        messages,
        temperature,
        maxTokens: this._getMaxTokens(riskTier, intentResult),
        tools: tools.length > 0 ? tools : undefined,
        toolChoice: tools.length > 0 ? 'auto' : undefined,
        purpose: 'chat'
      });

      // Let Merlin look things up, then answer
      const { responseText, toolResults, proposals } = await this._handleToolLoop(llmResponse, messages, tools, userContext, { temperature });

      // Enrich evidence with tool-fetched data so post-processor can verify claims
      this._enrichEvidenceFromToolResults(evidencePackage, toolResults);

      // ── Phase 7: Post-Processing ──
      const { getSettings } = require('./plantSettingsService');
      const answerLanguage = contextObject.user?.language || (await getSettings()).defaultLanguage || 'en';
      const postProcessed = postProcess(responseText, evidencePackage, { proposals, language: answerLanguage });

      return reply(postProcessed.response, {
        ...base,
        toolResults,
        proposals: postProcessed.proposals,
        agentMetadata: {
          riskTier,
          sufficiencyVerdict: sufficiencyResult.verdict,
          verificationLog: postProcessed.verificationLog,
          usage: llmResponse.usage
        }
      });
    } catch (error) {
      logger.error('AI chat error (V2)', { error: error.message, userId });
      throw error;
    }
  }

  /**
   * Determine maxTokens for generation based on risk tier and response style.
   * High-risk queries get more room for careful responses.
   * Response style (from IntentEngine) scales output length for normal queries.
   */
  _getMaxTokens(riskTier, intentResult) {
    const { RISK_TIERS } = require('./riskScorer');

    // High-risk queries always get full room
    if ([RISK_TIERS.CRITICAL, RISK_TIERS.HIGH].includes(riskTier)) {
      return 2000;
    }

    // Scale by detailLevel for non-critical queries
    const detailLevel = intentResult?.responseStyle?.detailLevel || 'standard';
    const tokensByDetail = { summary: 600, standard: 1200, detailed: 2000 };
    return tokensByDetail[detailLevel] || 1200;
  }

  /**
   * The tools Merlin may call at a risk tier, limited to the person's permissions.
   * Every tier can read the plant's data: looking things up is never the
   * risk, making them up is. Higher tiers lose the memory and proposal tools.
   */
  _getV2Tools(riskTier, permissions = []) {
    const { RISK_TIERS } = require('./riskScorer');
    const { getAvailableTools } = require('./merlinTools');

    const readTools = ['query_data', 'get_line_context', 'get_line_parameters', 'get_diagnostic_tree', 'search_everything', 'get_statistics', 'query_work_notes'];
    const memoryTools = ['remember_insight', 'recall_memories', 'observe_user'];
    const proposalTools = ['propose_pm_task', 'propose_issue_update', 'flag_recurring_pattern', 'propose_safety_action', 'propose_training_assignment'];

    const allowedByTier = {
      [RISK_TIERS.CRITICAL]: readTools,
      [RISK_TIERS.HIGH]: [...readTools, 'remember_insight', 'observe_user']
    };
    const allowed = allowedByTier[riskTier] || [...readTools, ...memoryTools, ...proposalTools];

    return getAvailableTools(permissions).filter(schema => allowed.includes(schema.function?.name));
  }

  /**
   * Run Merlin's tool calls until it answers. Tools go through merlinTools.execute,
   * which checks the person's permissions and trims large results.
   * @returns {Promise<{responseText: string, toolResults: Array, proposals: Array}>}
   */
  async _handleToolLoop(llmResponse, messages, tools, userContext, { temperature = 0.4, maxRounds = 4 } = {}) {
    const { MODEL_ASSIGNMENTS } = require('./llm/modelConfig');
    const { execute, summarizeToolResult } = require('./merlinTools');
    const toolResults = [];
    const proposals = [];
    let current = llmResponse;

    for (let round = 0; current.hasToolCalls && round < maxRounds; round++) {
      messages.push(current.toMessage());
      for (const call of current.toolCalls) {
        const { result, type } = await execute(call.name, call.arguments || {}, userContext);
        if (type === 'proposal' && result?.proposalType) proposals.push(result);
        if (type === 'read') {
          toolResults.push({ toolName: call.name, type, args: call.arguments, summary: summarizeToolResult(call.name, result, call.arguments), rawData: result });
        }
        messages.push({ role: 'tool', tool_call_id: call.id, content: JSON.stringify(result) });
      }

      // After the last round Merlin has to answer with what it found. The tools stay in the
      // request and are switched off: a model that thinks refuses its own earlier turns when
      // the tools they were written with are gone.
      const lastRound = round + 1 >= maxRounds;
      current = await llmRouter.chat({
        model: MODEL_ASSIGNMENTS.cognitive,
        messages,
        tools,
        toolChoice: lastRound ? 'none' : 'auto',
        temperature,
        maxTokens: 2000,
        purpose: 'chat'
      });
    }

    return { responseText: current.content?.trim() || '', toolResults, proposals };
  }

  // ==================== STREAMING ====================

  /**
   * Streaming chat — routes to V2 or V1 based on feature flag.
   */
  async chatStream(message, userId, conversationId = null, sse) {
    if (FEATURES.PIPELINE_V2) {
      return this._chatStreamV2(message, userId, conversationId, sse);
    }
    return this._chatStreamV1(message, userId, conversationId, sse);
  }

  /**
   * V1 Streaming: Cognitive agent → SSE tokens + tool results.
   */
  async _chatStreamV1(message, userId, conversationId = null, sse) {
    const { getCognitiveAgent } = require('./agents');
    const contextEngine = require('./contextEngine');

    try {
      // Phase 1: Context Engine
      sse.send('status', { message: 'Building context...', phase: 'context' });
      const contextObject = await contextEngine.buildContext(userId, conversationId);
      const cognitiveContext = contextEngine.toOrchestratorContext(contextObject);

      // Collect user permissions
      const user = await User.findById(userId)
        .populate({
          path: 'dynamicRole',
          populate: { path: 'permissions', match: { deletedAt: null } }
        })
        .populate({
          path: 'additionalRoles',
          populate: { path: 'permissions', match: { deletedAt: null } }
        });
      const userPermissions = this._collectPermissions(user);

      // Execute cognitive agent
      sse.send('status', { message: 'Thinking...', phase: 'thinking' });
      const result = await getCognitiveAgent().execute({
        userMessage: message,
        context: cognitiveContext,
        userPermissions
      });

      // Send tool results as they were collected
      for (const toolResult of result.toolResults) {
        sse.send('tool_result', { ...toolResult, agentId: 'cognitive_agent' });
      }
      for (const proposal of result.proposals) {
        sse.send('proposal', { ...proposal, agentId: 'cognitive_agent' });
      }

      // Send response as token burst (agent already has complete response)
      this._sendTextAsTokens(sse, result.content);

      // Send agent metadata
      const agentMetadata = {
        mode: 'cognitive',
        model: result.model,
        durationMs: result.durationMs,
        toolCallCount: result.toolResults.length,
        usage: result.usage
      };
      sse.send('agent_metadata', agentMetadata);

      // Persist conversation
      await this._persistStreamedConversation(conversationId, userId, message, result.content, {
        toolResults: result.toolResults,
        proposals: result.proposals,
        agentMetadata
      });

      sse.send('done', {
        conversationId,
        fullText: result.content,
        context: {
          intent: 'cognitive',
          toolResults: result.toolResults,
          proposals: result.proposals,
          agentMetadata,
          timestamp: new Date().toISOString()
        }
      });
    } catch (error) {
      logger.error('AI chatStream V1 error', { error: error.message, userId });
      throw error;
    }
  }

  /**
   * V2 Streaming: runs the same pipeline as chat() (_chatV2), reporting its progress
   * over SSE, then sends the answer as a token burst and saves the conversation.
   */
  async _chatStreamV2(message, userId, conversationId = null, sse) {
    try {
      const { response, context } = await this._chatV2(message, userId, conversationId, {
        status: (text, phase) => sse.send('status', { message: text, phase }),
        risk: (riskTier, factors) => sse.send('risk_tier', { riskTier, factors })
      });
      const { toolResults, proposals, agentMetadata } = context;

      for (const tr of toolResults) {
        sse.send('tool_result', { ...tr, agentId: 'pipeline_v2' });
      }
      for (const p of proposals) {
        sse.send('proposal', { ...p, agentId: 'pipeline_v2' });
      }
      this._sendTextAsTokens(sse, response);
      sse.send('agent_metadata', agentMetadata);

      await this._persistStreamedConversation(conversationId, userId, message, response, { toolResults, proposals, agentMetadata });

      sse.send('done', { conversationId, fullText: response, context });
    } catch (error) {
      logger.error('AI chatStream V2 error', { error: error.message, userId });
      throw error;
    }
  }

  // ==================== STREAMING HELPERS ====================

  /**
   * Collect user permissions from populated roles into a flat array.
   */
  _collectPermissions(user) {
    const permissionSet = new Set();
    if (user.dynamicRole?.permissions) {
      user.dynamicRole.permissions.forEach(p => {
        if (p && p.key) permissionSet.add(p.key.toUpperCase());
      });
    }
    if (user.additionalRoles) {
      user.additionalRoles.forEach(role => {
        if (role?.permissions) {
          role.permissions.forEach(p => {
            if (p && p.key) permissionSet.add(p.key.toUpperCase());
          });
        }
      });
    }
    return Array.from(permissionSet);
  }

  /**
   * Enrich the evidence package with data fetched during the tool loop
   * so the post-processor can verify claims against it.
   */
  _enrichEvidenceFromToolResults(evidencePackage, toolResults) {
    if (!toolResults?.length || !evidencePackage?.data) return;

    for (const tr of toolResults) {
      if (!tr.rawData) continue;
      const toolName = tr.toolName;

      if (toolName === 'query_data' && tr.rawData.collection) {
        // Merge collection results into the appropriate evidence domain
        const domain = tr.rawData.collection;
        if (!evidencePackage.data[domain]) {
          evidencePackage.data[domain] = tr.rawData.results || tr.rawData;
        }
      } else if (toolName === 'get_line_context' && tr.rawData.line) {
        if (!evidencePackage.data.lines) {
          evidencePackage.data.lines = {};
        }
        evidencePackage.data.lines._toolLoopEnriched = true;
        evidencePackage.data.lines.list = [
          ...(evidencePackage.data.lines.list || []),
          tr.rawData.line
        ];
      } else if (toolName === 'get_statistics' && tr.rawData) {
        // Statistics fetched before the question was read are one object; keep both
        evidencePackage.data.statistics = [].concat(evidencePackage.data.statistics || [], tr.rawData);
      }
    }
  }

  /**
   * Send a pre-computed text as a burst of token events (Strategy A).
   * Splits into ~4-word chunks for progressive client rendering.
   */
  _sendTextAsTokens(sse, text) {
    if (!text) return;
    const words = text.split(/(\s+)/); // Split preserving whitespace
    let chunk = '';
    let wordCount = 0;

    for (const word of words) {
      chunk += word;
      if (word.trim()) wordCount++;
      if (wordCount >= 4) {
        sse.send('token', { text: chunk });
        chunk = '';
        wordCount = 0;
      }
    }
    // Send remaining
    if (chunk) {
      sse.send('token', { text: chunk });
    }
  }

  /**
   * Persist user + assistant messages for a streamed conversation.
   * Triggers background summarization and auto-titling.
   */
  async _persistStreamedConversation(conversationId, userId, userMessage, assistantText, metadata = {}) {
    if (!conversationId || !FEATURES.CONVERSATION_PERSISTENCE) return;

    try {
      const conversationService = require('./conversationService');

      await conversationService.addMessage(conversationId, 'user', userMessage);
      await conversationService.addMessage(conversationId, 'assistant', assistantText, {
        agentMetadata: metadata.agentMetadata,
        toolResults: metadata.toolResults,
        proposals: metadata.proposals
      });

      // Background: summarize + auto-title
      conversationService.summarizeIfNeeded(conversationId).catch(e =>
        logger.warn('Background summarization failed', { error: e.message })
      );

      const conv = await conversationService.getConversation(conversationId, userId);
      if (conv && conv.messageCount <= 2 && conv.title === 'New Conversation') {
        conversationService.generateTitle(conversationId).catch(e =>
          logger.warn('Background title generation failed', { error: e.message })
        );
      }

      // Update user relationship profile (fire-and-forget)
      if (conv) {
        const userProfileService = require('./userProfileService');
        const topicTypes = (conv.activeTopics || []).map(t => t.topic).filter(Boolean);
        userProfileService.updateAfterConversation(userId, {
          focusedLines: conv.focusedLines || [],
          activeTopics: conv.activeTopics || [],
          messageCount: conv.messageCount || 0,
          topicTypes
        }).catch(e =>
          logger.warn('Background user profile update failed', { error: e.message })
        );
      }
    } catch (err) {
      logger.error('Failed to persist streamed conversation', { error: err.message, conversationId });
    }
  }

  /**
   * Let AI analyze what the user is really asking for
   */
  async analyzeUserRequest(message) {
    try {
      const analysisPrompt = `Analyze this manufacturing facility question and extract key information:

Question: "${message}"

Extract:
1. What type of information they're looking for (e.g., historical data, current status, patterns, specific issues)
2. Any specific machines, timeframes, or keywords mentioned
3. Whether they need troubleshooting help, performance analysis, or general information
4. Key terms that might appear in our database (even with variations or typos)

Respond in JSON format:
{
  "intent": "primary intent",
  "keywords": ["list", "of", "relevant", "terms"],
  "lines": ["any", "line", "names"],
  "timeframe": "mentioned timeframe or null",
  "needsHistoricalData": true/false,
  "needsCurrentStatus": true/false,
  "needsPatternAnalysis": true/false
}`;

      const analysisResponse = await llmRouter.chat({
        model: AI_MODEL_CONFIG.MODEL,
        messages: [
          { role: "system", content: "You are analyzing questions about a manufacturing facility." },
          { role: "user", content: analysisPrompt }
        ],
        temperature: AI_MODEL_CONFIG.ANALYSIS_TEMPERATURE,
        maxTokens: AI_MODEL_CONFIG.ANALYSIS_MAX_TOKENS,
        responseFormat: { type: 'json_object' },
        purpose: 'analysis'
      });

      let responseText = analysisResponse.content?.trim();

      // Strip markdown fences if present (belt-and-suspenders)
      if (responseText.startsWith('```')) {
        responseText = responseText.replace(/^```(?:json)?\s*/, '').replace(/\s*```$/, '');
      }

      try {
        return JSON.parse(responseText);
      } catch (e) {
        // Fallback if JSON parsing fails
        return {
          intent: "general",
          keywords: message.toLowerCase().split(' ').filter(w => w.length > 3),
          needsHistoricalData: true,
          needsCurrentStatus: true,
          needsPatternAnalysis: false
        };
      }
    } catch (error) {
      logger.error('Failed to analyze user request', { error: error.message });
      return {
        intent: "general",
        keywords: [],
        needsHistoricalData: true,
        needsCurrentStatus: true
      };
    }
  }

  /**
   * Gather all relevant data based on AI's analysis
   */
  async gatherRelevantData(analysis, originalMessage) {
    const data = {
      timestamp: new Date(),
      query: originalMessage,
      analysis: analysis
    };

    try {
      // Check if asking for top lines or time-based analysis
      const isAskingForTopLines = /top\s+\d*\s*machines?|which.*machines?.*most/i.test(originalMessage);
      const hasTimeframe = /last\s+\d+\s+days?|past\s+\d+\s+days?|in\s+the\s+last/i.test(originalMessage);

      if (isAskingForTopLines || hasTimeframe) {
        // Extract timeframe from message
        const timeframeMatch = originalMessage.match(/(?:last|past)\s+(\d+)\s+days?/i);
        const days = timeframeMatch ? parseInt(timeframeMatch[1]) : 7;
        data.timebasedData = await this.getTimeBasedData(`last ${days} days`);
      }

      // Always get some current status
      if (analysis.needsCurrentStatus) {
        data.currentStatus = await this.getCurrentSystemStatus();
      }

      // Get historical data if needed
      if (analysis.needsHistoricalData || analysis.keywords.length > 0) {
        // Search for relevant issues (resolved + active)
        const issueResults = await this.searchIssues(analysis.keywords, originalMessage);
        data.relevantIssues = issueResults.resolved;
        data.activeIssues = issueResults.active;

        // Get resolution patterns from resolved issues only
        data.resolutionPatterns = await this.getResolutionPatterns(data.relevantIssues);
      }

      // Get pattern analysis if needed
      if (analysis.needsPatternAnalysis) {
        data.trends = await this.analyzeTrends();
        data.commonProblems = await this.getCommonProblems();
      }

      // Get line-specific data if lines mentioned
      if (analysis.lines && analysis.lines.length > 0) {
        data.lineData = await this.getLineSpecificData(analysis.lines);
      }

      // Get asset/equipment data if keywords or lines mentioned
      if ((analysis.keywords?.length > 0) || (analysis.lines?.length > 0)) {
        data.assetData = await this.getAssetData(analysis.keywords, analysis.lines);
      }

      // Get diagnostic decision trees if keywords or lines mentioned
      if ((analysis.keywords?.length > 0) || (analysis.lines?.length > 0)) {
        try {
          const lineIds = data.lineData?.lines?.map(m => m._id) || [];
          data.diagnosticTrees = await this.getDiagnosticTrees(analysis.keywords, lineIds);
        } catch (error) {
          logger.error('Diagnostic tree lookup failed', { error: error.message });
          data.diagnosticTrees = [];
        }
      }

      // Search knowledge base (asset documents, manuals, etc.)
      try {
        data.knowledgeResults = await embeddingService.searchKnowledge(originalMessage);
      } catch (error) {
        logger.error('Knowledge search failed in gatherRelevantData', { error: error.message });
        data.knowledgeResults = [];
      }

      return data;
    } catch (error) {
      logger.error('Error gathering data', { error: error.message });
      return data;
    }
  }

  /**
   * Search issues using Atlas Vector Search (semantic similarity).
   * Falls back to keyword regex search if vector search returns nothing
   * (e.g., index not ready, embeddings not backfilled yet).
   */
  async searchIssues(keywords, originalQuery) {
    try {
      // Search resolved issues (for past solutions / root cause patterns)
      let resolved = [];
      try {
        resolved = await embeddingService.searchSimilarIssues(originalQuery);
        if (resolved.length === 0) {
          logger.info('Vector search empty, falling back to keyword search', { keywords });
          resolved = await this.searchIssuesKeyword(keywords);
        } else {
          logger.info('Vector search returned results', { count: resolved.length, query: originalQuery });
        }
      } catch (error) {
        logger.error('Resolved issue search failed', { error: error.message });
        resolved = await this.searchIssuesKeyword(keywords);
      }

      // Search active issues (open, in_progress, long_term_action)
      const active = await this.searchActiveIssues(keywords);

      return { resolved, active };
    } catch (error) {
      logger.error('Error in searchIssues', { error: error.message });
      return { resolved: [], active: [] };
    }
  }

  /**
   * Search for active (open/in_progress/long_term_action) issues matching keywords.
   * These are the issues people are asking about RIGHT NOW.
   */
  async searchActiveIssues(keywords) {
    try {
      const activeStatuses = ['open', 'in_progress', 'long_term_action'];
      let filter = { status: { $in: activeStatuses } };

      if (keywords && keywords.length > 0) {
        const searchConditions = [];
        keywords.forEach(keyword => {
          searchConditions.push(
            { description: searchRegex(keyword) },
            { additionalComments: searchRegex(keyword) }
          );
        });
        filter = { ...filter, $or: searchConditions };
      }

      return await Issue.find(filter)
        .populate('line', 'name')
        .populate('createdBy', 'name')
        .populate('activeWorkers.technician', 'name')
        .select('description additionalComments status line createdAt activeWorkers monitoring deferral')
        .sort({ createdAt: -1 })
        .limit(10)
        .lean();
    } catch (error) {
      logger.error('Active issue search failed', { error: error.message });
      return [];
    }
  }

  /**
   * Keyword-based fallback search (regex on description/resolution fields).
   * Used when vector search is unavailable or returns no results.
   */
  async searchIssuesKeyword(keywords) {
    try {
      let issues = [];

      if (keywords.length > 0) {
        const searchConditions = [];
        keywords.forEach(keyword => {
          searchConditions.push(
            { description: searchRegex(keyword) },
            { additionalComments: searchRegex(keyword) },
            { 'resolution.additionalComments': searchRegex(keyword) }
          );
        });

        issues = await Issue.find({
          $or: searchConditions,
          status: 'resolved'
        })
        .populate('line', 'name')
        .populate('resolvedBy', 'name')
        .sort({ resolvedAt: -1 })
        .limit(20)
        .lean();
      }

      if (issues.length === 0) {
        issues = await Issue.find({ status: 'resolved' })
          .populate('line', 'name')
          .populate('resolvedBy', 'name')
          .sort({ resolvedAt: -1 })
          .limit(20)
          .lean();
      }

      return issues;
    } catch (error) {
      logger.error('Keyword search fallback failed', { error: error.message });
      return [];
    }
  }

  /**
   * Get resolution patterns from relevant issues
   */
  async getResolutionPatterns(relevantIssues) {
    if (!relevantIssues || relevantIssues.length === 0) {
      return [];
    }

    // Group by root cause and actions
    const patterns = {};

    relevantIssues.forEach(issue => {
      if (issue.resolution?.rootCause) {
        const key = `${issue.resolution.rootCause}|${(issue.resolution.actionsTaken || []).sort().join(',')}`;

        if (!patterns[key]) {
          patterns[key] = {
            rootCause: issue.resolution.rootCause,
            actionsTaken: issue.resolution.actionsTaken || [],
            occurrences: 0,
            examples: [],
            totalResolutionTime: 0,
            lines: new Set()
          };
        }

        patterns[key].occurrences++;
        patterns[key].examples.push({
          description: issue.description,
          additionalComments: issue.additionalComments,
          resolution: issue.resolution.additionalComments,
          resolvedBy: issue.resolvedBy?.map(u => u.name).join(', '),
          resolutionTime: issue.resolvedAt && issue.createdAt ?
            (new Date(issue.resolvedAt) - new Date(issue.createdAt)) : 0
        });

        if (issue.line?._id) {
          patterns[key].lines.add(issue.line.name);
        }

        if (issue.resolvedAt && issue.createdAt) {
          patterns[key].totalResolutionTime += (new Date(issue.resolvedAt) - new Date(issue.createdAt));
        }
      }
    });

    // Convert to array and calculate averages
    return Object.values(patterns)
      .map(pattern => ({
        ...pattern,
        avgResolutionTimeHours: pattern.occurrences > 0 ?
          Math.round(pattern.totalResolutionTime / pattern.occurrences / (1000 * 60 * 60)) : 0,
        lineCount: pattern.lines.size,
        lines: Array.from(pattern.lines),
        examples: pattern.examples.slice(0, 3) // Limit examples
      }))
      .sort((a, b) => b.occurrences - a.occurrences);
  }

  /**
   * Get current system status
   * Uses valid Issue statuses: open, in_progress, resolved, long_term_action
   */
  async getCurrentSystemStatus(filters = {}) {
    try {
      const activeStatuses = ['open', 'in_progress', 'long_term_action'];

      // Build match filter — timeRange is NOT applied here because active issues
      // should be counted regardless of creation date.
      const matchFilter = { status: { $in: activeStatuses } };
      if (filters.lineId) {
        const mongoose = require('mongoose');
        matchFilter.line = new mongoose.Types.ObjectId(filters.lineId);
      }

      const [activeIssues, lineStatus, workDistribution] = await Promise.all([
        // Active issues summary
        Issue.aggregate([
          { $match: matchFilter },
          {
            $group: {
              _id: '$status',
              count: { $sum: 1 },
              lines: { $addToSet: '$line' }
            }
          }
        ]),

        // Line status
        Line.find({ deletedAt: null }).inUse()
          .lean(),

        // Work distribution
        Issue.aggregate([
          {
            $match: {
              status: 'in_progress',
              'activeWorkers.0': { $exists: true }
            }
          },
          { $unwind: '$activeWorkers' },
          {
            $group: {
              _id: '$activeWorkers.technician',
              activeIssues: { $sum: 1 },
              workStatus: { $first: '$activeWorkers.workStatus' }
            }
          }
        ])
      ]);
      // The toolings in each line: the ones that sit right under it in the tree
      const installed = await require('./whatRuns').installedIn(lineStatus.map(m => m._id));

      // Get open issue count per line
      const lineIssues = await Issue.aggregate([
        {
          $match: {
            status: { $in: ['open', 'in_progress'] }
          }
        },
        {
          $group: {
            _id: '$line',
            count: { $sum: 1 }
          }
        }
      ]);

      const issueCountMap = {};
      lineIssues.forEach(item => {
        issueCountMap[item._id] = item.count;
      });

      // Fetch actual issue descriptions for active issues
      const activeIssueDetails = await Issue.find({
        status: { $in: ['open', 'in_progress'] }
      })
      .populate('line', 'name')
      .populate('activeWorkers.technician', 'name')
      .select('description status line activeWorkers createdAt additionalComments')
      .sort({ createdAt: -1 })
      .limit(20)
      .lean();

      return {
        summary: {
          totalActiveIssues: activeIssues.reduce((sum, s) => sum + s.count, 0),
          byStatus: activeIssues.reduce((acc, s) => {
            acc[s._id] = s.count;
            return acc;
          }, {}),
          linesAffected: new Set(activeIssues.flatMap(s => s.lines)).size
        },
        lines: lineStatus.map(m => ({
          name: m.name,
          currentToolings: (installed.get(String(m._id)) || []).map(tooling => tooling.name).join(', ') || 'No tooling',
          openIssues: issueCountMap[m._id] || 0
        })),
        activeIssueDetails,
        workload: workDistribution
      };
    } catch (error) {
      logger.error('Error getting system status', { error: error.message });
      return {};
    }
  }

  /**
   * Analyze trends in the data
   */
  async analyzeTrends() {
    try {
      const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

      const trends = await Issue.aggregate([
        {
          $match: {
            createdAt: { $gte: thirtyDaysAgo }
          }
        },
        {
          $group: {
            _id: {
              date: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } },
              status: '$status'
            },
            count: { $sum: 1 }
          }
        },
        {
          $group: {
            _id: '$_id.date',
            statusCounts: {
              $push: {
                status: '$_id.status',
                count: '$count'
              }
            },
            total: { $sum: '$count' }
          }
        },
        { $sort: { _id: 1 } }
      ]);

      return trends;
    } catch (error) {
      logger.error('Error analyzing trends', { error: error.message });
      return [];
    }
  }

  /**
   * Get common problems based on frequency
   */
  async getCommonProblems() {
    try {
      // Exclude generic/non-actionable root causes from pattern analysis
      const NON_ACTIONABLE_CAUSES = ['unknown', 'other'];
      const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

      const problems = await Issue.aggregate([
        {
          $match: {
            status: 'resolved',
            'resolution.rootCause': { $exists: true, $nin: NON_ACTIONABLE_CAUSES }
          }
        },
        {
          $group: {
            _id: '$resolution.rootCause',
            count: { $sum: 1 },
            recentCount: {
              $sum: { $cond: [{ $gte: ['$createdAt', thirtyDaysAgo] }, 1, 0] }
            },
            avgResolutionTime: {
              $avg: { $subtract: ['$resolvedAt', '$createdAt'] }
            },
            recentOccurrence: { $max: '$createdAt' }
          }
        },
        { $sort: { count: -1 } },
        { $limit: 10 }
      ]);

      return problems.map(p => ({
        rootCause: p._id,
        frequency: p.count,
        recentCount: p.recentCount,
        avgResolutionHours: Math.round(p.avgResolutionTime / (1000 * 60 * 60)),
        lastSeen: p.recentOccurrence,
        trend: this.calculateTrend(p.recentOccurrence, p.count, p.recentCount)
      }));
    } catch (error) {
      logger.error('Error getting common problems', { error: error.message });
      return [];
    }
  }

  /**
   * Calculate if a root cause is trending up or down
   * Compares recent (last 30 days) frequency against the historical average
   */
  calculateTrend(lastOccurrence, totalCount, recentCount) {
    const daysSinceLast = (new Date() - new Date(lastOccurrence)) / (1000 * 60 * 60 * 24);

    // Not seen in over 30 days → decreasing
    if (daysSinceLast > 30) return 'decreasing';

    // If recent count makes up a disproportionately high share of total, it's increasing
    // e.g., 20 recent out of 50 total = 40% of all occurrences in the last month
    if (recentCount >= 3 && totalCount > 0 && (recentCount / totalCount) > 0.2) return 'increasing';

    return 'stable';
  }

  /**
   * Get line-specific data using case-insensitive regex matching
   */
  async getLineSpecificData(lineNames) {
    try {
      // Use case-insensitive regex to fuzzy-match line names
      const regexPatterns = lineNames.map(name => new RegExp(looseNamePattern(name), 'i'));
      const lines = await Line.find({
        $or: regexPatterns.map(pattern => ({ name: pattern }))
      }).lean();

      const lineIds = lines.map(m => m._id);

      const lineIssues = await Issue.find({
        line: { $in: lineIds }
      })
      .populate('line', 'name')
      .populate('activeWorkers.technician', 'name')
      .sort({ createdAt: -1 })
      .limit(50)
      .lean();

      return {
        lines: lines,
        recentIssues: lineIssues,
        stats: this.calculateLineStats(lineIssues)
      };
    } catch (error) {
      logger.error('Error getting machine data', { error: error.message });
      return {};
    }
  }

  /**
   * Calculate statistics for lines
   */
  calculateLineStats(issues) {
    const stats = {};

    issues.forEach(issue => {
      const lineName = issue.line?.name || 'Unknown';

      if (!stats[lineName]) {
        stats[lineName] = {
          total: 0,
          resolved: 0,
          open: 0,
          avgResolutionTime: 0,
          resolutionTimes: []
        };
      }

      stats[lineName].total++;

      if (issue.status === 'resolved') {
        stats[lineName].resolved++;
        if (issue.resolvedAt && issue.createdAt) {
          const resTime = new Date(issue.resolvedAt) - new Date(issue.createdAt);
          stats[lineName].resolutionTimes.push(resTime);
        }
      } else {
        stats[lineName].open++;
      }
    });

    // Calculate averages
    Object.keys(stats).forEach(line => {
      const times = stats[line].resolutionTimes;
      if (times.length > 0) {
        stats[line].avgResolutionTime =
          Math.round(times.reduce((a, b) => a + b, 0) / times.length / (1000 * 60 * 60));
      }
      delete stats[line].resolutionTimes;
    });

    return stats;
  }

  /**
   * Get asset/equipment data from the Asset Tree.
   * Answers questions like "what checkweighers do we use?" or "what equipment is on Line 2?"
   */
  async getAssetData(keywords, lineNames) {
    try {
      const results = { assets: [], lineAssets: [] };

      // If specific lines mentioned, get their linked assets + full descendant tree
      if (lineNames?.length > 0) {
        const regexPatterns = lineNames.map(name =>
          new RegExp(looseNamePattern(name), 'i')
        );
        const lines = await Line.find({
          $or: regexPatterns.map(pattern => ({ name: pattern }))
        }).lean();

        for (const line of lines) {
          // The line is a node of the tree: read it there, with what is under it
          const linkedAssets = await Asset.find({ _id: line._id, deletedAt: null }).populate('assetType', 'name key icon color');
          if (linkedAssets.length > 0) {
            const treeNodes = [];
            for (const asset of linkedAssets) {
              // Walk descendant tree for each top-level linked asset
              const descendants = await asset.getDescendants();
              // getDescendants() doesn't populate assetType — do it manually
              if (descendants.length > 0) {
                await Asset.populate(descendants, { path: 'assetType', select: 'name key' });
              }
              treeNodes.push({
                asset: {
                  name: asset.name,
                  type: asset.assetType?.name,
                  category: asset.assetType?.key,
                  metadata: saidBy(asset.answers),
                  status: asset.status,
                  notes: asset.notes,
                  path: asset.path
                },
                descendants: descendants.map(d => ({
                  name: d.name,
                  type: d.assetType?.name,
                  category: d.assetType?.key,
                  metadata: saidBy(d.answers),
                  status: d.status,
                  notes: d.notes,
                  path: d.path
                }))
              });
            }
            results.lineAssets.push({
              lineName: line.name,
              tree: treeNodes
            });
          }
        }
      }

      // Keyword search across all assets
      if (keywords?.length > 0) {
        const assetKeywordRegex = keywords.map(k => searchRegex(k));
        const searchConditions = [
          ...assetKeywordRegex.map(r => ({ name: r })),
          ...assetKeywordRegex.map(r => ({ description: r })),
          ...assetKeywordRegex.map(r => ({ tags: r }))
        ];

        const matchedAssets = await Asset.find({
          deletedAt: null,
          $or: searchConditions
        })
        .populate('assetType', 'name key')
        .populate('ancestors', 'name role')
        .limit(15)
        .lean();

        results.assets = matchedAssets.map(a => ({
          name: a.name,
          type: a.assetType?.name,
          // The line it is, or is part of
          line: a.role === 'line' ? a.name : a.ancestors?.find(above => above.role === 'line')?.name,
          metadata: saidBy(a.answers),
          status: a.status,
          location: a.location,
          notes: a.notes
        }));
      }

      return results;
    } catch (error) {
      logger.error('Error getting asset data', { error: error.message });
      return { assets: [], lineAssets: [] };
    }
  }

  /**
   * Get diagnostic decision trees relevant to the current query.
   * Matches by triggerKeywords OR linkedLines.
   */
  async getDiagnosticTrees(keywords, lineIds) {
    try {
      const DiagnosticTree = require('../models/DiagnosticTree');
      const query = {};
      const conditions = [];

      if (keywords?.length > 0) {
        const lowerKeywords = keywords.map(k => k.toLowerCase());
        // Exact match on triggerKeywords
        conditions.push({ triggerKeywords: { $in: lowerKeywords } });
        // Also match if any keyword appears as a substring in triggerKeywords (regex)
        const regexPatterns = lowerKeywords
          .filter(k => k.length >= 3) // Only keywords with 3+ chars
          .map(k => new RegExp(k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'));
        if (regexPatterns.length > 0) {
          conditions.push({ triggerKeywords: { $in: regexPatterns } });
        }
      }
      if (lineIds?.length > 0) {
        conditions.push({ linkedLines: { $in: lineIds } });
      }
      if (conditions.length === 0) {
        return [];
      }

      query.$or = conditions;

      const trees = await DiagnosticTree.find(query).lean();
      logger.info('Diagnostic tree lookup', {
        keywordsSearched: keywords,
        lineIdsSearched: lineIds?.length || 0,
        treesFound: trees.length,
        treeNames: trees.map(t => t.name)
      });
      return trees;
    } catch (error) {
      logger.error('Error fetching diagnostic trees', { error: error.message });
      return [];
    }
  }

  /**
   * Format diagnostic trees as indented text for AI prompt injection.
   */
  formatDiagnosticTrees(trees) {
    if (!trees || trees.length === 0) return '';

    const DiagnosticTree = require('../models/DiagnosticTree');
    let output = '';

    for (const tree of trees) {
      output += DiagnosticTree.toFormattedText(tree);
      output += '\n';
    }

    return output;
  }

  /**
   * Get time-based data with proper date parsing
   */
  async getTimeBasedData(timeframe) {
    try {
      // Parse timeframe more accurately
      let startDate = new Date();
      let days = 7; // default

      // Extract number of days from timeframe
      const dayMatch = timeframe.match(/(\d+)\s*day/i);
      if (dayMatch) {
        days = parseInt(dayMatch[1]);
      } else if (timeframe.includes('week')) {
        days = 7;
      } else if (timeframe.includes('month')) {
        days = 30;
      }

      startDate.setDate(startDate.getDate() - days);
      startDate.setHours(0, 0, 0, 0); // Start of day

      // Get all issues in timeframe
      const issues = await Issue.find({
        createdAt: { $gte: startDate }
      })
      .populate('line', 'name')
      .sort({ createdAt: -1 })
      .lean();

      // Get line-wise breakdown
      const lineBreakdown = await Issue.aggregate([
        {
          $match: {
            createdAt: { $gte: startDate }
          }
        },
        {
          $group: {
            _id: '$line',
            totalIssues: { $sum: 1 },
            openIssues: {
              $sum: { $cond: [{ $eq: ['$status', 'open'] }, 1, 0] }
            },
            inProgressIssues: {
              $sum: { $cond: [{ $eq: ['$status', 'in_progress'] }, 1, 0] }
            },
            resolvedIssues: {
              $sum: { $cond: [{ $eq: ['$status', 'resolved'] }, 1, 0] }
            },
            issues: {
              $push: {
                description: '$description',
                status: '$status',
                createdAt: '$createdAt',
                rootCause: '$resolution.rootCause',
                additionalComments: '$additionalComments'
              }
            }
          }
        },
        {
          $lookup: {
            from: Line.collection.name,
            localField: '_id',
            foreignField: '_id',
            as: 'lineData'
          }
        },
        {
          $unwind: '$lineData'
        },
        {
          $project: {
            lineName: '$lineData.name',
            totalIssues: 1,
            openIssues: 1,
            inProgressIssues: 1,
            resolvedIssues: 1,
            issues: { $slice: ['$issues', 5] } // Limit to recent 5 for each line
          }
        },
        { $sort: { totalIssues: -1 } }
      ]);

      return {
        period: timeframe,
        startDate: startDate,
        endDate: new Date(),
        totalIssues: issues.length,
        lineBreakdown: lineBreakdown,
        dailyBreakdown: this.breakdownByDay(issues),
        topLines: lineBreakdown.slice(0, 10)
      };
    } catch (error) {
      logger.error('Error getting time-based data', { error: error.message });
      return {};
    }
  }

  /**
   * Break down issues by day
   */
  breakdownByDay(issues) {
    const breakdown = {};

    issues.forEach(issue => {
      const day = new Date(issue.createdAt).toISOString().split('T')[0];
      if (!breakdown[day]) {
        breakdown[day] = { total: 0, resolved: 0, open: 0 };
      }
      breakdown[day].total++;
      if (issue.status === 'resolved') {
        breakdown[day].resolved++;
      } else {
        breakdown[day].open++;
      }
    });

    return breakdown;
  }

  /**
   * Format a date as a human-readable "time ago" string
   */
  formatTimeAgo(date) {
    if (!date) return 'unknown time';
    const ms = Date.now() - new Date(date).getTime();
    const minutes = Math.floor(ms / 60000);
    if (minutes < 60) return `${minutes}m ago`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours}h ago`;
    const days = Math.floor(hours / 24);
    return `${days}d ago`;
  }

  /**
   * Format system status for prompt
   * Uses valid statuses: open, in_progress, long_term_action
   */
  formatSystemStatus(status) {
    if (!status || !status.summary) return 'No current status data available.';

    let formatted = `ACTIVE ISSUES: ${status.summary.totalActiveIssues}\n`;

    if (status.summary.byStatus) {
      formatted += `- Open: ${status.summary.byStatus.open || 0}\n`;
      formatted += `- In Progress: ${status.summary.byStatus.in_progress || 0}\n`;
      formatted += `- Long-term Action: ${status.summary.byStatus.long_term_action || 0}\n`;
    }

    if (status.lines && status.lines.length > 0) {
      formatted += `\nLINE STATUS:\n`;
      status.lines
        .filter(m => m.openIssues > 0)
        .slice(0, 5)
        .forEach(m => {
          formatted += `- ${m.name}: ${m.status}, ${m.openIssues} open issues\n`;
        });
    }

    // Include actual issue descriptions so the AI can tell users WHAT the issues are
    if (status.activeIssueDetails && status.activeIssueDetails.length > 0) {
      formatted += `\nACTIVE ISSUE DETAILS:\n`;
      status.activeIssueDetails.slice(0, 15).forEach(issue => {
        const lineName = issue.line?.name || 'Unknown';
        const ago = this.formatTimeAgo(issue.createdAt);
        const workers = issue.activeWorkers?.filter(w => w.workStatus === 'working')
          .map(w => w.technician?.name || 'Unknown').join(', ');
        const desc = issue.description?.length > 150
          ? issue.description.slice(0, 150) + '...' : issue.description;
        formatted += `- ${lineName}: [${issue.status.toUpperCase()}] "${desc}" (${ago}`;
        formatted += workers ? `, ${workers} working)\n` : `, no one assigned)\n`;
      });

      // Cross-correlation alert: flag lines with 2+ simultaneous active issues
      const issueCountByLine = {};
      status.activeIssueDetails.forEach(issue => {
        const name = issue.line?.name || 'Unknown';
        issueCountByLine[name] = (issueCountByLine[name] || 0) + 1;
      });
      const multiIssueLines = Object.entries(issueCountByLine)
        .filter(([, count]) => count >= 2)
        .sort((a, b) => b[1] - a[1]);

      if (multiIssueLines.length > 0) {
        formatted += `\nCROSS-CORRELATION ALERT:\n`;
        multiIssueLines.forEach(([name, count]) => {
          formatted += `- ${name} has ${count} simultaneous active issues — analyze for shared root cause\n`;
        });
      }
    }

    return formatted;
  }

  /**
   * Format historical data for prompt
   */
  formatHistoricalData(contextData) {
    let formatted = '';
    // Truncate helper — keeps token usage bounded for free-text fields
    const trunc = (text, max = 200) => text && text.length > max ? text.slice(0, max) + '...' : text;

    if (contextData.relevantIssues && contextData.relevantIssues.length > 0) {
      formatted += `\nFOUND ${contextData.relevantIssues.length} MATCHING ISSUES (showing top 5):\n`;

      contextData.relevantIssues.slice(0, 5).forEach((issue, i) => {
        formatted += `\n[Issue ${i + 1}]\n`;
        formatted += `  Description: ${trunc(issue.description)}\n`;
        if (issue.additionalComments) {
          formatted += `  Details: ${trunc(issue.additionalComments)}\n`;
        }
        formatted += `  Line: ${issue.line?.name || 'Unknown'}\n`;
        formatted += `  Status: ${issue.status}\n`;

        if (issue.resolution) {
          formatted += `  Root Cause: ${issue.resolution.rootCause || 'Not specified'}\n`;
          if (issue.resolution.actionsTaken && issue.resolution.actionsTaken.length > 0) {
            formatted += `  Actions Taken: ${issue.resolution.actionsTaken.join(', ')}\n`;
          }
          if (issue.resolution.additionalComments) {
            formatted += `  Resolution Details: ${trunc(issue.resolution.additionalComments)}\n`;
          }
        }

        if (issue.resolvedAt && issue.createdAt) {
          const hours = Math.round((new Date(issue.resolvedAt) - new Date(issue.createdAt)) / (1000 * 60 * 60));
          formatted += `  Resolution Time: ${hours} hours\n`;
        }
      });
    }

    if (contextData.resolutionPatterns && contextData.resolutionPatterns.length > 0) {
      formatted += `\nAGGREGATED RESOLUTION PATTERNS (by root cause):\n`;

      contextData.resolutionPatterns.slice(0, 5).forEach(pattern => {
        formatted += `\n  Root Cause: ${pattern.rootCause}\n`;
        formatted += `  Occurrences: ${pattern.occurrences}\n`;
        formatted += `  Actions Used: ${pattern.actionsTaken.join(', ') || 'Various'}\n`;
        formatted += `  Avg Resolution: ${pattern.avgResolutionTimeHours} hours\n`;
        formatted += `  Machines Affected: ${pattern.lines.join(', ')}\n`;

        if (pattern.examples.length > 0) {
          formatted += `  Example: ${trunc(pattern.examples[0].description)}\n`;
          if (pattern.examples[0].resolution) {
            formatted += `  How it was fixed: ${trunc(pattern.examples[0].resolution)}\n`;
          }
        }
      });
    }

    if (contextData.commonProblems && contextData.commonProblems.length > 0) {
      formatted += `\nMOST COMMON ROOT CAUSES (all-time):\n`;
      contextData.commonProblems.slice(0, 5).forEach(p => {
        formatted += `  - ${p.rootCause}: ${p.frequency} times, avg ${p.avgResolutionHours}h, trend: ${p.trend}\n`;
      });
    }

    if (contextData.trends && contextData.trends.length > 0) {
      formatted += `\nDAILY ISSUE VOLUME (last 30 days): ${contextData.trends.length} days of data\n`;
      const totalRecent = contextData.trends.reduce((sum, d) => sum + d.total, 0);
      formatted += `  Total issues in period: ${totalRecent}\n`;
    }

    if (contextData.timebasedData && contextData.timebasedData.lineBreakdown) {
      formatted += `\nTIME-BASED BREAKDOWN (${contextData.timebasedData.period}):\n`;
      formatted += `  Total issues: ${contextData.timebasedData.totalIssues}\n`;
      contextData.timebasedData.topLines.slice(0, 5).forEach(m => {
        formatted += `  - ${m.lineName}: ${m.totalIssues} issues (${m.openIssues} open, ${m.resolvedIssues} resolved)\n`;
      });
    }

    // Active issues found by search
    if (contextData.activeIssues && contextData.activeIssues.length > 0) {
      formatted += `\nACTIVE/OPEN ISSUES MATCHING QUERY (${contextData.activeIssues.length} found):\n`;
      contextData.activeIssues.slice(0, 8).forEach((issue, i) => {
        const ago = this.formatTimeAgo(issue.createdAt);
        const workers = issue.activeWorkers?.filter(w => w.workStatus === 'working')
          .map(w => w.technician?.name || 'Unknown').join(', ');
        formatted += `\n[Active Issue ${i + 1}]\n`;
        formatted += `  Description: ${trunc(issue.description)}\n`;
        if (issue.additionalComments) formatted += `  Details: ${trunc(issue.additionalComments)}\n`;
        formatted += `  Line: ${issue.line?.name || 'Unknown'}\n`;
        formatted += `  Status: ${issue.status} (created ${ago})\n`;
        formatted += `  Workers: ${workers || 'No one assigned'}\n`;
        if (issue.monitoring?.isMonitoring) formatted += `  Monitoring: Fix applied, awaiting confirmation\n`;
        if (issue.deferral?.reason) formatted += `  Deferred: ${issue.deferral.reasonLabel || issue.deferral.reason}\n`;
      });
    }

    if (contextData.lineData && contextData.lineData.lines) {
      formatted += `\nLINE-SPECIFIC DATA:\n`;
      const stats = contextData.lineData.stats || {};
      Object.entries(stats).forEach(([name, s]) => {
        formatted += `  ${name}: ${s.total} total issues, ${s.resolved} resolved, ${s.open} open, avg resolution ${s.avgResolutionTime}h\n`;
      });

      // Format actual issue details (open first, then recent resolved)
      if (contextData.lineData.recentIssues?.length > 0) {
        const openIssues = contextData.lineData.recentIssues.filter(
          i => ['open', 'in_progress', 'long_term_action'].includes(i.status));
        const resolvedIssues = contextData.lineData.recentIssues.filter(
          i => i.status === 'resolved');

        if (openIssues.length > 0) {
          formatted += `\n  OPEN/ACTIVE ISSUES:\n`;
          openIssues.slice(0, 5).forEach((issue, i) => {
            const ago = this.formatTimeAgo(issue.createdAt);
            formatted += `  ${i + 1}. [${issue.status.toUpperCase()}] "${trunc(issue.description)}" — ${issue.line?.name || 'Unknown'}, created ${ago}\n`;
            if (issue.additionalComments) formatted += `     Details: ${trunc(issue.additionalComments)}\n`;
          });
        }

        if (resolvedIssues.length > 0) {
          formatted += `\n  RECENT RESOLVED ISSUES (for reference):\n`;
          resolvedIssues.slice(0, 5).forEach((issue, i) => {
            formatted += `  ${i + 1}. [RESOLVED] "${trunc(issue.description)}" — ${issue.line?.name || 'Unknown'}\n`;
            if (issue.resolution?.rootCause) formatted += `     Root cause: ${issue.resolution.rootCause}\n`;
            if (issue.resolution?.actionsTaken?.length > 0) formatted += `     Actions: ${issue.resolution.actionsTaken.join(', ')}\n`;
            if (issue.resolution?.additionalComments) formatted += `     Resolution: ${trunc(issue.resolution.additionalComments)}\n`;
            if (issue.resolvedAt && issue.createdAt) {
              const hours = Math.round((new Date(issue.resolvedAt) - new Date(issue.createdAt)) / (1000 * 60 * 60));
              formatted += `     Resolution time: ${hours}h\n`;
            }
          });
        }
      }
    }

    // Asset/equipment data from Asset Tree (with full descendant hierarchy)
    if (contextData.assetData) {
      const { assets, lineAssets } = contextData.assetData;
      if (assets.length > 0 || lineAssets.length > 0) {
        formatted += `\nEQUIPMENT & ASSET DATA:\n`;

        // Line-linked assets rendered as indented tree
        lineAssets.forEach(entry => {
          formatted += this.formatAssetTree(entry);
        });

        // Keyword-matched assets (not tied to a specific line query)
        if (assets.length > 0) {
          formatted += `\n  Matched Assets:\n`;
          assets.forEach(a => {
            formatted += `  - "${a.name}" (${a.type || 'unknown type'})`;
            if (a.line) formatted += ` — ${a.line}`;
            if (a.status !== 'active') formatted += ` [${a.status}]`;
            formatted += `\n`;
            if (a.metadata && Object.keys(a.metadata).length > 0) {
              formatted += `    Details: ${JSON.stringify(a.metadata)}\n`;
            }
            if (a.notes) formatted += `    Notes: ${trunc(a.notes, 150)}\n`;
          });
        }
      }
    }

    return formatted || 'No relevant historical data found for this query.';
  }

  /**
   * Format a single asset node's key metadata as a compact one-liner.
   */
  formatAssetNodeMeta(asset) {
    const parts = [];
    if (asset.type) parts.push(asset.type);
    if (asset.status && asset.status !== 'active') parts.push(`[${asset.status}]`);
    // What the plant wrote in the type's own fields (manufacturer, model, address...), the first six
    const said = Object.entries(asset.metadata || {}).slice(0, 6).map(([name, value]) => `${name}: ${value}`);
    if (said.length > 0) parts.push(said.join(', '));
    return parts.length > 0 ? ` (${parts.join(' | ')})` : '';
  }

  /**
   * Format asset tree for a single line entry (with descendants).
   * Renders indented hierarchy from { lineName, tree: [{ asset, descendants }] }
   */
  formatAssetTree(lineAssetEntry) {
    const { lineName, tree } = lineAssetEntry;
    let formatted = `\n  Assets linked to ${lineName}:\n`;

    for (const { asset, descendants } of tree) {
      // Top-level linked asset
      formatted += `  - "${asset.name}"${this.formatAssetNodeMeta(asset)}\n`;
      if (asset.notes) formatted += `    Notes: ${asset.notes.length > 150 ? asset.notes.slice(0, 150) + '...' : asset.notes}\n`;

      // Descendants — use path depth for indentation
      if (descendants.length > 0) {
        const baseParts = asset.path ? asset.path.split('.').length : 1;
        for (const desc of descendants) {
          const descParts = desc.path ? desc.path.split('.').length : baseParts + 1;
          const indent = '    ' + '  '.repeat(descParts - baseParts);
          formatted += `${indent}└ "${desc.name}"${this.formatAssetNodeMeta(desc)}\n`;
        }
      }
    }

    return formatted;
  }

  /**
   * Summarize available data for response context
   */
  summarizeAvailableData(contextData) {
    const summary = {
      relevantIssues: contextData.relevantIssues?.length || 0,
      resolutionPatterns: contextData.resolutionPatterns?.length || 0,
      currentActiveIssues: contextData.currentStatus?.summary?.totalActiveIssues || 0,
      dataTimeframe: 'Real-time'
    };

    if (contextData.lineData) {
      summary.lineDataAvailable = true;
      summary.linesAnalyzed = contextData.lineData.lines?.length || 0;
    }

    if (contextData.trends) {
      summary.trendsAvailable = true;
      summary.trendDays = contextData.trends?.length || 0;
    }

    summary.knowledgeResults = contextData.knowledgeResults?.length || 0;
    summary.activeIssues = contextData.activeIssues?.length || 0;
    summary.assetData = (contextData.assetData?.assets?.length || 0) +
      (contextData.assetData?.lineAssets?.reduce((sum, m) =>
        sum + (m.tree?.reduce((ts, t) => ts + 1 + (t.descendants?.length || 0), 0) || 0), 0) || 0);

    return summary;
  }

  /**
   * Generate insights summary for dashboard
   * Uses cache to avoid redundant DB+AI calls. Respects lineId and timeRange filters.
   */
  async generateInsightsSummary(filters = {}) {
    // Return cached data if valid and same filters
    const cacheKey = JSON.stringify(filters);
    if (this.isCacheValid() && this.cache.key === cacheKey) {
      return this.cache.data;
    }

    try {
      const [currentStatus, commonProblems, linePerformance] = await Promise.all([
        this.getCurrentSystemStatus(filters),
        this.getCommonProblems(),
        this.calculateLinePerformance()
      ]);

      const summary = currentStatus.summary || {};

      // Build insights with shape matching what client expects
      const insights = {
        timestamp: new Date(),
        filters,
        summary: {
          activeIssues: {
            totalActive: summary.totalActiveIssues || 0,
            open: summary.byStatus?.open || 0,
            inProgress: summary.byStatus?.in_progress || 0,
            longTermAction: summary.byStatus?.long_term_action || 0,
            linesAffected: summary.linesAffected || 0
          },
          topResolutionPatterns: commonProblems.slice(0, 5),
          linePerformance
        },
        recommendations: this.generateSmartRecommendations(currentStatus, commonProblems),
        alerts: this.generateAlerts(currentStatus)
      };

      // Update cache
      this.cache.data = insights;
      this.cache.lastUpdate = Date.now();
      this.cache.key = cacheKey;

      return insights;
    } catch (error) {
      logger.error('Error generating insights', { error: error.message });
      throw error;
    }
  }

  /**
   * Calculate line performance from real issue data (last 30 days)
   * Resolution rate = resolved / total issues. Sorted worst-first.
   */
  async calculateLinePerformance() {
    try {
      const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

      const lineStats = await Issue.aggregate([
        { $match: { createdAt: { $gte: thirtyDaysAgo } } },
        {
          $group: {
            _id: '$line',
            totalIssues: { $sum: 1 },
            resolvedIssues: {
              $sum: { $cond: [{ $eq: ['$status', 'resolved'] }, 1, 0] }
            },
            openIssues: {
              $sum: { $cond: [{ $in: ['$status', ['open', 'in_progress']] }, 1, 0] }
            },
            avgResolutionMs: {
              $avg: {
                $cond: [
                  { $eq: ['$status', 'resolved'] },
                  { $subtract: ['$resolvedAt', '$createdAt'] },
                  null
                ]
              }
            }
          }
        },
        {
          $lookup: {
            from: Line.collection.name,
            localField: '_id',
            foreignField: '_id',
            as: 'lineDoc'
          }
        },
        { $unwind: '$lineDoc' },
        {
          $project: {
            lineName: '$lineDoc.name',
            totalIssues: 1,
            resolvedIssues: 1,
            openIssues: 1,
            avgResolutionHours: {
              $round: [{ $divide: [{ $ifNull: ['$avgResolutionMs', 0] }, 3600000] }, 1]
            },
            resolutionRate: {
              $round: [
                { $multiply: [
                  { $cond: [
                    { $gt: ['$totalIssues', 0] },
                    { $divide: ['$resolvedIssues', '$totalIssues'] },
                    0
                  ]},
                  100
                ]},
                1
              ]
            }
          }
        },
        { $sort: { resolutionRate: 1 } },
        { $limit: 10 }
      ]);

      return lineStats;
    } catch (error) {
      logger.error('Error calculating machine performance', { error: error.message });
      return [];
    }
  }

  /**
   * Generate smart recommendations based on data
   */
  generateSmartRecommendations(currentStatus, commonProblems) {
    const recommendations = [];

    // Check for urgent issues
    const urgentIssues = currentStatus.summary?.byStatus?.open || 0;
    if (urgentIssues > THRESHOLDS.URGENT_OPEN_ISSUES) {
      recommendations.push({
        type: 'urgent',
        title: 'High Open Issue Count',
        description: `${urgentIssues} issues are currently open`,
        action: 'Prioritize assignment of technicians to open issues'
      });
    }

    // Check for recurring root causes
    const increasingProblems = commonProblems.filter(p => p.trend === 'increasing');
    if (increasingProblems.length > 0) {
      const cause = increasingProblems[0];
      const readableCause = cause.rootCause.replace(/_/g, ' ');
      recommendations.push({
        type: 'pattern',
        title: 'Recurring Root Cause',
        description: `"${readableCause}" has been identified ${cause.frequency} times and was last seen recently`,
        action: `Review why "${readableCause}" keeps recurring — consider preventive measures or process changes`
      });
    }

    // Check for lines with multiple issues
    const problematicLines = (currentStatus.lines || [])
      .filter(m => m.openIssues > THRESHOLDS.LINE_ISSUE_COUNT)
      .slice(0, 3);

    if (problematicLines.length > 0) {
      recommendations.push({
        type: 'performance',
        title: 'Machines Need Attention',
        description: `${problematicLines.length} machines have multiple open issues`,
        action: `Focus on ${problematicLines.map(m => m.name).join(', ')}`
      });
    }

    // Check for long-term action items
    const longTermCount = currentStatus.summary?.byStatus?.long_term_action || 0;
    if (longTermCount > THRESHOLDS.PAUSED_ISSUES_WARNING) {
      recommendations.push({
        type: 'warning',
        title: 'Long-term Actions Pending',
        description: `${longTermCount} issues are deferred as long-term actions`,
        action: 'Review long-term action items for progress or escalation'
      });
    }

    return recommendations;
  }

  /**
   * Generate alerts based on current status
   */
  generateAlerts(currentStatus) {
    const alerts = [];

    if (currentStatus.summary?.totalActiveIssues > THRESHOLDS.HIGH_ACTIVE_ISSUES) {
      alerts.push({
        type: 'workload',
        severity: 'high',
        message: 'Unusually high number of active issues',
        count: currentStatus.summary.totalActiveIssues
      });
    }

    const longTermCount = currentStatus.summary?.byStatus?.long_term_action || 0;
    if (longTermCount > THRESHOLDS.PAUSED_ISSUES_WARNING) {
      alerts.push({
        type: 'workflow',
        severity: 'medium',
        message: `${longTermCount} issues are deferred as long-term actions`,
        action: 'Review long-term action items for potential blockers'
      });
    }

    return alerts;
  }
}

// Export singleton instance
module.exports = new AIService();
