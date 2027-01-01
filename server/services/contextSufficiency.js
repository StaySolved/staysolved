// services/contextSufficiency.js
// Two structural checks for query context quality (no LLM calls — pure signal evaluation):
//
// 1. assessContextSufficiency() — Document-level: does a document-seeking query have enough
//    operational context for full retrieval, or should Merlin show document summaries and ask?
//
// 2. assessClarificationNeed() — Pipeline-level: is a query too vague to route to agents at all?
//    For troubleshooting/parameter queries with no line AND no symptoms, skip retrieval
//    entirely and ask a short clarifying question. This prevents Merlin from dumping a wall of
//    text when the user says something like "the mixer isn't working" with no other context.

const { CONTEXT_SUFFICIENCY } = require('../config/aiChatConstants');
const { logger } = require('../utils/errorHandler');

/**
 * Assess whether a query has enough operational context for full document retrieval.
 *
 * @param {Object} intentResult - From intentEngine.analyzeIntent()
 * @param {Object} contextObject - From contextEngine.buildContext()
 * @returns {{ sufficient: boolean, reason: string, hint: Object }}
 */
function assessContextSufficiency(intentResult, contextObject) {
  if (!CONTEXT_SUFFICIENCY?.ENABLED) {
    return { sufficient: true, reason: 'Context sufficiency check disabled', hint: {} };
  }

  const dataPlan = intentResult?.dataPlan || {};
  const conversationIntent = intentResult?.conversationIntent || {};
  const conversation = contextObject?.conversation || {};
  const crossSession = contextObject?.crossSession || {};
  const user = contextObject?.user || {};

  // ── Check 1: Is this even a document-seeking query? ──
  const isDocumentSeeking = dataPlan.needsDocuments
    || intentResult?.intent === 'document_lookup'
    || intentResult?.intent === 'troubleshooting';

  if (!isDocumentSeeking) {
    return { sufficient: true, reason: 'Not a document-seeking query', hint: {} };
  }

  // ── Check 2: Are lines identified in the intent? ──
  const intentLines = dataPlan.entities?.lines || [];
  if (intentLines.length > 0) {
    return { sufficient: true, reason: `Machines identified in query: ${intentLines.join(', ')}`, hint: {} };
  }

  // ── Check 3: Are lines in the conversation context? ──
  const focusedLines = conversation.focusedLines || [];
  if (focusedLines.length > 0) {
    return { sufficient: true, reason: `Machines in conversation: ${focusedLines.join(', ')}`, hint: {} };
  }

  // ── Check 4: Is this a follow-up with implicit context? ──
  if (conversationIntent.isFollowUp && conversationIntent.implicitContext) {
    return { sufficient: true, reason: `Follow-up with context: ${conversationIntent.implicitContext}`, hint: {} };
  }

  // ── All checks failed — context is insufficient ──
  const crossSessionLines = crossSession.allFocusedLines || [];
  const hint = {
    crossSessionLines: crossSessionLines.slice(0, 6), // Cap for prompt size
    userRole: user.roleName || '',
    userRoleDuties: user.roles?.primary?.duties || ''
  };

  logger.info('Context sufficiency: INSUFFICIENT for document query', {
    intent: intentResult?.intent,
    crossSessionLines: hint.crossSessionLines,
    userRole: hint.userRole
  });

  return {
    sufficient: false,
    reason: 'Document-seeking query with no machine context',
    hint
  };
}

// ──────────────────────────────────────────────────────────────────────
// Clarification Gate — pre-retrieval vagueness check
// ──────────────────────────────────────────────────────────────────────

// Intents that require specific context (line, symptoms) to be actionable
const CONTEXT_REQUIRED_INTENTS = ['troubleshooting', 'parameter_query', 'quality_inquiry'];

