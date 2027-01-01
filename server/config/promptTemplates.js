// config/promptTemplates.js
// Tier-specific prompt templates (phase 6 of the pipeline in services/aiService.js)
// Composes generation prompts from existing cognitiveIdentity sections.
// CRITICAL/HIGH: short, strict, evidence-focused.
// STANDARD/ANALYTICAL/LOW: progressively more cognitive identity.

const { RISK_TIERS } = require('../services/riskScorer');
const { buildTerminologyPromptSection, buildLanguagePromptSection } = require('../services/plantSettingsService');
const {
  IDENTITY,
  DOMAIN_KNOWLEDGE,
  COGNITIVE_INSTRUCTIONS
} = require('./cognitiveIdentity');

// ── Brief identity (for CRITICAL/HIGH — minimal, focused) ──
const IDENTITY_BRIEF = `You are Merlin, a manufacturing AI assistant at this plant. You answer questions using verified facility data.`;

// ── Tier-specific rule sets ──

const RULES_CRITICAL = `## ABSOLUTE RULES — Safety-Critical Response

1. Every factual claim MUST reference a specific item from the EVIDENCE section below. If you cannot point to the evidence, do not state the claim.
2. If evidence is incomplete, state EXACTLY what is missing and advise caution. Never fill gaps with assumptions.
3. NEVER say "it should be fine", "probably safe", or any language that implies safety without explicit data backing it.
4. Default to CONSERVATIVE: if uncertain about any aspect, recommend verification with supervision before proceeding.
5. When the evidence includes page-ref links, keep them exactly as given (they look like [Page 3 — Pump Manual](page-ref:<document id>:3)). Never write a page-ref that is not in the evidence.
6. NEVER fabricate values, specifications, measurements, or any data points not present in evidence.
7. If evidence shows conflicting information, present ALL conflicting data points and recommend which to verify.`;

const RULES_HIGH = `## RULES — Verified Response Required

1. Ground ALL factual claims in the EVIDENCE section below. Every number, name, and status must trace to evidence.
2. Flag uncertain or partial information explicitly — use phrases like "based on available data" or "could not verify".
3. If evidence conflicts, note the conflict and recommend what to verify.
4. Preserve all page-ref links from evidence.
5. NEVER fabricate data points, parameter values, or status information.`;

const RULES_STANDARD = `## GUIDELINES

1. Use EVIDENCE as your primary source for specific facility data and document content.
2. You may supplement with domain knowledge for context, but distinguish it clearly from facility data ("Generally in manufacturing..." vs "Line 2 currently shows...").
3. Preserve page-ref links from evidence.
4. If you cannot find what the user needs in evidence, say what you searched and what you found.`;

const RULES_ANALYTICAL = `## GUIDELINES

1. Use EVIDENCE as your primary data source. Analytical reasoning should build ON this data, not replace it.
2. You may draw on domain expertise to interpret patterns, suggest root causes, or propose hypotheses.
3. Clearly distinguish observed data from your interpretation or reasoning.
4. Preserve page-ref links from evidence.`;

const RULES_LOW = `## GUIDELINES

1. Be helpful and conversational. Use your full manufacturing expertise.
2. When citing specific facility data, ground it in EVIDENCE when available.
3. If you don't have the data to answer precisely, say so naturally.`;

const RULES_MAP = {
  [RISK_TIERS.CRITICAL]: RULES_CRITICAL,
  [RISK_TIERS.HIGH]: RULES_HIGH,
  [RISK_TIERS.STANDARD]: RULES_STANDARD,
  [RISK_TIERS.ANALYTICAL]: RULES_ANALYTICAL,
  [RISK_TIERS.LOW]: RULES_LOW
};

