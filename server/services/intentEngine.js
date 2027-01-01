// services/intentEngine.js
// Intent Engine
// Context-aware intent classification that understands WHO is asking,
// detects follow-ups, and outputs a structured data plan.

const { logger } = require('../utils/errorHandler');
const { llmRouter } = require('./llm');
const { MODEL_ASSIGNMENTS } = require('./llm/modelConfig');

// Follow-up detection patterns (fast, no LLM needed)
const FOLLOWUP_PRONOUNS = /^(it|that|this|they|them|those|the same|what about|how about|and|also|show me more|more details|explain|can you|tell me more)\b/i;
const BACK_REFERENCES = /\b(that machine|that issue|the same|those issues|same machine|previous|earlier|you mentioned|you said)\b/i;
const SHORT_MESSAGE_THRESHOLD = 15; // words

class IntentEngine {
  /**
   * Analyze user intent with full context awareness.
   *
   * @param {string} message - The user's message
   * @param {Object} contextObject - The rich ContextObject from Context Engine
   * @returns {Promise<IntentResult>}
   */
  async analyzeIntent(message, contextObject) {
    try {
      // Step 1: Fast follow-up detection (no LLM)
      const followUpSignals = this._detectFollowUpSignals(message, contextObject);

      // Step 2: LLM-based intent classification with context
      const intentResult = await this._classifyIntent(message, contextObject, followUpSignals);

      logger.debug('Intent classified', {
        userId: contextObject.user?.id,
        intent: intentResult.intent,
        isFollowUp: intentResult.conversationIntent.isFollowUp,
        dataPlanCollections: intentResult.dataPlan.collections,
        responseDetailLevel: intentResult.responseStyle.detailLevel
      });

      return intentResult;
    } catch (error) {
      logger.error('Intent analysis failed', { error: error.message });
      return this._fallbackIntent(message);
    }
  }

  // ──────────────────────────────────────────────────────────────────────
  // Follow-up Detection (fast, no LLM)
  // ──────────────────────────────────────────────────────────────────────

  _detectFollowUpSignals(message, contextObject) {
    const conversation = contextObject.conversation || {};
    const wordCount = message.trim().split(/\s+/).length;

    const signals = {
      startsWithPronoun: FOLLOWUP_PRONOUNS.test(message.trim()),
      hasBackReference: BACK_REFERENCES.test(message),
      isShortWithHistory: wordCount < SHORT_MESSAGE_THRESHOLD && conversation.messageCount > 0,
      hasActiveConversation: conversation.messageCount > 0,
      hasActiveTopics: (conversation.activeTopics || []).length > 0
    };

    signals.likelyFollowUp = signals.hasActiveConversation && (
      signals.startsWithPronoun ||
      signals.hasBackReference ||
      signals.isShortWithHistory
    );

    return signals;
  }

  // ──────────────────────────────────────────────────────────────────────
  // LLM Intent Classification
  // ──────────────────────────────────────────────────────────────────────

