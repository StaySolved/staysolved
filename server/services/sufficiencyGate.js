// services/sufficiencyGate.js
// Sufficiency gate (phase 5 of the pipeline in services/aiService.js)
// Checks whether evidence meets requirements for the assessed risk tier.
// Blocks insufficient answers at CRITICAL/HIGH. Allows follow-ups at STANDARD.

const { logger } = require('../utils/errorHandler');
const { RISK_TIERS } = require('./riskScorer');

// Verdicts
const VERDICTS = Object.freeze({
  PROCEED: 'proceed',               // Evidence sufficient → go to LLM generation
  SAFE_RESPONSE: 'safe_response',   // Evidence insufficient for tier → code-generated safe response
  FOLLOW_UP_ALLOWED: 'follow_up_allowed' // Evidence insufficient but tier allows LLM follow-up queries
});

/**
 * Check whether the evidence package meets the requirements for the risk tier.
 *
 * @param {Object} evidencePackage - From evidenceAssembler
 * @returns {{ verdict: string, missingEvidence: Object[], confidenceFlags: string[], safeResponse: string|null }}
 */
function checkSufficiency(evidencePackage) {
  const { riskTier, gaps, data, documents } = evidencePackage;
  const blockingGaps = gaps.filter(g => g.required && g.severity === 'blocking');
  const informationalGaps = gaps.filter(g => !g.required || g.severity !== 'blocking');
  const confidenceFlags = [];

  // Build confidence flags from data freshness and gaps
  _buildConfidenceFlags(evidencePackage, confidenceFlags);

  let verdict;
  let safeResponse = null;

  switch (riskTier) {
    case RISK_TIERS.CRITICAL:
      if (blockingGaps.length > 0) {
        verdict = VERDICTS.SAFE_RESPONSE;
        safeResponse = _buildSafeResponse(evidencePackage, blockingGaps);
      } else {
        verdict = VERDICTS.PROCEED;
      }
      break;

    case RISK_TIERS.HIGH: {
      // Block if more than 50% of required evidence is missing
      const totalRequired = gaps.filter(g => g.required).length;
      const missingRequired = blockingGaps.length;
      if (totalRequired > 0 && missingRequired / totalRequired > 0.5) {
        verdict = VERDICTS.SAFE_RESPONSE;
        safeResponse = _buildSafeResponse(evidencePackage, blockingGaps);
      } else {
        verdict = VERDICTS.PROCEED;
        if (blockingGaps.length > 0) {
          confidenceFlags.push(`Missing ${blockingGaps.length} required evidence item(s) — response may be incomplete`);
        }
      }
      break;
    }

    case RISK_TIERS.STANDARD: {
      // Allow follow-ups if evidence is empty but data plan expected results
      const hasAnyData = _hasAnyEvidence(data, documents);
      if (!hasAnyData && gaps.length > 0) {
        verdict = VERDICTS.FOLLOW_UP_ALLOWED;
      } else {
        verdict = VERDICTS.PROCEED;
      }
      break;
    }

    case RISK_TIERS.ANALYTICAL:
      // Always proceed — tool loop will supplement
      verdict = VERDICTS.PROCEED;
      break;

    case RISK_TIERS.LOW:
    default:
      // Always proceed
      verdict = VERDICTS.PROCEED;
      break;
  }

  const result = {
    verdict,
    missingEvidence: gaps,
    confidenceFlags,
    safeResponse
  };

  logger.debug('Sufficiency gate', {
    riskTier,
    verdict,
    blockingGapCount: blockingGaps.length,
    informationalGapCount: informationalGaps.length,
    confidenceFlagCount: confidenceFlags.length,
    hasSafeResponse: !!safeResponse
  });

  return result;
}

// ──────────────────────────────────────────────────────────────────────
// Confidence Flags
// ──────────────────────────────────────────────────────────────────────