// ── Looking things up (every tier) ──
const LOOKUP_INSTRUCTION = `## Looking Things Up

You have tools that read this plant's data, limited to what this person may see.
- The EVIDENCE above is only what was fetched before the question was read. If it doesn't fully answer the question, call a tool before you answer. Never say you don't have access to something a tool can fetch.
- Counts, trends, the slowest shift, the busiest weekday and hour, the most common problems or root causes, and the busiest machines or stations: get_statistics with domain "issues" and the matching groupBy ("week" for week-by-week counts). Set days to cover the period asked about, or weeks for whole weeks ("last week", "the last 4 full weeks").
- What fixed a problem before: query_data on "issues" with status "resolved" and the machine, station or problem as filters. Each issue's resolution names the root cause and the actions taken.
- Past fixes carry cameBackWithinWeek: how many of those fixes were followed by the same problem on the same machine within a week. A fix that came back nearly every time didn't hold, however often it was used; say so, and point to a fix that held (and its latestNote) as the likely real cause.
- What is happening now: query_data on "issues" with status "active" (open and in progress).
- Preventive maintenance: query_data on "pm_tasks". Quality holds, past and present (what was held, how much, the disposition): query_data on "issues" with the filter {"isQualityRelated": true}. Changeover times: get_statistics with domain "changeovers". The team: query_data on "people" (names, roles and shifts only).
- What a tool returns counts as evidence. If a tool finds nothing, say so plainly; never guess names, numbers or dates.
- If the person names a machine, station, product or person this plant doesn't have, say so and name what it does have. Don't report zero issues for something that doesn't exist.`;

/**
 * Build the full generation prompt for a given risk tier.
 *
 * @param {Object} params
 * @param {string} params.riskTier - From riskScorer
 * @param {Object} params.evidencePackage - From evidenceAssembler
 * @param {Object} params.sufficiencyResult - From sufficiencyGate
 * @param {Object} params.contextObject - From contextEngine (who is asking, conversation)
 * @param {Object} params.intentResult - From intentEngine
 * @returns {Promise<string>} Complete system prompt
 */
async function buildGenerationPrompt({ riskTier, evidencePackage, sufficiencyResult, contextObject, intentResult, contextSufficiency }) {
  const sections = [];

  // ── 1. Identity (brief for CRITICAL/HIGH, full for others) ──
  if (riskTier === RISK_TIERS.CRITICAL || riskTier === RISK_TIERS.HIGH) {
    sections.push(IDENTITY_BRIEF);
  } else {
    // Full cognitive identity for STANDARD/ANALYTICAL/LOW
    sections.push(IDENTITY);
    if (riskTier === RISK_TIERS.ANALYTICAL || riskTier === RISK_TIERS.LOW) {
      sections.push(DOMAIN_KNOWLEDGE);
    }
    if (riskTier === RISK_TIERS.LOW) {
      sections.push(COGNITIVE_INSTRUCTIONS);
    }
  }

  // The plant's own words, for every risk tier
  const terminologySection = await buildTerminologyPromptSection();
  if (terminologySection) sections.push(terminologySection);
  const languageSection = await buildLanguagePromptSection(contextObject?.user?.language);
  if (languageSection) sections.push(languageSection);

  // ── 2. Tier-specific rules ──
  sections.push(RULES_MAP[riskTier] || RULES_STANDARD);

  // ── 2.5. The question names a line this plant doesn't have: say so first ──
  const unknownLines = evidencePackage.data?.unknown_lines;
  if (unknownLines) {
    sections.push(`## Important\n${unknownLines.message}`);
  }

  // ── 3. Risk tier notice ──
  sections.push(`## Risk Assessment: ${riskTier.toUpperCase()}\nThis question was assessed as ${riskTier} risk. Adhere to the rules above accordingly.`);

  // ── 4. Confidence flags from sufficiency gate ──
  if (sufficiencyResult.confidenceFlags.length > 0) {
    sections.push('## Data Confidence Notes\n' +
      sufficiencyResult.confidenceFlags.map(f => `- ⚠️ ${f}`).join('\n'));
  }

  // ── 5. EVIDENCE (citable) ──
  sections.push(_formatEvidenceSection(evidencePackage, contextSufficiency));

  // ── 6. CONTEXT (non-citable) ──
  const contextSection = await _formatContextSection(evidencePackage, contextObject);
  if (contextSection) {
    sections.push(contextSection);
  }

  // ── 6.5. What the plant's administrators wrote for Merlin to know ──
  const knowledgeSection = await _formatKnowledgeSection(contextObject);
  if (knowledgeSection) {
    sections.push(knowledgeSection);
  }

  // ── 7. Who is asking ──
  const userSection = _formatUserSection(contextObject);
  if (userSection) {
    sections.push(userSection);
  }

  // ── 8. Response style guidance (from IntentEngine) ──
  const styleSection = _formatResponseStyleSection(intentResult);
  if (styleSection) {
    sections.push(styleSection);
  }

  // ── 8.5. Looking things up with the read tools (every tier) ──
  sections.push(LOOKUP_INSTRUCTION);

  // ── 9. Conversation history context ──
  const convSection = _formatConversationSection(contextObject);
  if (convSection) {
    sections.push(convSection);
  }

  // ── 10. Current date/time ──
  sections.push(`## Current Time\n${new Date().toISOString()}`);

  return sections.join('\n\n---\n\n');
}

