// services/issueAnalysisService.js
// Auto-analyzes issues on creation and every context change (work notes, edits, monitoring, etc.).
// Stores analysis in the Issue document and emits WebSocket updates for real-time UI refresh.

const { logger } = require('../utils/errorHandler');
const { ISSUE_ANALYSIS_CONFIG } = require('../config/aiChatConstants');
const { MODEL_ASSIGNMENTS } = require('./llm/modelConfig');
const { emitRealTimeUpdate } = require('../utils/realTimeUpdates');

// Lazy-loaded to avoid circular dependency at startup
let _llmRouter = null;
function getLlmRouter() {
  if (!_llmRouter) _llmRouter = require('./llm').llmRouter;
  return _llmRouter;
}

/**
 * Analyze an issue and store the result in the DB.
 * Called fire-and-forget after every issue context change.
 *
 * @param {string} issueId - The issue ObjectId
 * @param {string} changeType - What triggered the analysis ('created', 'work_note', 'edited', etc.)
 * @param {Object} io - Socket.IO instance for WebSocket emission
 */
async function triggerAnalysis(issueId, changeType, io) {
  try {
    // No AI key (or the demo site): nothing to analyse with
    if (getLlmRouter().getRegisteredProviders().length === 0) return;
    // Merlin switched off: nothing about the issue goes to the AI provider
    if (!(await require('./plantSettingsService').isModuleOn('merlin'))) return;
    const Issue = require('../models/Issue');
        
    // 1. Fetch issue with populated fields
    const issue = await Issue.findById(issueId)
      .populate('line', 'name')
      .populate('createdBy', 'name');

    if (!issue || issue.status === 'resolved') return;

    const lineId = issue.line?._id || issue.line;

    // 2. Gather context in parallel
    const embeddingService = require('./embeddingService');
    const issueText = `${issue.description} ${issue.additionalComments || ''}`;

    const [similarIssues, availableRootCauses, availableActions] = await Promise.all([
      embeddingService.searchSimilarIssues(issueText, 5).catch(() => []),
      // What the resolve form offers now (the plant's lists)
      require('./listService').options('root_causes'),
      require('./listService').options('actions_taken')
    ]);

    // 3. Get diagnostic tree matches
    let diagnosticTreeText = '';
    try {
      const aiService = require('./aiService');
      const DiagnosticTree = require('../models/DiagnosticTree');
      const keywords = issue.description.toLowerCase().split(/\s+/).filter(w => w.length > 3);
      const lineIds = lineId ? [lineId] : [];
      const trees = await aiService.getDiagnosticTrees(keywords, lineIds);
      if (trees.length > 0) {
        diagnosticTreeText = trees.map(t => DiagnosticTree.toFormattedText(t)).join('\n');
      }
    } catch {
      // Graceful fallback — analysis works without diagnostic trees
    }

    // 4. Extract manual work notes
    const workNotesText = (issue.workNotes || [])
      .filter(n => !n.isSystemGenerated && n.text)
      .slice(-5)
      .map(n => `- ${n.text}`)
      .join('\n') || 'No work notes recorded yet';

    // 5. Format similar past resolutions
    const similarContext = similarIssues.slice(0, 3).map(si => ({
      description: si.description?.slice(0, 150),
      rootCause: si.resolution?.rootCause,
      actionsTaken: si.resolution?.actionsTaken,
      details: si.resolution?.additionalComments?.slice(0, 150)
    }));

    // 6. Build root cause and action option lists
    const rootCauseOptions = availableRootCauses.map(rc => `${rc.key}: ${rc.label}`).join('\n');
    const actionOptions = availableActions.map(a => `${a.key}: ${a.label}`).join('\n');

    // 7. Build diagnosis-focused prompt
    const prompt = `Analyze this active manufacturing issue and help technicians diagnose and fix it.

ISSUE:
- Description: ${issue.description}
- Additional Comments: ${issue.additionalComments || 'None'}
- Machine: ${issue.line?.name || 'Unknown'}
- Status: ${issue.status}
- Created: ${new Date(issue.createdAt).toLocaleString()}

WORK NOTES (technician activity log):
${workNotesText}

SIMILAR PAST ISSUES (already resolved):
${similarContext.length > 0 ? JSON.stringify(similarContext, null, 2) : 'No similar issues found'}

${diagnosticTreeText ? `DIAGNOSTIC TREE MATCHES:\n${diagnosticTreeText}` : ''}

AVAILABLE ROOT CAUSES (you MUST pick from these keys):
${rootCauseOptions}

AVAILABLE ACTIONS (you MUST pick from these keys):
${actionOptions}

Based on the issue description, work notes, similar past resolutions, and diagnostic trees, provide:
1. Top 3 most likely root causes (from the available list) with confidence 0-100
2. Top 5 recommended actions to fix this issue (from the available list) with confidence 0-100
3. A brief analysis summary (20-200 chars) with diagnosis insights and next steps for the technician

Respond ONLY in JSON:
{
  "suggestedRootCause": [{ "key": "root_cause_key", "confidence": 85 }],
  "suggestedActions": [{ "key": "action_key", "confidence": 90 }],
  "summary": "Analysis summary with diagnosis and recommended next steps..."
}`;

    // 8. Call LLM via router
    const llmResponse = await getLlmRouter().chat({
      model: MODEL_ASSIGNMENTS.analysis,
      messages: [
        {
          role: 'system',
          content: 'You are analyzing active manufacturing issues to help technicians diagnose and fix them. Suggest the most likely root causes and recommended actions based on available evidence. Only use root cause keys and action keys from the provided lists. Be conservative with confidence scores — only use 80+ for strong matches.'
        },
        { role: 'user', content: prompt }
      ],
      temperature: ISSUE_ANALYSIS_CONFIG.TEMPERATURE,
      maxTokens: ISSUE_ANALYSIS_CONFIG.MAX_TOKENS,
      responseFormat: { type: 'json_object' },
      purpose: 'analysis'
    });

    let parsed;
    try {
      let rawAnalysis = (llmResponse.content || '').trim();
      rawAnalysis = rawAnalysis.replace(/^```(?:json)?\s*\n?/i, '').replace(/\n?```\s*$/, '');
      parsed = JSON.parse(rawAnalysis);
    } catch {
      logger.error('Failed to parse issue analysis response', { issueId });
      return;
    }

    // 9. Enrich with labels and validate keys
    const rootCauseMap = new Map(availableRootCauses.map(rc => [rc.key, rc.label]));
    const actionMap = new Map(availableActions.map(a => [a.key, a.label]));

    const suggestedRootCauses = (parsed.suggestedRootCause || [])
      .filter(s => rootCauseMap.has(s.key))
      .map(s => ({ key: s.key, label: rootCauseMap.get(s.key), confidence: s.confidence }));

    const suggestedActions = (parsed.suggestedActions || [])
      .filter(s => actionMap.has(s.key))
      .map(s => ({ key: s.key, label: actionMap.get(s.key), confidence: s.confidence }));

    // 10. Pattern detection — same root cause on same line in last 30 days
    let patternAlert = { isRecurring: false };
    const topRootCauseKey = suggestedRootCauses[0]?.key;
    if (topRootCauseKey && lineId) {
      try {
        const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
        const sameLineCount = await Issue.countDocuments({
          _id: { $ne: issue._id },
          line: lineId,
          status: 'resolved',
          'resolution.rootCause': topRootCauseKey,
          resolvedAt: { $gte: thirtyDaysAgo }
        });

        if (sameLineCount >= 3) {
          patternAlert = {
            isRecurring: true,
            rootCause: rootCauseMap.get(topRootCauseKey) || topRootCauseKey,
            count: sameLineCount,
            timeframe: '30 days'
          };
        }
      } catch (e) {
        logger.warn('Pattern detection query failed', { error: e.message });
      }
    }

    // 11. Build the analysis object
    const aiAnalysis = {
      suggestedRootCauses,
      suggestedActions,
      summary: parsed.summary || '',
      patternAlert,
      analyzedAt: new Date(),
      changeType
    };

    // 12. Store in DB (updateOne to avoid triggering post-save hooks)
    await Issue.updateOne({ _id: issueId }, { aiAnalysis });

    // 13. Emit WebSocket update
    if (io) {
      emitRealTimeUpdate(io, 'ISSUE_ANALYSIS_UPDATED', {
        lineId: lineId?.toString(),
        issueId: issueId.toString(),
        aiAnalysis
      });
    }

    logger.info('Issue analysis completed', {
      issueId: issueId.toString(),
      changeType,
      suggestedRootCauses: suggestedRootCauses.length,
      suggestedActions: suggestedActions.length,
      hasPatternAlert: patternAlert.isRecurring
    });
  } catch (error) {
    // Non-blocking — analysis failure should never affect the main flow
    logger.error('Issue analysis failed', {
      issueId: issueId?.toString(),
      changeType,
      error: error.message
    });
  }
}

module.exports = { triggerAnalysis };