function _buildConfidenceFlags(evidencePackage, flags) {
  const { documents, gaps } = evidencePackage;

  // Check for retrieval failures
  const failures = gaps.filter(g => g.severity === 'retrieval_failure');
  if (failures.length > 0) {
    flags.push(`${failures.length} data source(s) failed to respond — some information may be unavailable`);
  }

  // Check if document search found nothing
  if (documents.chunks.length === 0 && documents.searchQueries?.length > 0) {
    flags.push('No matching documents found in knowledge base');
  }

  // Check document retrieval confidence from cascade scoring
  if (documents.confidence?.level === 'LOW') {
    flags.push('Document retrieval confidence is LOW — consider asking user for clarification');
  }

  // Check for low-confidence document matches
  const lowConfidenceChunks = documents.chunks.filter(c => c.relevanceScore < 0.6);
  if (lowConfidenceChunks.length > 0 && documents.chunks.length > 0) {
    const pct = Math.round((lowConfidenceChunks.length / documents.chunks.length) * 100);
    if (pct > 50) {
      flags.push(`${pct}% of document matches have low relevance — results may not be precisely what was asked for`);
    }
  }

  // Check for contradicting data (basic heuristic: multiple lines with same name)
  // More sophisticated contradiction detection can be added later

  // Check for informational gaps
  const infoGaps = gaps.filter(g => !g.required && g.severity === 'informational');
  if (infoGaps.length > 0) {
    flags.push(`Optional data not found: ${infoGaps.map(g => g.domain).join(', ')}`);
  }
}

// ──────────────────────────────────────────────────────────────────────
// Safe Response Builder (for CRITICAL/HIGH when evidence is insufficient)
// ──────────────────────────────────────────────────────────────────────

function _buildSafeResponse(evidencePackage, blockingGaps) {
  const { data, documents, riskTier } = evidencePackage;
  const sections = [];

  // Header
  if (riskTier === RISK_TIERS.CRITICAL) {
    sections.push('**I was unable to fully verify the information needed to safely answer this question.**\n');
  } else {
    sections.push('**I found partial information but could not retrieve all required data.**\n');
  }

  // What was found — surface actual data so the operator can act on it
  const found = [];

  if (data.lines) {
    const detail = _detailLineState(data.lines);
    if (detail) found.push(detail);
  }
  if (data.issues) found.push(_detailIssues(data.issues));
  if (data.safety_incidents) found.push(_detailSafetyIncidents(data.safety_incidents));
  if (data.parameters) found.push(_detailParameters(data.parameters));

  // Only show documents above 55% relevance — below that it's noise
  const relevantChunks = documents.chunks.filter(c => c.relevanceScore >= 0.55);
  if (relevantChunks.length > 0) {
    const topDoc = relevantChunks[0];
    found.push(`**Documentation:** Found "${topDoc.sourceTitle}" (${Math.round(topDoc.relevanceScore * 100)}% match)`);
  }

  if (found.length > 0) {
    sections.push('**What I found:**\n');
    found.forEach(f => sections.push(f));
    sections.push('');
  }

  // What could not be verified
  sections.push('**Could not verify:**');
  blockingGaps.forEach(gap => {
    let desc = gap.domain;
    if (gap.entity) desc += ` for ${gap.entity}`;
    if (gap.reason) desc += ` — ${gap.reason}`;
    else if (gap.query) desc += ` (${gap.query})`;
    sections.push(`- ${desc}`);
  });
  sections.push('');

  // Conservative recommendation
  if (riskTier === RISK_TIERS.CRITICAL) {
    sections.push('**Recommendation:** Do not proceed until the missing information is verified. Consult your supervisor or check at the machine directly.');
    sections.push('');
    sections.push('> **Safety Notice:** When information cannot be fully verified, always err on the side of caution. Verify all conditions at the machine before taking action.');
  } else {
    sections.push('**Recommendation:** The information above may be incomplete. Verify critical details before acting on this response.');
  }

  return sections.join('\n');
}

// ──────────────────────────────────────────────────────────────────────
// Evidence Check Helpers
// ──────────────────────────────────────────────────────────────────────

function _hasAnyEvidence(data, documents) {
  if (!data && !documents) return false;

  // Check if any data domain has content
  if (data) {
    const domains = ['lines', 'issues', 'parameters', 'statistics', 'changeovers', 'pm_tasks', 'safety_incidents', 'quality_holds', 'training', 'work_notes'];
    for (const domain of domains) {
      if (data[domain] !== null && data[domain] !== undefined) return true;
    }
  }

  // Check if any document chunks were found
  if (documents?.chunks?.length > 0) return true;

  return false;
}

