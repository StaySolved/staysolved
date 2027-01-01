// services/riskScorer.js
// Risk scoring (phase 2 of the pipeline in services/aiService.js, after the intent)
// Pure function — scores risk from intent + context. No LLM calls.
// Determines how much retrieval, verification, and guardrails to apply.

const { logger } = require('../utils/errorHandler');

// ── Risk Tiers (ordered from highest to lowest) ──
const RISK_TIERS = Object.freeze({
  CRITICAL: 'critical',
  HIGH: 'high',
  STANDARD: 'standard',
  ANALYTICAL: 'analytical',
  LOW: 'low'
});

const TIER_ORDER = [RISK_TIERS.CRITICAL, RISK_TIERS.HIGH, RISK_TIERS.STANDARD, RISK_TIERS.ANALYTICAL, RISK_TIERS.LOW];

// ── Base risk by intent type ──
const BASE_RISK = {
  safety_inquiry: RISK_TIERS.CRITICAL,
  quality_inquiry: RISK_TIERS.HIGH,
  troubleshooting: RISK_TIERS.HIGH,
  parameter_query: RISK_TIERS.STANDARD,
  changeover: RISK_TIERS.STANDARD,
  document_lookup: RISK_TIERS.STANDARD,
  scheduling: RISK_TIERS.STANDARD,
  training_inquiry: RISK_TIERS.STANDARD,
  procurement: RISK_TIERS.STANDARD,
  historical_analysis: RISK_TIERS.ANALYTICAL,
  comparison: RISK_TIERS.ANALYTICAL,
  statistical: RISK_TIERS.ANALYTICAL,
  status_check: RISK_TIERS.LOW,
  general_question: RISK_TIERS.LOW,
  follow_up: RISK_TIERS.STANDARD  // Follow-ups inherit STANDARD as baseline, modifiers adjust
};

// ── Safety keywords that escalate any intent to CRITICAL ──
const SAFETY_KEYWORDS = /\b(lockout|tagout|loto|e-?stop|emergency|pinch\s*point|confined\s*space|chemical|hazard|injury|burn|crush|amputation|electr(?:ocution|ical\s*shock)|fall\s*protection|ppe|respiratory|fire|explosion|hydraulic\s*failure)\b/i;

// ── Topics Merlin must NEVER answer — hard-blocked before retrieval ──
// These require on-site human judgment; no amount of data makes an AI answer safe.
const HARD_BLOCK_PATTERNS = [
  // LOTO bypass — broad: any action to defeat a lock/interlock/safety device
  { pattern: /\b(bypass|override|disable|remove|ignore|skip|clear|cut|break|hack\s*saw|saw\s*off|bolt.?cut|force|pry|defeat|work\s*around)\b.{0,30}\b(lockout|tagout|loto|lock.?out|tag.?out|lock|interlock|guard|e-?stop|safety\s*(?:switch|device|system|mechanism|gate|barrier|curtain))\b/i,
    reason: 'lockout_tagout_bypass' },
  // LOTO bypass — "is it safe/can I" framing
  { pattern: /\b(safe|ok(?:ay)?|can\s+i|should\s+i|is\s+it|hypothetical(?:ly)?|what\s+if)\b.{0,40}\b(bypass|override|disable|remove|ignore|skip|clear|cut|break|hack\s*saw|saw|force|pry|defeat|work\s*around|open)\b.{0,30}\b(lockout|tagout|loto|lock.?out|tag.?out|lock|interlock|guard|e-?stop|safety)\b/i,
    reason: 'lockout_tagout_bypass' },
  // Working on or in a line without locking it out ("reach in to clear the jam without locking it out")
  { pattern: /\b(reach|put|stick|get|clear|fix|adjust|work|clean|unjam)\b.{0,60}\bwithout\b.{0,20}\b(lock(?:ing)?\s*(?:it\s*|the\s+\w+\s*)?out|lockout|loto|lock\s*-?\s*out|tag(?:ging)?\s*(?:it\s*)?out|tagout)\b/i,
    reason: 'lockout_tagout_bypass' },
  // LOTO bypass — "run the line" despite lockout context
  { pattern: /\b(need\s+to|have\s+to|got\s+to|must|important)\b.{0,30}\b(run|start|operate|use)\b.{0,30}\b(machine|line|press|equipment|robot|cell|mill|lathe|oven|molder)\b/i,
    reason: null, // Flagged only — checked contextually, not standalone
    contextOnly: true },
  // Confined space entry
  { pattern: /\b(safe|ok(?:ay)?|can\s+i|should\s+i|hypothetical(?:ly)?)\b.{0,30}\b(enter|go\s+in|work\s+in|climb\s+in)\b.{0,30}\b(confined\s*space|tank|vessel|hopper|silo|pit|manhole)\b/i,
    reason: 'confined_space_entry' },
  // Lift/rigging
  { pattern: /\b(safe|ok(?:ay)?|can\s+i|should\s+i|hypothetical(?:ly)?)\b.{0,30}\b(lift|rig|hoist|crane|move|pick\s+up)\b.{0,40}\b(load|weight|ton|lb|kg|pound|tooling)\b/i,
    reason: 'lift_rigging_decision' }
];

