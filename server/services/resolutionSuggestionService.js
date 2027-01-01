// services/resolutionSuggestionService.js
// Guided ticket closure — analyzes issue context and suggests resolution data.
// Used by both the resolution modal (pre-fill) and the chat (guided closure detection).

const { logger } = require('../utils/errorHandler');
const { RESOLUTION_SUGGESTION_CONFIG } = require('../config/aiChatConstants');
const { MODEL_ASSIGNMENTS } = require('./llm/modelConfig');

class ResolutionSuggestionService {
  constructor() {
    // LLMRouter loaded lazily to avoid circular dependency at startup
    this._llmRouter = null;
  }

  _getRouter() {
    if (!this._llmRouter) {
      this._llmRouter = require('./llm').llmRouter;
    }
    return this._llmRouter;
  }

  /**
   * Generate resolution suggestions for an issue.
   * Analyzes issue description, work notes, similar past issues, and diagnostic trees
   * to suggest root cause, actions taken, and specific details.
   *
   * @param {Object} issue - Populated issue document (with line, workNotes)
   * @returns {{
   *   suggestedRootCause: { key: string, label: string, confidence: number }[],
   *   suggestedActions: { key: string, label: string, confidence: number }[],
   *   suggestedDetails: string,
   *   patternAlert: { isRecurring: boolean, rootCause: string, count: number, timeframe: string } | null
   * }}
   */
  async suggestResolution(issue) {
    const embeddingService = require('./embeddingService');
    const Issue = require('../models/Issue');
        
    // 1. Gather context in parallel
    const issueText = `${issue.description} ${issue.additionalComments || ''}`;
    const lineId = issue.line?._id || issue.line;
    const [similarIssues, availableRootCauses, availableActions] = await Promise.all([
      embeddingService.searchSimilarIssues(issueText, 5).catch(() => []),
      // What the resolve form offers now (the plant's lists)
      require('./listService').options('root_causes'),
      require('./listService').options('actions_taken')
    ]);

    // 2. Get diagnostic tree matches
    let diagnosticTreeText = '';
    try {
      const aiService = require('./aiService');
      const DiagnosticTree = require('../models/DiagnosticTree');
      const keywords = issue.description.toLowerCase().split(/\s+/).filter(w => w.length > 3);
      const lineIds = issue.line?._id ? [issue.line._id] : [];
      const trees = await aiService.getDiagnosticTrees(keywords, lineIds);
      if (trees.length > 0) {
        diagnosticTreeText = trees.map(t => DiagnosticTree.toFormattedText(t)).join('\n');
      }
    } catch (e) {
      // Graceful fallback — suggestions work without diagnostic trees
    }

    // 3. Extract manual work notes text
    const workNotesText = (issue.workNotes || [])
      .filter(n => !n.isSystemGenerated && n.text)
      .slice(-5)
      .map(n => `- ${n.text}`)
      .join('\n') || 'No work notes recorded';

    // 4. Format similar past resolutions
    const similarContext = similarIssues.slice(0, 3).map(si => ({
      description: si.description?.slice(0, 150),
      rootCause: si.resolution?.rootCause,
      actionsTaken: si.resolution?.actionsTaken,
      details: si.resolution?.additionalComments?.slice(0, 150)
    }));

    // 5. Build root cause and action option lists
    const rootCauseOptions = availableRootCauses.map(rc => `${rc.key}: ${rc.label}`).join('\n');
    const actionOptions = availableActions.map(a => `${a.key}: ${a.label}`).join('\n');

    // 6. Build prompt
    const prompt = `Analyze this manufacturing issue and suggest resolution data.

ISSUE:
- Description: ${issue.description}
- Additional Comments: ${issue.additionalComments || 'None'}
- Machine: ${issue.line?.name || 'Unknown'}
- Status: ${issue.status}

WORK NOTES (technician activity log):
${workNotesText}

SIMILAR PAST ISSUES (already resolved):
${similarContext.length > 0 ? JSON.stringify(similarContext, null, 2) : 'No similar issues found'}

${diagnosticTreeText ? `DIAGNOSTIC TREE MATCHES:\n${diagnosticTreeText}` : ''}

AVAILABLE ROOT CAUSES (you MUST pick from these keys):
${rootCauseOptions}

AVAILABLE ACTIONS TAKEN (you MUST pick from these keys):
${actionOptions}

Based on the issue description, work notes, similar past resolutions, and diagnostic trees, suggest:
1. Top 3 most likely root causes (from the available list) with confidence 0-100
2. Top 5 most likely actions taken (from the available list) with confidence 0-100
3. A draft "specific details" paragraph (20-200 chars) summarizing what was likely done based on the work notes

Respond ONLY in JSON:
{
  "suggestedRootCause": [{ "key": "root_cause_key", "confidence": 85 }],
  "suggestedActions": [{ "key": "action_key", "confidence": 90 }],
  "suggestedDetails": "Draft resolution details..."
}`;

    // 7. Call LLM via router
    const llmResponse = await this._getRouter().chat({
      model: MODEL_ASSIGNMENTS.resolution,
      messages: [
        {
          role: 'system',
          content: 'You are analyzing manufacturing issues to suggest resolution data. Only use root cause keys and action keys from the provided lists. Be conservative with confidence scores — only use 80+ for strong matches.'
        },
        { role: 'user', content: prompt }
      ],
      temperature: RESOLUTION_SUGGESTION_CONFIG.TEMPERATURE,
      maxTokens: RESOLUTION_SUGGESTION_CONFIG.MAX_TOKENS,
      responseFormat: { type: 'json_object' },
      purpose: 'resolution'
    });

    let parsed;
    try {
      let rawResolution = (llmResponse.content || '').trim();
      rawResolution = rawResolution.replace(/^```(?:json)?\s*\n?/i, '').replace(/\n?```\s*$/, '');
      parsed = JSON.parse(rawResolution);
    } catch (e) {
      logger.error('Failed to parse resolution suggestion response', { error: e.message });
      return { suggestedRootCause: [], suggestedActions: [], suggestedDetails: '', patternAlert: null };
    }

    // 8. Enrich with labels from DB data and validate keys
    const rootCauseMap = new Map(availableRootCauses.map(rc => [rc.key, rc.label]));
    const actionMap = new Map(availableActions.map(a => [a.key, a.label]));

    const suggestedRootCause = (parsed.suggestedRootCause || [])
      .filter(s => rootCauseMap.has(s.key))
      .map(s => ({ key: s.key, label: rootCauseMap.get(s.key), confidence: s.confidence }));

    // 9. Pattern detection — query DB for same root cause + same line in last 30 days
    let patternAlert = null;
    const topRootCauseKey = suggestedRootCause[0]?.key;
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

    const enriched = {
      suggestedRootCause,
      suggestedActions: (parsed.suggestedActions || [])
        .filter(s => actionMap.has(s.key))
        .map(s => ({ key: s.key, label: actionMap.get(s.key), confidence: s.confidence })),
      suggestedDetails: parsed.suggestedDetails || '',
      patternAlert
    };

    logger.info('Resolution suggestions generated', {
      issueId: issue._id,
      suggestedRootCauses: enriched.suggestedRootCause.length,
      suggestedActions: enriched.suggestedActions.length,
      hasPatternAlert: !!enriched.patternAlert
    });

    return enriched;
  }