  async _classifyIntent(message, contextObject, followUpSignals) {
    const user = contextObject.user || {};
    const conversation = contextObject.conversation || {};
    const operational = contextObject.operational || {};

    // Build conversation context snippet for the LLM
    let conversationSnippet = '';
    if (conversation.runningSummary) {
      conversationSnippet = `\nCONVERSATION SUMMARY: ${conversation.runningSummary}`;
    }
    if (conversation.activeTopics?.length > 0) {
      conversationSnippet += `\nACTIVE TOPICS: ${conversation.activeTopics.map(t => `${t.topic} (${t.status})`).join(', ')}`;
    }
    if (conversation.focusedLines?.length > 0) {
      conversationSnippet += `\nFOCUSED MACHINES: ${conversation.focusedLines.join(', ')}`;
    }
    if (conversation.lastAssistantResponse && followUpSignals.likelyFollowUp) {
      conversationSnippet += `\nLAST RESPONSE (summary): ${conversation.lastAssistantResponse.slice(0, 200)}`;
    }

    const prompt = `Analyze this manufacturing facility question with context awareness.

USER: ${user.name || 'User'} (Role: ${user.roleName || 'Operator'})
MESSAGE: "${message}"
${followUpSignals.likelyFollowUp ? 'NOTE: This appears to be a FOLLOW-UP to the previous exchange.\n' : ''}${conversationSnippet}
${operational.crisisMode ? `ALERT: Facility is in crisis mode with ${operational.activeIssueCount} active issues.` : ''}

Classify the intent and produce a data plan. Consider:
- What is the user REALLY asking? (not just literal words)
- Is this a follow-up? If so, what prior context does it reference?
- What data collections need to be queried to answer this?
- What detail level is appropriate for this user's role?

CRITICAL RULES for "lines" field:
- ONLY include actual machine names or numbers (e.g. "2", "Line 2", "CNC-12").
- For follow-ups where no machine is explicitly named, use the FOCUSED MACHINES from conversation context.
- NEVER generate descriptions, placeholders, or phrases like "the machine" or "specific machine for X". If you cannot identify a specific machine name, output an EMPTY array [].

Respond in JSON:
{
  "intent": "status_check|troubleshooting|historical_analysis|comparison|document_lookup|statistical|scheduling|parameter_query|safety_inquiry|quality_inquiry|training_inquiry|changeover|procurement|general_question|follow_up",
  "conversationIntent": {
    "isFollowUp": true/false,
    "followUpType": "drill_down|clarification|related_topic|new_topic|null",
    "referencedEntities": ["machine names", "issue descriptions", "topics referenced from prior context"],
    "implicitContext": "Brief explanation of what prior context this message builds on, or null"
  },
  "dataPlan": {
    "collections": ["issues", "lines", etc. — which data collections are needed],
    "entities": {
      "lines": ["ONLY real machine names/numbers from the message or FOCUSED MACHINES, or empty []"],
      "toolings": ["tooling names if mentioned"],
      "issues": ["issue descriptions if referenced"]
    },
    "timeRange": "e.g. 'last 7 days', 'last month', or null",
    "needsLiveStatus": true/false,
    "needsHistorical": true/false,
    "needsDocuments": true/false,
    "needsStatistics": true/false,
    "needsSimilarIssues": true/false
  },
  "responseStyle": {
    "detailLevel": "summary|standard|detailed",
    "format": "narrative|list|table|step_by_step",
    "tone": "technical|operational|executive"
  },
  "keywords": ["extracted", "search", "terms"],
  "lines": ["extracted", "line", "names"]
}`;

    const llmResponse = await llmRouter.chat({
      model: MODEL_ASSIGNMENTS.intent_analysis,
      messages: [
        {
          role: 'system',
          content: 'You classify user intent for a manufacturing AI assistant. Output valid JSON only. Be precise about what data collections are needed — only include collections that are directly relevant.'
        },
        { role: 'user', content: prompt }
      ],
      temperature: 0.2,
      maxTokens: 500,
      responseFormat: { type: 'json_object' },
      purpose: 'analysis'
    });

    let raw = (llmResponse.content || '').trim();
    raw = raw.replace(/^```(?:json)?\s*\n?/i, '').replace(/\n?```\s*$/, '');

    try {
      const parsed = JSON.parse(raw);
      return this._normalizeIntentResult(parsed, followUpSignals, user);
    } catch (e) {
      logger.error('Failed to parse intent JSON', { error: e.message });
      return this._fallbackIntent(message);
    }
  }

  // ──────────────────────────────────────────────────────────────────────
  // Normalization & Defaults
  // ──────────────────────────────────────────────────────────────────────

