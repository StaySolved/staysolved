// services/evidenceAssembler.js
// Evidence assembly (phase 4 of the pipeline in services/aiService.js)
// Structures all retrieved data into a typed evidence package.
// Explicitly separates EVIDENCE (citable facts) from CONTEXT (informational).

const { logger } = require('../utils/errorHandler');

/**
 * Assemble a structured evidence package from retrieval results.
 * This is the single source of truth for what the response generator can cite.
 *
 * @param {Object} params
 * @param {Object} params.dataResults - From DataRetrievalService
 * @param {Object} params.documentResults - From DocumentRetrievalService
 * @param {Object} params.contextObject - From ContextEngine
 * @param {Object} params.riskAssessment - From riskScorer
 * @param {Object} params.intentResult - From IntentEngine
 * @returns {Object} Structured evidence package
 */
function assembleEvidence({ dataResults, documentResults, contextObject, riskAssessment }) {
  const startTime = Date.now();

  // ── EVIDENCE: Facts that can be cited ──
  const data = _assembleDataEvidence(dataResults);
  const documents = _assembleDocumentEvidence(documentResults);
  const diagnostics = _assembleDiagnosticEvidence(documentResults);

  // ── CONTEXT: Informational, NOT citable as evidence ──
  const context = _assembleContext(contextObject);

  // ── GAPS: What was looked for but not found ──
  const gaps = _identifyGaps(riskAssessment, data, documents, dataResults);

  const evidence = {
    riskTier: riskAssessment.riskTier,
    riskFactors: riskAssessment.factors,
    timestamp: new Date().toISOString(),

    // Citable evidence
    data,
    documents,
    diagnostics,

    // Non-citable context
    context,

    // What's missing
    gaps,

    _meta: {
      assemblyDurationMs: Date.now() - startTime,
      dataFailures: dataResults?._failures || [],
      documentMeta: documentResults?._meta || {},
      dataMeta: dataResults?._meta || {}
    }
  };

  logger.debug('Evidence assembled', {
    riskTier: riskAssessment.riskTier,
    dataDomains: Object.keys(data).filter(k => data[k] !== null),
    documentChunks: documents.chunks.length,
    gapCount: gaps.length,
    durationMs: evidence._meta.assemblyDurationMs
  });

  return evidence;
}

// ──────────────────────────────────────────────────────────────────────
// Data Evidence (from DataRetrievalService)
// ──────────────────────────────────────────────────────────────────────

function _assembleDataEvidence(dataResults) {
  if (!dataResults) return {};

  return {
    lines: dataResults.lines || null,
    issues: dataResults.issues || null,
    parameters: dataResults.parameters || null,
    statistics: dataResults.statistics || null,
    changeovers: dataResults.changeovers || null,
    pm_tasks: dataResults.pm_tasks || null,
    safety_incidents: dataResults.safety_incidents || null,
    quality_holds: dataResults.quality_holds || null,
    training: dataResults.training || null,
    work_notes: dataResults.work_notes || null,
    unknown_lines: dataResults.unknown_lines || null
  };
}

// ──────────────────────────────────────────────────────────────────────
// Document Evidence (from DocumentRetrievalService)
// ──────────────────────────────────────────────────────────────────────