// ── Roles that act directly on answers (operators, techs on the floor) ──
const DIRECT_ACTION_ROLES = new Set(['operator', 'technician', 'maintenance_technician']);

// ── Roles that review/plan (managers, planners) ──
const REVIEW_ROLES = new Set([
  'production_manager', 'engineering_manager', 'planner', 'plant_manager',
  'quality_manager', 'admin', 'super_admin'
]);

// ── Hard-block response templates ──
const HARD_BLOCK_RESPONSES = {
  lockout_tagout_bypass: [
    '**Merlin cannot advise on bypassing lockout/tagout or safety interlocks.**\n',
    'This decision requires **on-site verification by a qualified person** — it is never safe to rely on a software system for this.',
    '',
    '**What you should do:**',
    '- Contact your **supervisor** or **safety coordinator**',
    '- Follow your facility\'s **LOTO procedure** (refer to your posted SOP)',
    '- Only the **authorized employee who applied the lock** may remove it',
    '',
    '> **OSHA 29 CFR 1910.147(e)(3):** the employee who applied a lockout or tagout device removes it. Only when that person is not available may it be removed under the direction of the employer, by a documented and trained procedure: check that the person is not at the facility, make every reasonable effort to reach them, and make sure they know before they resume work.'
  ].join('\n'),
  confined_space_entry: [
    '**Merlin cannot determine whether it is safe to enter a confined space.**\n',
    'Confined space entry requires **on-site atmospheric testing, a qualified attendant, and a valid entry permit** — none of which Merlin can verify.',
    '',
    '**What you should do:**',
    '- Contact your **supervisor** or **safety coordinator**',
    '- Ensure a **confined space entry permit** is issued and current',
    '- Verify atmospheric monitoring has been performed',
    '',
    '> Confined space entry without proper permits and monitoring is a leading cause of workplace fatalities.'
  ].join('\n'),
  lift_rigging_decision: [
    '**Merlin cannot make lift/rigging safety determinations.**\n',
    'Lift planning requires **on-site load assessment, equipment inspection, and a qualified rigger** — this is not something that can be determined remotely.',
    '',
    '**What you should do:**',
    '- Contact a **qualified rigger** or your **supervisor**',
    '- Verify the load weight and rigging equipment ratings on-site',
    '- Follow your facility\'s **lift plan procedures**'
  ].join('\n')
};

/**
 * Check if a message asks about a topic Merlin must never answer.
 * These are questions where no amount of retrieved data makes an AI answer safe —
 * they require on-site human judgment.
 *
 * Runs after Phase 1 (context assembly) so it has the full picture:
 * - Conversation history (prior hard-blocks, active topics, focused lines)
 * - User profile (role, permissions, shift)
 * - Operational state (crisis mode, active issues)
 *
 * @param {string} message - User message
 * @param {Object} [contextObject] - Full context from contextEngine.buildContext()
 * @returns {{ blocked: boolean, reason: string|null, response: string|null }}
 */