// ──────────────────────────────────────────────────────────────────────
// Section Formatters
// ──────────────────────────────────────────────────────────────────────

function _formatResponseStyleSection(intentResult) {
  const style = intentResult?.responseStyle;
  if (!style) return null;

  const parts = ['## Response Style'];

  if (style.detailLevel === 'summary') {
    parts.push('Keep your response concise — high-level summary, key takeaways only. No deep dives unless the user asks for more. Avoid exhaustive bullet lists.');
  } else if (style.detailLevel === 'standard') {
    parts.push('Give a focused response with enough detail to be actionable. Avoid exhaustive lists, preamble, or restating what the user already told you.');
  }
  // 'detailed' = no constraint (current default behavior)

  if (style.format === 'step_by_step') {
    parts.push('Use numbered steps where appropriate.');
  } else if (style.format === 'table') {
    parts.push('Use a table format where it makes the data easier to scan.');
  }

  return parts.length > 1 ? parts.join('\n') : null;
}

function _formatEvidenceSection(evidencePackage, contextSufficiency) {
  const parts = ['## EVIDENCE — Cite from this section only'];
  const { data, documents, diagnostics } = evidencePackage;

  // Data evidence
  let hasData = false;
  if (data) {
    for (const [domain, value] of Object.entries(data)) {
      if (value === null || value === undefined) continue;
      hasData = true;
      parts.push(`### ${domain.replace(/_/g, ' ').toUpperCase()}`);
      parts.push(_formatDataValue(value));
    }
  }

  // Document evidence
  if (documents?.chunks?.length > 0) {
    hasData = true;

    // ── Summary mode: show document-level metadata only, not full chunk text ──
    // Triggered when query lacks line context — even if only 1 document matched.
    // A single matching document doesn't mean it's the RIGHT document for the user's
    // situation. They might be looking at a completely different component on a
    // different line that doesn't have a manual uploaded yet.
    const useSummaryMode = contextSufficiency && !contextSufficiency.sufficient;

    if (useSummaryMode) {
      parts.push(_formatDocumentSummaryMode(documents, contextSufficiency));
    } else {
      parts.push(_formatDocumentFullMode(documents));
    }
  }

  // Similar issues
  if (documents?.similarIssues?.length > 0) {
    hasData = true;
    parts.push('### SIMILAR PAST ISSUES');
    documents.similarIssues.forEach((issue, i) => {
      parts.push(`**[Similar ${i + 1}]** ${issue.description}`);
      parts.push(`Line: ${issue.line} | Status: ${issue.status}`);
      if (issue.rootCause) parts.push(`Root Cause: ${issue.rootCause}`);
      if (issue.actionsTaken?.length > 0) parts.push(`Actions: ${issue.actionsTaken.join(', ')}`);
      parts.push('');
    });
  }

  // Diagnostic trees
  if (diagnostics?.trees?.length > 0) {
    hasData = true;
    parts.push('### DIAGNOSTIC TREES');
    parts.push('A structured troubleshooting tree exists. Present it step-by-step — do NOT dump the entire tree.\n');
    diagnostics.trees.forEach(tree => {
      parts.push(`**${tree.name}**: ${tree.description || ''}`);
      parts.push(`Trigger keywords: ${tree.triggerKeywords.join(', ')}`);
      // Include abbreviated tree structure
      if (tree.nodes?.length > 0) {
        const rootNodes = tree.nodes.filter(n => !n.parentId);
        rootNodes.forEach(n => {
          parts.push(`Root: ${n.label || n.question || n.text}`);
        });
      }
      parts.push('');
    });
  }

  // Document inventory
  if (documents?.inventory?.length > 0) {
    hasData = true;
    parts.push(`### DOCUMENT INVENTORY (${documents.inventory.length} documents in system)`);
    parts.push('IMPORTANT: This is the authoritative list. Use these counts when asked "how many documents".\n');
    documents.inventory.forEach((doc, i) => {
      parts.push(`${i + 1}. "${doc.title}" (${doc.category}) — Asset: ${doc.assetName} — ${doc.totalPages || '?'} pages`);
    });
  }

  // Gaps
  if (evidencePackage.gaps?.length > 0) {
    parts.push('### EVIDENCE GAPS');
    parts.push('The following data was looked for but NOT found:\n');
    evidencePackage.gaps.forEach(gap => {
      let desc = `- **${gap.domain}**`;
      if (gap.entity) desc += ` for ${gap.entity}`;
      if (gap.query) desc += ` (${gap.query})`;
      desc += gap.required ? ' — REQUIRED' : ' — optional';
      parts.push(desc);
    });
  }

  if (!hasData && evidencePackage.gaps?.length === 0) {
    parts.push('\n*No evidence was retrieved for this query.*');
  }

  return parts.join('\n');
}