// Patterns that indicate specificity even without a line name
const SPECIFICITY_PATTERNS = [
  /\b(alarm|error|fault|code)\s*[:#]?\s*\d/i,       // Error/alarm codes
  /\b[A-Z]{2,}-?\d{2,}/,                              // Part numbers (e.g., AB-1234)
  /\b\d{3,}\s*(psi|rpm|degrees?|°|bar|mm|inch)/i,     // Specific measurements
  /\b(wall\s*thickness|air\s*pressure|hydraulic\s*pressure|clamp\s*(force|tonnage)|cycle\s*time|set\s*point|setpoint|torque|feed\s*rate|spindle\s*speed)/i, // Specific technical terms
  /\b(cloudy|hazy|black\s*specks?|weld\s*lines?|flash|sink\s*marks?|warping|short\s*shots?|burrs?|cracks?|scratch(es)?|dents?|porosity|out\s*of\s*tolerance)/i, // Specific defect types
  /\b(gripper|suction\s*cups?|vacuum\s*generator|valve\s*block|solenoid|cylinder|sensor|servo|spindle|conveyor|chiller|heater\s*bands?|thermocouple|hydraulic\s*pump|bearing|gearbox)/i, // Specific components
];

/**
 * Assess whether a query is too vague to route to agents — should Merlin just ask
 * a clarifying question instead of retrieving data and documents?
 *
 * @param {Object} intentResult - From intentEngine.analyzeIntent()
 * @param {Object} contextObject - From contextEngine.buildContext()
 * @param {string} message - The raw user message
 * @returns {{ needsClarification: boolean, reason: string, suggestedQuestion: string }}
 */
function assessClarificationNeed(intentResult, contextObject, message) {
  if (!CONTEXT_SUFFICIENCY?.ENABLED) {
    return { needsClarification: false, reason: 'Clarification check disabled', suggestedQuestion: '' };
  }

  const intent = intentResult?.intent;
  const dataPlan = intentResult?.dataPlan || {};
  const conversationIntent = intentResult?.conversationIntent || {};
  const conversation = contextObject?.conversation || {};

  // ── Gate 1: Only check intents that need specific context ──
  if (!CONTEXT_REQUIRED_INTENTS.includes(intent)) {
    return { needsClarification: false, reason: `Intent '${intent}' does not require clarification`, suggestedQuestion: '' };
  }

  // ── Gate 2: Lines identified → sufficient context ──
  const intentLines = (dataPlan.entities?.lines || []).filter(m => m && m.length < 40);
  if (intentLines.length > 0) {
    return { needsClarification: false, reason: `Machine identified: ${intentLines.join(', ')}`, suggestedQuestion: '' };
  }

  // ── Gate 3: Conversation has focused lines → sufficient context ──
  const focusedLines = conversation.focusedLines || [];
  if (focusedLines.length > 0) {
    return { needsClarification: false, reason: `Conversation has focused machines: ${focusedLines.join(', ')}`, suggestedQuestion: '' };
  }

  // ── Gate 4: Follow-up with implicit context → sufficient ──
  if (conversationIntent.isFollowUp && conversationIntent.implicitContext) {
    return { needsClarification: false, reason: `Follow-up with context: ${conversationIntent.implicitContext}`, suggestedQuestion: '' };
  }

  // ── Gate 5: Message has specific technical content → sufficient ──
  if (message && SPECIFICITY_PATTERNS.some(pattern => pattern.test(message))) {
    return { needsClarification: false, reason: 'Message contains specific technical details', suggestedQuestion: '' };
  }

  // ── Gate 6: Long detailed message → probably has enough context ──
  const wordCount = (message || '').trim().split(/\s+/).length;
  if (wordCount > 25) {
    return { needsClarification: false, reason: `Message is detailed (${wordCount} words)`, suggestedQuestion: '' };
  }

  // ── All gates failed — query is too vague ──
  const suggestedQuestions = {
    troubleshooting: 'Ask which machine this is on and what specific symptoms they are seeing.',
    parameter_query: 'Ask which machine and which parameter they need.',
    quality_inquiry: 'Ask which machine or part is affected and what defect they are seeing.'
  };

  logger.info('Clarification needed — vague query detected', {
    intent,
    wordCount,
    message: message?.slice(0, 80)
  });

  return {
    needsClarification: true,
    reason: `Vague ${intent} query with no machine context or specific details`,
    suggestedQuestion: suggestedQuestions[intent] || 'Ask for more details about which machine and what the specific issue is.'
  };
}

module.exports = { assessContextSufficiency, assessClarificationNeed };