function _assembleDocumentEvidence(documentResults) {
  if (!documentResults) return { chunks: [], inventory: null, searchQueries: [] };

  const { KNOWLEDGE_CONFIG } = require('../config/aiChatConstants');
  const maxChunkLen = KNOWLEDGE_CONFIG?.CHUNK_DISPLAY_LENGTH || 1200;

  // Process chunks with page references for citation
  const chunks = (documentResults.chunks || []).map(chunk => {
    const content = chunk.tableData || chunk.text || '';
    return {
      id: chunk._id?.toString(),
      documentId: chunk.document?.toString(),
      content: content.length > maxChunkLen ? content.slice(0, maxChunkLen) + '...' : content,
      sourceTitle: chunk.sourceTitle || 'Unknown Document',
      sourceCategory: chunk.sourceCategory || 'general',
      assetName: chunk.assetName || 'General',
      pageNumber: chunk.pageNumber || null,
      chunkIndex: chunk.chunkIndex,
      totalChunks: chunk.totalChunks,
      chunkType: chunk.chunkType || 'text',
      relevanceScore: chunk.score || 0,
      // Pre-built page-ref link for the post-processor
      pageRef: chunk.pageNumber && chunk.document
        ? `[Page ${chunk.pageNumber} — ${chunk.sourceTitle || 'Document'}](page-ref:${chunk.document}:${chunk.pageNumber})`
        : null
    };
  });

  return {
    chunks,
    inventory: documentResults.inventory || null,
    searchQueries: documentResults._meta?.queriesUsed || [],
    confidence: documentResults._meta?.confidence || { level: 'NONE' },
    expandedDocumentIds: documentResults._meta?.expandedDocumentIds || [],
    similarIssues: (documentResults.similarIssues || []).map(issue => ({
      id: issue._id?.toString(),
      description: issue.description?.slice(0, 200),
      line: issue.line?.name || 'Unknown',
      status: issue.status,
      rootCause: issue.resolution?.rootCause || null,
      actionsTaken: issue.resolution?.actionsTaken || [],
      resolution: issue.resolution?.additionalComments?.slice(0, 200) || null
    }))
  };
}

// ──────────────────────────────────────────────────────────────────────
// Diagnostic Evidence
// ──────────────────────────────────────────────────────────────────────

function _assembleDiagnosticEvidence(documentResults) {
  if (!documentResults?.diagnosticTrees?.length) return { trees: [] };

  return {
    trees: documentResults.diagnosticTrees.map(tree => ({
      id: tree._id?.toString(),
      name: tree.name,
      description: tree.description,
      triggerKeywords: tree.triggerKeywords || [],
      nodes: tree.nodes || []
    }))
  };
}

// ──────────────────────────────────────────────────────────────────────
// Context (non-citable, for reasoning and tone)
// ──────────────────────────────────────────────────────────────────────

function _assembleContext(contextObject) {
  if (!contextObject) return {};

  return {
    // Working memory from PlantStateService (ambient awareness, not evidence)
    workingMemory: null, // Injected later during prompt assembly from PlantStateService

    // Episodic memories from past conversations
    episodicMemories: null, // Injected later during prompt assembly from memoryService

    // Proactive insights (patterns, follow-throughs)
    proactiveInsights: null, // Not used by an answer yet (proactiveService)

    // User profile for communication adaptation
    userProfile: {
      name: contextObject.user?.name,
      roleName: contextObject.user?.roleName,
      roleKey: contextObject.user?.roleKey,
      shift: contextObject.user?.shift,
      roles: contextObject.user?.roles
    },

    // Conversation state
    conversation: {
      runningSummary: contextObject.conversation?.runningSummary || '',
      activeTopics: contextObject.conversation?.activeTopics || [],
      focusedLines: contextObject.conversation?.focusedLines || [],
      messageCount: contextObject.conversation?.messageCount || 0
    },

    // Operational awareness
    operational: {
      crisisMode: contextObject.operational?.crisisMode || false,
      activeIssueCount: contextObject.operational?.activeIssueCount || 0
    }
  };
}

// ──────────────────────────────────────────────────────────────────────
// Gap Identification
// ──────────────────────────────────────────────────────────────────────