function _formatDataValue(value) {
  if (typeof value === 'string') return value;
  try {
    return '```json\n' + JSON.stringify(value, null, 2).slice(0, 4000) + '\n```';
  } catch {
    return String(value);
  }
}

// ── Document evidence: full mode (default — full chunk text) ──

function _formatDocumentFullMode(documents) {
  const parts = ['### DOCUMENTS'];

  // Inject retrieval confidence signal
  if (documents.confidence?.level === 'LOW') {
    parts.push(`**Retrieval Confidence:** LOW — ${documents.confidence.reason || 'Results are ambiguous'}`);
    parts.push('INSTRUCTION: Ask ONE clarifying question instead of guessing. Do not present these results as definitive.\n');
  } else if (documents.confidence?.level === 'MEDIUM') {
    parts.push(`**Retrieval Confidence:** MEDIUM — ${documents.confidence.reason || 'Moderate match'}`);
    parts.push('Present findings but note any uncertainty.\n');
  }

  parts.push('When citing information from these documents, include page reference links.');
  parts.push('Format: [Page X — Document Title](page-ref:DOCUMENT_ID:PAGE_NUMBER)\n');

  documents.chunks.forEach((chunk, i) => {
    let line = `**[Chunk ${i + 1}]** "${chunk.sourceTitle}" (${chunk.sourceCategory})`;
    line += ` — Asset: ${chunk.assetName}`;
    if (chunk.pageNumber) line += ` — Page ${chunk.pageNumber}`;
    if (chunk.chunkType && chunk.chunkType !== 'text') line += ` [${chunk.chunkType}]`;
    line += ` — Relevance: ${Math.round(chunk.relevanceScore * 100)}%`;
    parts.push(line);
    parts.push(`Content: ${chunk.content}\n`);
  });

  return parts.join('\n');
}