  /**
   * Detect if the user's message indicates a resolution moment.
   * Used in the chat flow to trigger guided closure suggestions.
   * @param {string} message - The user's chat message
   * @returns {boolean}
   */
  detectResolutionIntent(message) {
    const patterns = [
      /fixed\s+(it|the|this)/i,
      /problem\s+(is\s+)?(solved|fixed|resolved)/i,
      /issue\s+(is\s+)?(resolved|fixed|done|closed)/i,
      /that\s+(did\s+)?(the\s+)?trick/i,
      /working\s+(now|again|fine|properly)/i,
      /replaced\s+(the|a)\s+/i,
      /adjusted\s+(the|a)\s+/i,
      /changed\s+(the|a|out)\s+/i,
      /swapped\s+(the|a|out)\s+/i,
      /calibrat(ed|ion)/i,
      /tighten(ed)?\s+/i,
      /cleaned\s+(the|it|up)/i,
      /reset\s+(the|it)/i,
      /rebooted/i,
      /ready\s+to\s+(close|resolve)/i,
      /can\s+(we\s+)?(close|resolve)\s+(this|the|it)/i,
      /want\s+to\s+(resolve|close)/i,
      /machine\s+is\s+(back|running)/i,
      /noise\s+(is\s+)?gone/i,
      /leak\s+(is\s+)?(stopped|fixed|sealed)/i
    ];

    return patterns.some(p => p.test(message));
  }
}

module.exports = new ResolutionSuggestionService();