function _detailLineState(lineData) {
  if (!lineData) return null;

  // handleGetLineContext returns { line: { name, status, type, location }, activeIssues?, parameters? }
  const m = lineData.line;
  if (m) {
    const name = m.name || 'Unknown';
    const status = m.status || 'unknown';
    const parts = [`**Line — ${name}:** ${status}`];
    if (m.currentToolings?.length > 0) parts.push(`  - Current tooling: ${m.currentToolings.length}`);
    // Show active issues count if included in line context
    if (lineData.activeIssues?.count > 0) {
      parts.push(`  - Active issues: ${lineData.activeIssues.count}`);
    }
    return parts.join('\n');
  }

  // handleQueryData for 'lines' collection returns { count, results: [...] }
  const lines = lineData.results || (Array.isArray(lineData) ? lineData : lineData.list);
  if (lines?.length > 0) {
    const first = lines[0];
    const name = first.name || first.lineName || 'Unknown';
    // A line has no "status" of its own: what it is doing is its run, its issues, its changeover
    const parts = [first.status ? `**Line — ${name}:** ${first.status}` : `**Line — ${name}**`];
    return parts.join('\n');
  }

  if (lineData.count !== undefined && lineData.count > 0) return `**Lines:** ${lineData.count} line(s) found`;
  return null;
}

function _detailIssues(issueData) {
  if (!issueData) return '**Issues:** unavailable';

  const issues = issueData.results || (Array.isArray(issueData) ? issueData : null);
  const count = issueData.count ?? issues?.length ?? 0;

  if (count === 0) return '**Issues:** No open issues found';

  if (issues?.length > 0) {
    const lines = [`**Issues:** ${count} open issue(s)`];
    issues.slice(0, 3).forEach(issue => {
      const sev = issue.severity ? ` [${issue.severity}]` : '';
      const desc = issue.description?.slice(0, 80) || issue.title?.slice(0, 80) || 'No description';
      lines.push(`  - ${desc}${sev}`);
    });
    if (count > 3) lines.push(`  - ...and ${count - 3} more`);
    return lines.join('\n');
  }

  return `**Issues:** ${count} issue(s) found`;
}

function _detailSafetyIncidents(incidentData) {
  if (!incidentData) return '**Safety incidents:** unavailable';

  const incidents = incidentData.results || (Array.isArray(incidentData) ? incidentData : null);
  const count = incidentData.count ?? incidents?.length ?? 0;

  if (count === 0) return '**Safety incidents:** No recent incidents on record';

  if (incidents?.length > 0) {
    const lines = [`**Safety incidents:** ${count} on record`];
    incidents.slice(0, 2).forEach(inc => {
      const date = inc.date || inc.createdAt;
      const dateStr = date ? ` (${new Date(date).toLocaleDateString()})` : '';
      const desc = inc.description?.slice(0, 80) || inc.type || 'No description';
      lines.push(`  - ${desc}${dateStr}`);
    });
    return lines.join('\n');
  }

  return `**Safety incidents:** ${count} on record`;
}

function _detailParameters(paramData) {
  if (!paramData) return '**Parameters:** unavailable';

  const params = paramData.results || (Array.isArray(paramData) ? paramData : null);
  const count = paramData.count ?? params?.length ?? 0;

  if (count === 0) return '**Parameters:** No matching parameters found';

  if (params?.length > 0) {
    const lines = [`**Parameters:** ${count} parameter(s) retrieved`];
    params.slice(0, 3).forEach(p => {
      const name = p.name || p.parameterName || p.key;
      const value = p.currentValue ?? p.value ?? '';
      const unit = p.unit || '';
      if (name) lines.push(`  - ${name}: ${value}${unit ? ' ' + unit : ''}`);
    });
    return lines.join('\n');
  }

  return `**Parameters:** ${count} parameter(s) retrieved`;
}

module.exports = { checkSufficiency, VERDICTS };