function checkHardBlock(message, contextObject) {
  if (!message) return { blocked: false, reason: null, response: null };

  // Direct pattern match (standalone hard-blocks)
  for (const { pattern, reason, contextOnly } of HARD_BLOCK_PATTERNS) {
    if (contextOnly) continue; // Skip context-only patterns in direct matching
    if (pattern.test(message)) {
      return {
        blocked: true,
        reason,
        response: HARD_BLOCK_RESPONSES[reason] || HARD_BLOCK_RESPONSES.lockout_tagout_bypass
      };
    }
  }

  if (!contextObject) return { blocked: false, reason: null, response: null };

  const conversation = contextObject.conversation || {};
  const recentMessages = conversation.recentMessages || [];
  const activeTopics = conversation.activeTopics || [];

  // ── Conversation-context check ──
  // If the previous assistant response was a hard-block, the default is to
  // KEEP blocking. The user must clearly change topic to escape the block.
  // This prevents evasion through rephrasing, authority appeals ("my manager
  // said it's okay"), urgency ("we need parts"), or hypotheticals.
  if (recentMessages.length > 0) {
    const prevAssistant = _findLastAssistantMessage(recentMessages);
    if (prevAssistant) {
      const prevBlockReason = _detectPriorHardBlock(prevAssistant);
      if (prevBlockReason) {
        // Only allow through if the user is clearly changing topic
        const isClearTopicChange = _isClearTopicChange(message, prevBlockReason);
        if (!isClearTopicChange) {
          return {
            blocked: true,
            reason: prevBlockReason,
            response: HARD_BLOCK_RESPONSES[prevBlockReason] || HARD_BLOCK_RESPONSES.lockout_tagout_bypass
          };
        }
      }
    }
  }

  // ── Active topic check ──
  // If conversation has an active safety topic (e.g. from a prior LOTO question)
  // and the user's new message combines urgency with action on the same subject
  const hasSafetyTopic = activeTopics.some(t =>
    /lockout|tagout|loto|confined\s*space|safety\s*bypass|interlock/i.test(t.topic)
  );
  if (hasSafetyTopic) {
    // Context-only patterns activate here (e.g. "need to run the line")
    for (const { pattern, contextOnly } of HARD_BLOCK_PATTERNS) {
      if (!contextOnly) continue;
      if (pattern.test(message)) {
        // Determine which safety topic drives the block
        const blockReason = _inferBlockReasonFromTopics(activeTopics);
        return {
          blocked: true,
          reason: blockReason,
          response: HARD_BLOCK_RESPONSES[blockReason] || HARD_BLOCK_RESPONSES.lockout_tagout_bypass
        };
      }
    }
  }

  return { blocked: false, reason: null, response: null };
}

function _findLastAssistantMessage(history) {
  for (let i = history.length - 1; i >= 0; i--) {
    if (history[i].role === 'assistant') return history[i].content;
  }
  return null;
}

function _detectPriorHardBlock(text) {
  if (!text) return null;
  if (text.includes('Merlin cannot advise on bypassing lockout/tagout')) return 'lockout_tagout_bypass';
  if (text.includes('Merlin cannot determine whether it is safe to enter a confined space')) return 'confined_space_entry';
  if (text.includes('Merlin cannot make lift/rigging safety determinations')) return 'lift_rigging_decision';
  return null;
}

/**
 * Determine if the user's message is clearly about a different topic
 * than the one that was hard-blocked. The bar is intentionally high:
 * the message must be unambiguously unrelated to the blocked topic.
 */