  _normalizeIntentResult(parsed, followUpSignals, user) {
    const validIntents = [
      'status_check', 'troubleshooting', 'historical_analysis', 'comparison',
      'document_lookup', 'statistical', 'scheduling', 'parameter_query',
      'safety_inquiry', 'quality_inquiry', 'training_inquiry', 'changeover',
      'procurement', 'general_question', 'follow_up'
    ];

    const intent = validIntents.includes(parsed.intent) ? parsed.intent : 'general_question';

    // Override follow-up detection: trust heuristic + LLM consensus
    const isFollowUp = followUpSignals.likelyFollowUp || parsed.conversationIntent?.isFollowUp === true;

    // Determine response detail level from role if LLM didn't specify
    let detailLevel = parsed.responseStyle?.detailLevel || 'standard';
    if (!parsed.responseStyle?.detailLevel) {
      const roleKey = user.roleKey || '';
      if (['production_manager', 'engineering_manager', 'planner'].includes(roleKey)) {
        detailLevel = 'summary';
      } else if (['technician', 'engineer', 'admin'].includes(roleKey)) {
        detailLevel = 'detailed';
      }
    }

    // Determine tone from role
    let tone = parsed.responseStyle?.tone || 'operational';
    if (!parsed.responseStyle?.tone) {
      const roleKey = user.roleKey || '';
      if (['technician', 'engineer'].includes(roleKey)) tone = 'technical';
      else if (['production_manager', 'engineering_manager', 'planner'].includes(roleKey)) tone = 'executive';
    }

    return {
      intent,
      conversationIntent: {
        isFollowUp,
        followUpType: isFollowUp ? (parsed.conversationIntent?.followUpType || 'drill_down') : null,
        referencedEntities: parsed.conversationIntent?.referencedEntities || [],
        implicitContext: isFollowUp ? (parsed.conversationIntent?.implicitContext || null) : null
      },
      dataPlan: {
        collections: Array.isArray(parsed.dataPlan?.collections) ? parsed.dataPlan.collections : [],
        entities: {
          lines: Array.isArray(parsed.dataPlan?.entities?.lines) ? parsed.dataPlan.entities.lines : (parsed.lines || []),
          toolings: Array.isArray(parsed.dataPlan?.entities?.toolings) ? parsed.dataPlan.entities.toolings : [],
          issues: Array.isArray(parsed.dataPlan?.entities?.issues) ? parsed.dataPlan.entities.issues : []
        },
        timeRange: parsed.dataPlan?.timeRange || null,
        needsLiveStatus: parsed.dataPlan?.needsLiveStatus ?? (intent === 'status_check'),
        needsHistorical: parsed.dataPlan?.needsHistorical ?? (intent === 'historical_analysis'),
        needsDocuments: parsed.dataPlan?.needsDocuments ?? (intent === 'document_lookup' || intent === 'troubleshooting'),
        needsStatistics: parsed.dataPlan?.needsStatistics ?? (intent === 'statistical'),
        needsSimilarIssues: parsed.dataPlan?.needsSimilarIssues ?? (intent === 'troubleshooting')
      },
      responseStyle: {
        detailLevel,
        format: parsed.responseStyle?.format || 'narrative',
        tone
      },
      keywords: Array.isArray(parsed.keywords) ? parsed.keywords : [],
      lines: Array.isArray(parsed.lines) ? parsed.lines : []
    };
  }

  // ──────────────────────────────────────────────────────────────────────
  // Fallback
  // ──────────────────────────────────────────────────────────────────────

  _fallbackIntent(message) {
    const words = message.toLowerCase().split(/\s+/).filter(w => w.length > 3);

    // Simple keyword-based intent detection
    let intent = 'general_question';
    if (/status|running|active|what.s happening/i.test(message)) intent = 'status_check';
    else if (/fix|troubleshoot|diagnos|problem|broken|error|alarm|fault/i.test(message)) intent = 'troubleshooting';
    else if (/trend|history|performance|report|last \d+ days/i.test(message)) intent = 'historical_analysis';
    else if (/document|manual|spec|guide|how to/i.test(message)) intent = 'document_lookup';
    else if (/compare|vs|versus|between/i.test(message)) intent = 'comparison';

    return {
      intent,
      conversationIntent: {
        isFollowUp: false,
        followUpType: null,
        referencedEntities: [],
        implicitContext: null
      },
      dataPlan: {
        collections: [],
        entities: { lines: [], toolings: [], issues: [] },
        timeRange: null,
        needsLiveStatus: intent === 'status_check',
        needsHistorical: intent === 'historical_analysis',
        needsDocuments: intent === 'document_lookup' || intent === 'troubleshooting',
        needsStatistics: false,
        needsSimilarIssues: intent === 'troubleshooting'
      },
      responseStyle: {
        detailLevel: 'standard',
        format: 'narrative',
        tone: 'operational'
      },
      keywords: words.slice(0, 10),
      lines: []
    };
  }
}

module.exports = new IntentEngine();