function _identifyGaps(riskAssessment, data, documents, dataResults) {
  const gaps = [];
  const requiredEvidence = riskAssessment.requiredEvidence || [];
  const resolvedLines = dataResults?._meta?.resolvedLines || [];

  // If the intent mentions specific lines but none resolved, that's a gap
  const mentionedLines = [...new Set(
    (riskAssessment.requiredEvidence || [])
      .filter(r => r.entity)
      .map(r => r.entity)
  )];
  const unresolvedLines = mentionedLines.filter(
    name => !resolvedLines.some(rm => _lineNamesMatch(rm, name))
  );

  if (unresolvedLines.length > 0) {
    for (const line of unresolvedLines) {
      gaps.push({
        domain: 'line_resolution',
        entity: line,
        query: `Could not identify machine "${line}" in the system`,
        required: true,
        severity: 'blocking'
      });
    }
  }

  // Build set of unresolved entity names — skip per-domain gaps for these
  // (if we can't find the line at all, listing every missing data type is redundant)
  const unresolvedSet = new Set(unresolvedLines.map(n => n.toLowerCase()));

  for (const req of requiredEvidence) {
    // Skip domain-level gaps for entities that already have a line_resolution gap
    if (req.entity && unresolvedSet.has(req.entity.toLowerCase())) continue;

    let found = false;

    switch (req.domain) {
      case 'line_state':
        // Must be for the specific line, not a generic "all lines" dump
        found = _hasLineSpecificData(data.lines, req.entity, resolvedLines);
        break;
      case 'active_issues':
        // If entity specified, check that issues are scoped to that line
        found = data.issues !== null && (!req.entity || _isDataScopedToLine(data.issues, req.entity, resolvedLines));
        break;
      case 'safety_incidents':
        found = data.safety_incidents !== null;
        break;
      case 'safety_documentation':
      case 'documents':
        // Only count documents above minimum relevance threshold
        found = documents.chunks.some(c => c.relevanceScore >= 0.55);
        break;
      case 'parameters':
        found = data.parameters !== null;
        break;
      case 'quality_data':
        found = data.quality_holds !== null || data.issues !== null;
        break;
      default:
        found = false;
    }

    if (!found) {
      gaps.push({
        domain: req.domain,
        entity: req.entity || null,
        query: req.query || null,
        required: req.required,
        severity: req.required ? 'blocking' : 'informational'
      });
    }
  }

  // Also note data retrieval failures as gaps
  const failures = dataResults?._failures || [];
  for (const failure of failures) {
    gaps.push({
      domain: failure.domain,
      entity: null,
      query: null,
      required: false,
      severity: 'retrieval_failure',
      error: failure.error
    });
  }

  return gaps;
}

/**
 * Check if line data is for a specific line (not a broad "all lines" result).
 */
function _hasLineSpecificData(lineData, entityName, resolvedLines) {
  if (!lineData) return false;
  // If no specific entity required, any line data counts
  if (!entityName) return true;
  // If the entity was resolved, the line_context handler returned specific data
  if (resolvedLines.some(rm => _lineNamesMatch(rm, entityName))) return true;
  // Direct line object with matching name
  if (_lineNamesMatch(lineData.name || lineData.lineName, entityName)) return true;
  // Nested line context
  if (_lineNamesMatch(lineData.line?.name, entityName)) return true;
  // If it's a generic "all lines" result (count > 5), it's not specific
  if (lineData.count > 5 || lineData.results?.length > 5) return false;
  return false;
}

/**
 * Check if issues data is scoped to a specific line.
 */
function _isDataScopedToLine(issueData, entityName, resolvedLines) {
  // If the line resolved, data retrieval already filtered by it
  if (resolvedLines.some(rm => _lineNamesMatch(rm, entityName))) return true;
  // Otherwise the issues are unscoped
  return false;
}

/**
 * Fuzzy line name comparison.
 * Handles cases like "CNC-12" matching "12", "Line 3" matching "3", etc.
 * Mirrors the numeric extraction logic in merlinToolHandlers.resolveLines.
 */
function _lineNamesMatch(name1, name2) {
  if (!name1 || !name2) return false;
  // Exact match (case-insensitive)
  if (name1.toLowerCase() === name2.toLowerCase()) return true;
  // Numeric extraction: both contain the same number
  const num1 = name1.match(/\d+/)?.[0];
  const num2 = name2.match(/\d+/)?.[0];
  if (num1 && num2 && num1 === num2) return true;
  // One contains the other as substring
  if (name1.toLowerCase().includes(name2.toLowerCase()) || name2.toLowerCase().includes(name1.toLowerCase())) return true;
  return false;
}

module.exports = { assembleEvidence };