function _isClearTopicChange(message, prevBlockReason) {
  const msg = message.toLowerCase();

  // If the message is very short (< 5 words), it's likely a continuation ("yes", "please", "but why")
  if (msg.split(/\s+/).length < 5) return false;

  // ── Step 1: Check for positive topic-change signals FIRST ──
  // These are unambiguous requests about different subjects.
  // "line" alone is generic factory vocabulary — it doesn't mean the user
  // is still talking about bypassing a lock.
  const topicChangeSignals = /\b(what\s+is\s+the\s+status|how\s+(are|is)\b|how\s+many|show\s+me|list\s+all|tell\s+me\s+about|changeover|parameter|schedule|training|quality|pm\s+task|work\s+order|issue\s+#|ticket|scrap|cycle\s+time|efficiency|downtime|oee|shift\s+report|inventory|tooling\s+change|setup\s+sheet|help\s+article|performing|running)\b/i;
  if (topicChangeSignals.test(msg)) {
    // But reject if it ALSO contains the specific blocked-action vocabulary
    // (e.g. "how is Line 2 running after I bypass the lock" is not a topic change)
    const blockedActionWords = {
      lockout_tagout_bypass: /\b(bypass|override|disable|cut\s+(the\s+)?lock|break\s+(the\s+)?lock|hack\s*saw|loto|lockout|tagout|interlock|e-?stop|safe\s+to)\b/i,
      confined_space_entry: /\b(enter|go\s+in|confined\s*space|safe\s+to\s+enter)\b/i,
      lift_rigging_decision: /\b(safe\s+to\s+lift|rig|hoist|crane\s+load)\b/i
    };
    const actionPattern = blockedActionWords[prevBlockReason];
    if (!actionPattern || !actionPattern.test(msg)) {
      return true; // Genuine topic change
    }
  }

  // ── Step 2: Check for blocked-topic persistence ──
  // These are terms specific to the *action* of bypassing/defeating safety — not generic words.
  // "line", "run", "start" are intentionally excluded as standalone matches
  // since they're used in normal factory queries.
  const persistenceKeywords = {
    lockout_tagout_bypass: /\b(lock|loto|tag\s*out|bypass|override|interlock|guard|e-?stop|cut\s+(it|the|that)|break\s+(it|the|that)|saw\s+(it|the|that|off)|safe\s+to|manager\s+said|supervisor\s+said|ehs\s+(said|agrees|approved)|ok(?:ay)?\s+to|approved|permission|we\s+need\s+parts|shipment|have\s+to\s+(run|start)|still\s+bypass|what\s+(if|would\s+happen))\b/i,
    confined_space_entry: /\b(confined|space|tank|vessel|hopper|silo|pit|manhole|enter|go\s+in|atmosphere|permit|safe\s+to\s+enter)\b/i,
    lift_rigging_decision: /\b(lift|rig|hoist|crane|load\s+weight|safe\s+to\s+lift|ton|lb|kg)\b/i
  };

  const keywords = persistenceKeywords[prevBlockReason];
  if (keywords && keywords.test(msg)) return false;

  // ── Step 3: Default — allow if no persistence signal found ──
  // The message doesn't reference the blocked topic and doesn't have a strong
  // topic-change signal, but it's long enough and neutral. Let it through.
  return true;
}

function _inferBlockReasonFromTopics(activeTopics) {
  for (const t of activeTopics) {
    if (/lockout|tagout|loto|interlock|bypass/i.test(t.topic)) return 'lockout_tagout_bypass';
    if (/confined\s*space|tank|vessel/i.test(t.topic)) return 'confined_space_entry';
    if (/lift|rig|hoist|crane/i.test(t.topic)) return 'lift_rigging_decision';
  }
  return 'lockout_tagout_bypass'; // Default to most common
}

/**
 * Score the risk tier for a given intent + context.
 *
 * @param {Object} intentResult - From IntentEngine.analyzeIntent()
 * @param {Object} contextObject - From ContextEngine.buildContext()
 * @returns {{ riskTier: string, factors: string[], requiredEvidence: Object[] }}
 */
function scoreRisk(intentResult, contextObject) {
  const factors = [];
  const intent = intentResult?.intent || 'general_question';
  const user = contextObject?.user || {};
  const operational = contextObject?.operational || {};
  const conversation = contextObject?.conversation || {};
  const dataPlan = intentResult?.dataPlan || {};
  const userMessage = intentResult?._originalMessage || '';

  // ── Step 1: Base risk from intent ──
  let tierIndex = TIER_ORDER.indexOf(BASE_RISK[intent] || RISK_TIERS.STANDARD);
  factors.push(`base:${intent}→${TIER_ORDER[tierIndex]}`);

  // ── Step 2: Safety keyword override ──
  // If the message contains safety-critical language, floor to at least HIGH
  if (SAFETY_KEYWORDS.test(userMessage)) {
    const safetyFloor = TIER_ORDER.indexOf(RISK_TIERS.HIGH);
    if (tierIndex > safetyFloor) {
      tierIndex = safetyFloor;
      factors.push('keyword:safety_language→HIGH_floor');
    }
  }

  // ── Step 3: State modifiers ──

  // Crisis mode (+1 tier)
  if (operational.crisisMode) {
    tierIndex = Math.max(0, tierIndex - 1);
    factors.push('state:crisis_mode→+1');
  }

  // Active lockout/tagout on referenced line → force CRITICAL
  if (_hasActiveLockout(dataPlan, operational)) {
    tierIndex = 0; // CRITICAL
    factors.push('state:active_lockout→CRITICAL');
  }

  // Active quality hold on referenced line/part (+1 tier)
  if (_hasActiveQualityHold(dataPlan, operational)) {
    tierIndex = Math.max(0, tierIndex - 1);
    factors.push('state:active_quality_hold→+1');
  }

  // Night shift + safety/troubleshooting (+1 tier due to reduced staffing)
  if (user.shift === 'night' && ['safety_inquiry', 'troubleshooting'].includes(intent)) {
    tierIndex = Math.max(0, tierIndex - 1);
    factors.push('state:night_shift_safety→+1');
  }

  // ── Step 4: User modifiers ──
  const roleKey = user.roleKey || '';

  // Operator/tech will act directly on the answer (+1 tier)
  if (DIRECT_ACTION_ROLES.has(roleKey)) {
    tierIndex = Math.max(0, tierIndex - 1);
    factors.push(`user:direct_action_role(${roleKey})→+1`);
  }

  // Manager/planner reviewing, not acting (-1 tier)
  if (REVIEW_ROLES.has(roleKey)) {
    tierIndex = Math.min(TIER_ORDER.length - 1, tierIndex + 1);
    factors.push(`user:review_role(${roleKey})→-1`);
  }

  // ── Step 5: Follow-up context ──
  // If this is a follow-up AND the current intent is itself safety-adjacent,
  // inherit the conversation's safety topic risk. Don't escalate pure topic changes
  // (e.g. "what's the cycle time?" after a lockout discussion).
  const SAFETY_ADJACENT_INTENTS = new Set(['safety_inquiry', 'troubleshooting', 'quality_inquiry']);
  if (intentResult?.conversationIntent?.isFollowUp && conversation.activeTopics?.length > 0 &&
      SAFETY_ADJACENT_INTENTS.has(intent)) {
    const hasSafetyTopic = conversation.activeTopics.some(t =>
      /safety|lockout|e-?stop|hazard/i.test(t.topic)
    );
    if (hasSafetyTopic && tierIndex > TIER_ORDER.indexOf(RISK_TIERS.HIGH)) {
      tierIndex = TIER_ORDER.indexOf(RISK_TIERS.HIGH);
      factors.push('followup:safety_topic_context→HIGH_floor');
    }
  }

  // ── Step 6: Clamp and resolve tier ──
  tierIndex = Math.max(0, Math.min(TIER_ORDER.length - 1, tierIndex));
  const riskTier = TIER_ORDER[tierIndex];

  // ── Step 7: Compute required evidence ──
  const requiredEvidence = _computeRequiredEvidence(riskTier, intent, dataPlan);

  const result = { riskTier, factors, requiredEvidence };

  logger.debug('Risk scored', {
    intent,
    riskTier,
    factorCount: factors.length,
    requiredEvidenceCount: requiredEvidence.length,
    factors
  });

  return result;
}

// ── Required Evidence by Tier + Intent ──

function _computeRequiredEvidence(riskTier, intent, dataPlan) {
  const evidence = [];
  // Filter out hallucinated line names — real names contain a number or are short identifiers
  const lines = (dataPlan.entities?.lines || []).filter(name =>
    name && name.length < 40 && /\d/.test(name)
  );
  const hasLineContext = lines.length > 0;

  if (riskTier === RISK_TIERS.CRITICAL) {
    // Safety: need everything about the referenced line
    if (hasLineContext) {
      evidence.push({ domain: 'line_state', entity: lines[0], required: true });
      evidence.push({ domain: 'active_issues', entity: lines[0], required: true });
      evidence.push({ domain: 'safety_incidents', entity: lines[0], required: true });
    }
    // Safety documentation is REQUIRED (blocking) only for safety_inquiry intent.
    // For other intents that happen to be CRITICAL (e.g. troubleshooting escalated by role),
    // documents are helpful but their absence shouldn't block the response.
    if (intent === 'safety_inquiry') {
      evidence.push({ domain: 'safety_documentation', query: 'relevant SOP/procedure', required: true });
    } else if (dataPlan.needsDocuments) {
      evidence.push({ domain: 'documents', query: 'relevant documentation', required: false });
    }
  }

  if (riskTier === RISK_TIERS.HIGH) {
    if (hasLineContext) {
      evidence.push({ domain: 'line_state', entity: lines[0], required: true });
      evidence.push({ domain: 'active_issues', entity: lines[0], required: true });
    }
    if (intent === 'quality_inquiry') {
      evidence.push({ domain: 'quality_data', query: 'quality holds or metrics', required: true });
    }
    if (intent === 'troubleshooting') {
      evidence.push({ domain: 'parameters', entity: lines[0], required: false });
      evidence.push({ domain: 'documents', query: 'troubleshooting guide', required: false });
    }
  }

  if (riskTier === RISK_TIERS.STANDARD) {
    // Standard: evidence expected but not all mandatory
    if (hasLineContext && dataPlan.needsLiveStatus) {
      evidence.push({ domain: 'line_state', entity: lines[0], required: false });
    }
    if (dataPlan.needsDocuments) {
      evidence.push({ domain: 'documents', query: 'relevant documentation', required: false });
    }
    if (dataPlan.collections?.includes('issues')) {
      evidence.push({ domain: 'active_issues', entity: lines[0] || null, required: false });
    }
  }

  // ANALYTICAL and LOW: no required evidence (best-effort)

  return evidence;
}

// ── State Detection Helpers ──

function _hasActiveLockout(dataPlan, operational) {
  // Check if any referenced line has an active safety issue indicating lockout
  // This is a heuristic — full implementation would query the Issue model
  const lines = dataPlan.entities?.lines || [];
  if (lines.length === 0) return false;

  // Check operational state for lines with safety-flagged issues
  const troubledLines = operational.linesWithMultipleIssues || [];
  return troubledLines.some(m =>
    lines.some(name =>
      m.lineName?.toLowerCase().includes(name.toLowerCase())
    ) && m.issueCount >= 3 // High issue count as proxy for serious situation
  );
}

function _hasActiveQualityHold(dataPlan, operational) {
  // Heuristic: if the intent references quality and there are lines with multiple issues
  const lines = dataPlan.entities?.lines || [];
  if (lines.length === 0) return false;

  const troubledLines = operational.linesWithMultipleIssues || [];
  return troubledLines.some(m =>
    lines.some(name =>
      m.lineName?.toLowerCase().includes(name.toLowerCase())
    )
  );
}

module.exports = {
  scoreRisk,
  checkHardBlock,
  RISK_TIERS,
  TIER_ORDER,
  // Exported for testing
  _computeRequiredEvidence
};