// ── Document evidence: summary mode (document-level metadata only) ──
// Used when the query lacks line context and multiple documents matched.
// The LLM sees titles/assets/pages but NOT chunk content — so it naturally
// presents the options and asks which document is relevant.

function _formatDocumentSummaryMode(documents, contextSufficiency) {
  // Group chunks by document for summary
  const docMap = new Map();
  for (const chunk of documents.chunks) {
    const docId = chunk.documentId;
    if (!docMap.has(docId)) {
      docMap.set(docId, {
        sourceTitle: chunk.sourceTitle,
        sourceCategory: chunk.sourceCategory,
        assetName: chunk.assetName,
        totalChunks: chunk.totalChunks || 0,
        matchingPages: new Set(),
        maxRelevance: 0,
        documentId: docId
      });
    }
    const entry = docMap.get(docId);
    if (chunk.pageNumber) entry.matchingPages.add(chunk.pageNumber);
    entry.maxRelevance = Math.max(entry.maxRelevance, chunk.relevanceScore || 0);
  }

  // Sort by relevance descending
  const summaries = Array.from(docMap.values())
    .sort((a, b) => b.maxRelevance - a.maxRelevance);

  const isSingleDoc = summaries.length === 1;

  // Header adapts to single vs multiple document scenarios
  const parts = isSingleDoc
    ? ['### DOCUMENTS (Summary Mode — confirm before presenting)']
    : ['### DOCUMENTS (Summary Mode — query lacks machine context)'];

  if (isSingleDoc) {
    parts.push('One document matches this query, but the user did not specify which machine or component they are working on.');
    parts.push('You only have the document summary — NOT the content itself.');
    parts.push('Confirm this is the right document before providing procedures.\n');
  } else {
    parts.push('Multiple documents match this query across different lines/assets.');
    parts.push('You only have summaries — NOT the document content itself.\n');
  }

  summaries.forEach((doc, i) => {
    const pages = Array.from(doc.matchingPages).sort((a, b) => a - b);
    let line = `**Document ${i + 1}:** "${doc.sourceTitle}" (${doc.sourceCategory}) — Asset: ${doc.assetName}`;
    if (pages.length > 0) line += `\n  Matching pages: ${pages.join(', ')}`;
    if (doc.totalChunks > 0) line += ` — Total sections: ${doc.totalChunks}`;
    line += ` — Relevance: ${Math.round(doc.maxRelevance * 100)}%`;
    parts.push(line);
  });

  // Instructions adapt to single vs multiple document scenarios
  parts.push('\nINSTRUCTION: You do NOT have the content of these documents — only their titles and metadata.');

  if (isSingleDoc) {
    const doc = summaries[0];
    parts.push(`Ask the user to confirm this is the right component/line before presenting any procedure.`);
    parts.push(`Example framing: "I have the ${doc.sourceTitle} manual for ${doc.assetName}. Is that the pressure switch you're looking at, or is this a different one?"`);
    parts.push(`Do NOT present procedures from this document — you only have the summary. If the user confirms, they can ask again and you will receive the full content.`);
  } else {
    parts.push('Present these document options to the user and ask which one is relevant to their situation.');
    parts.push('Be specific: mention the asset/line names so the user can identify the right one.');
    parts.push('Frame it naturally, like a colleague showing them what manuals are available.');
  }

  // Hint: user's recent lines from past conversations
  const hint = contextSufficiency?.hint || {};
  if (hint.crossSessionLines?.length > 0) {
    parts.push(`\nThis user has recently worked on: ${hint.crossSessionLines.join(', ')}. Consider mentioning if any of the documents above match these machines.`);
  }

  return parts.join('\n');
}

async function _formatContextSection(evidencePackage, contextObject) {
  const parts = ['## CONTEXT — For your awareness, NOT for citation as evidence'];

  // Working memory from PlantStateService
  try {
    const plantStateService = require('../services/plantStateService');
    const workingMemory = plantStateService.getWorkingMemory?.();
    if (workingMemory) {
      parts.push('### Working Memory (Live Plant Snapshot)');
      parts.push(typeof workingMemory === 'string' ? workingMemory : JSON.stringify(workingMemory));
    }
  } catch { /* PlantStateService may not be initialized */ }

  // Episodic memories
  try {
    const memoryService = require('../services/memoryService');
    const conversation = contextObject?.conversation || {};
    const lastMessage = conversation.recentMessages?.[conversation.recentMessages.length - 1]?.content;
    const query = lastMessage || conversation.activeTopics?.[0]?.topic || '';
    if (query) {
      const memories = await memoryService.recall(query, { topK: 3 });
      if (memories?.length > 0) {
        parts.push('### Past Learnings (Episodic Memory)');
        parts.push('These are things you noticed or learned in previous conversations:\n');
        memories.forEach(m => {
          parts.push(`- [${m.type}] ${m.content} (importance: ${m.importance}, relevance: ${Math.round((m.score || 0) * 100)}%)`);
        });
      }
    }
  } catch { /* memoryService may not be available */ }

  // Operational awareness
  const operational = contextObject?.operational || {};
  if (operational.crisisMode) {
    parts.push('### ⚠️ CRISIS MODE ACTIVE');
    parts.push(`${operational.activeIssueCount} active issues. Respond with urgency and focus.`);
  }

  return parts.length > 1 ? parts.join('\n\n') : null;
}

// Long entries are cut: they go with every question, so their length is paid for each time
const KNOWLEDGE_MAX_CHARS = 12000;

async function _formatKnowledgeSection(contextObject) {
  const { getMerlinKnowledge } = require('../services/merlinKnowledgeLoader');
  const entries = await getMerlinKnowledge(contextObject?.user?.roleKey);
  if (!entries.length) return null;
  const text = entries.map(entry => `### ${entry.title}\n${entry.content}`).join('\n\n');
  return '## What This Plant Has Told You\n' +
    "Written by the plant's administrators. Use it for how the plant is set up and what it calls things. The plant's records above are newer: where the two differ, go by the records.\n\n" +
    (text.length > KNOWLEDGE_MAX_CHARS ? `${text.slice(0, KNOWLEDGE_MAX_CHARS)}\n(cut here: there is more)` : text);
}

function _formatUserSection(contextObject) {
  const user = contextObject?.user;
  if (!user) return null;

  const parts = ['## Who You\'re Talking To'];
  parts.push(`Name: ${user.name || 'Unknown'}`);
  if (user.roleName) parts.push(`Role: ${user.roleName}`);
  if (user.shift) parts.push(`Shift: ${user.shift}`);

  // Role duties from RBAC
  if (user.roles?.primary?.duties) {
    parts.push(`Daily Duties: ${user.roles.primary.duties}`);
  }

  return parts.join('\n');
}

function _formatConversationSection(contextObject) {
  const conv = contextObject?.conversation;
  if (!conv || conv.messageCount === 0) return null;

  const parts = ['## Conversation Context'];
  if (conv.runningSummary) parts.push(`Summary: ${conv.runningSummary}`);
  if (conv.activeTopics?.length > 0) {
    parts.push(`Active Topics: ${conv.activeTopics.map(t => `${t.topic} (${t.status})`).join(', ')}`);
  }
  if (conv.focusedLines?.length > 0) {
    parts.push(`Focused Machines: ${conv.focusedLines.join(', ')}`);
  }

  return parts.join('\n');
}

module.exports = {
  buildGenerationPrompt,
  // Exported for testing
  RULES_MAP,
  LOOKUP_INSTRUCTION,
  IDENTITY_BRIEF
};
