// services/responsePostProcessor.js
// Response post-processor (phase 7 of the pipeline in services/aiService.js)
// Structural anti-hallucination: verifies claims against evidence package.
// Page-ref preservation. Safety disclaimer injection. Proposal validation.

const { t } = require('../i18n');
const { logger } = require('../utils/errorHandler');
const { RISK_TIERS } = require('./riskScorer');

/**
 * Post-process an LLM response against the evidence package.
 *
 * @param {string} response - Raw LLM response text
 * @param {Object} evidencePackage - From evidenceAssembler
 * @param {Object} options
 * @param {Object[]} options.proposals - Proposals generated during response
 * @param {string} [options.language] - the answer's language (English when left out)
 * @returns {{ response: string, verificationLog: Object[], proposals: Object[] }}
 */
function postProcess(response, evidencePackage, options = {}) {
  const startTime = Date.now();
  const riskTier = evidencePackage.riskTier;
  const verificationLog = [];

  // 0. Drop placeholder citations the model copied from the prompt's format example
  let processed = response.replace(/\s*\[[^\]]*\]\(page-ref:DOC_ID:PAGE\)/g, '');

  // 1. Claim verification (CRITICAL and HIGH)
  if ([RISK_TIERS.CRITICAL, RISK_TIERS.HIGH].includes(riskTier)) {
    processed = _verifyClaims(processed, evidencePackage, verificationLog);
  }

  // 2. Page-ref preservation (all tiers)
  processed = _preservePageRefs(processed, evidencePackage, verificationLog);

  // 3. Safety notice, on any tier, when the answer tells someone to do something physical at the line
  processed = _injectSafetyDisclaimer(processed, options.language, riskTier);

  // 4. Proposal validation
  const validatedProposals = _validateProposals(options.proposals || [], evidencePackage, verificationLog);

  // 5. Log verification results
  const durationMs = Date.now() - startTime;
  const passed = verificationLog.filter(v => v.result === 'pass').length;
  const flagged = verificationLog.filter(v => v.result === 'flagged').length;
  const stripped = verificationLog.filter(v => v.result === 'stripped').length;

  logger.debug('PostProcessor complete', {
    riskTier,
    passed,
    flagged,
    stripped,
    proposalCount: validatedProposals.length,
    durationMs
  });

  return {
    response: processed,
    verificationLog,
    proposals: validatedProposals,
    _meta: { durationMs, passed, flagged, stripped }
  };
}

// ──────────────────────────────────────────────────────────────────────
// Claim Verification (semantic comparison)
// ──────────────────────────────────────────────────────────────────────

function _verifyClaims(response, evidencePackage, log) {
  let processed = response;
  const riskTier = evidencePackage.riskTier;

  // Extract all numbers from the response
  const numberClaims = _extractNumberClaims(response);

  // Build a set of known numbers from evidence
  const knownNumbers = _extractKnownNumbers(evidencePackage);

  // Build a set of known line/entity names from evidence
  const knownEntities = _extractKnownEntities(evidencePackage);

  // Verify each number claim
  for (const claim of numberClaims) {
    const verified = _verifyNumber(claim, knownNumbers, evidencePackage);
    if (verified.match) {
      log.push({ type: 'number', claim: claim.text, result: 'pass', source: verified.source });
    } else if (verified.derivable) {
      log.push({ type: 'number', claim: claim.text, result: 'pass', source: 'derived:' + verified.derivation });
    } else {
      // Unverified number
      if (riskTier === RISK_TIERS.CRITICAL) {
        // At CRITICAL: annotate unverified claims
        processed = processed.replace(claim.text, `${claim.text} [unverified]`);
        log.push({ type: 'number', claim: claim.text, result: 'flagged', reason: 'not_in_evidence' });
      } else {
        // At HIGH: log but don't modify
        log.push({ type: 'number', claim: claim.text, result: 'flagged', reason: 'not_in_evidence' });
      }
    }
  }

  // Verify line name references
  const lineMentions = _extractLineMentions(response);
  for (const mention of lineMentions) {
    if (knownEntities.lines.has(mention.toLowerCase())) {
      log.push({ type: 'entity', claim: mention, result: 'pass' });
    } else {
      log.push({ type: 'entity', claim: mention, result: 'flagged', reason: 'line_not_in_evidence' });
    }
  }

  // Verify status claims (e.g., "CNC-12 is running")
  const statusClaims = _extractStatusClaims(response);
  for (const claim of statusClaims) {
    const verified = _verifyStatus(claim, evidencePackage);
    log.push({
      type: 'status',
      claim: `${claim.line} is ${claim.status}`,
      result: verified ? 'pass' : 'flagged',
      reason: verified ? null : 'status_mismatch_or_not_in_evidence'
    });
  }

  return processed;
}

// ── Number Extraction & Verification ──

function _extractNumberClaims(response) {
  const claims = [];

  // Match numbers with units or in data contexts
  // e.g., "375°F", "92 PSI", "3 issues", "45 seconds", "$12.50"
  const patterns = [
    /(\d+(?:\.\d+)?)\s*°[FC]/g,           // Temperature
    /(\d+(?:\.\d+)?)\s*(?:PSI|psi|bar)/g,  // Pressure
    /(\d+(?:\.\d+)?)\s*(?:mm|cm|in|inch|mil)/g, // Length
    /(\d+)\s+(?:issue|machine|part|tooling|changeover|task|incident|alert)s?/gi, // Counts
    /(\d+(?:\.\d+)?)\s*(?:seconds?|minutes?|hours?|days?|s|min|hr)/g, // Time
    /(\d+(?:\.\d+)?)\s*%/g,               // Percentages
    /\$\s*(\d+(?:\.\d+)?)/g               // Currency
  ];

  for (const pattern of patterns) {
    let match;
    while ((match = pattern.exec(response)) !== null) {
      claims.push({
        text: match[0],
        value: parseFloat(match[1]),
        position: match.index
      });
    }
  }

  // Deduplicate by position
  const seen = new Set();
  return claims.filter(c => {
    const key = `${c.position}:${c.text}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function _extractKnownNumbers(evidencePackage) {
  const numbers = new Set();
  const sources = new Map(); // number → source description

  // Extract from data evidence
  _walkObject(evidencePackage.data, (key, value, path) => {
    if (typeof value === 'number' && !isNaN(value)) {
      numbers.add(value);
      sources.set(value, path);
    }
    // Also extract numbers from string values (e.g., "375°F" in a field)
    if (typeof value === 'string') {
      const numMatch = value.match(/(\d+(?:\.\d+)?)/);
      if (numMatch) {
        const n = parseFloat(numMatch[1]);
        numbers.add(n);
        sources.set(n, `${path}(extracted)`);
      }
    }
  });

  // Extract from document chunks
  if (evidencePackage.documents?.chunks) {
    for (const chunk of evidencePackage.documents.chunks) {
      const nums = (chunk.content || '').match(/\d+(?:\.\d+)?/g);
      if (nums) {
        nums.forEach(n => {
          const val = parseFloat(n);
          numbers.add(val);
          sources.set(val, `document:${chunk.sourceTitle}`);
        });
      }
    }
  }

  return { numbers, sources };
}

function _verifyNumber(claim, knownNumbers, evidencePackage) {
  // Direct match
  if (knownNumbers.numbers.has(claim.value)) {
    return { match: true, source: knownNumbers.sources.get(claim.value) || 'evidence' };
  }

  // Integer match (e.g., 385.0 matches 385)
  if (knownNumbers.numbers.has(Math.round(claim.value))) {
    return { match: true, source: knownNumbers.sources.get(Math.round(claim.value)) || 'evidence' };
  }

  // Derivable: count of items in an array (e.g., "3 issues" from an array of 3)
  const derivation = _checkDerivable(claim, evidencePackage);
  if (derivation) {
    return { derivable: true, derivation };
  }

  return { match: false, derivable: false };
}

function _checkDerivable(claim, evidencePackage) {
  const value = claim.value;
  const text = claim.text.toLowerCase();

  // Check if this count matches an array length in data
  if (evidencePackage.data) {
    for (const [domain, domainData] of Object.entries(evidencePackage.data)) {
      if (!domainData) continue;

      // Check .count fields
      if (domainData.count === value) return `${domain}.count`;

      // Check array lengths
      if (domainData.results?.length === value) return `${domain}.results.length`;
      if (domainData.issues?.length === value) return `${domain}.issues.length`;
      if (domainData.lines?.length === value) return `${domain}.lines.length`;
      if (Array.isArray(domainData) && domainData.length === value) return `${domain}.length`;

      // Check nested count fields
      if (typeof domainData === 'object') {
        for (const [key, val] of Object.entries(domainData)) {
          if (typeof val === 'object' && val?.count === value) return `${domain}.${key}.count`;
          if (Array.isArray(val) && val.length === value) return `${domain}.${key}.length`;
        }
      }
    }
  }

  // Check document chunk count
  if (text.includes('document') || text.includes('chunk') || text.includes('result')) {
    if (evidencePackage.documents?.chunks?.length === value) return 'documents.chunks.length';
  }

  // Check similar issues count
  if (text.includes('similar') || text.includes('past')) {
    if (evidencePackage.documents?.similarIssues?.length === value) return 'documents.similarIssues.length';
  }

  return null;
}

// ── Entity & Status Extraction ──

function _extractKnownEntities(evidencePackage) {
  const lines = new Set();

  // From data evidence
  if (evidencePackage.data?.lines) {
    const md = evidencePackage.data.lines;
    if (md.lineName) lines.add(md.lineName.toLowerCase());
    if (md.lines) {
      md.lines.forEach(m => {
        if (m.name) lines.add(m.name.toLowerCase());
        if (m.lineName) lines.add(m.lineName.toLowerCase());
      });
    }
  }

  // From data meta
  if (evidencePackage._meta?.dataMeta?.resolvedLines) {
    evidencePackage._meta.dataMeta.resolvedLines.forEach(m => lines.add(m.toLowerCase()));
  }

  // From context focused lines
  if (evidencePackage.context?.conversation?.focusedLines) {
    evidencePackage.context.conversation.focusedLines.forEach(m => lines.add(m.toLowerCase()));
  }

  return { lines };
}

// Uppercase prefix is case-sensitive on purpose, so ordinary words followed by numbers don't match.
const LINE_ID_PATTERN = /\b([A-Z]{1,5}-\d{1,4}[A-Z]?)\b/g;

function _extractLineMentions(response) {
  const mentions = new Set();
  // Common line ID shapes: hyphenated codes (CNC-12, PRESS-4A) and "Line 12"
  const patterns = [
    LINE_ID_PATTERN,
    /\b(Machine\s+\d+)\b/gi
  ];
  for (const pattern of patterns) {
    let match;
    while ((match = pattern.exec(response)) !== null) {
      mentions.add(match[1]);
    }
  }
  return Array.from(mentions);
}

function _extractStatusClaims(response) {
  const claims = [];
  // Pattern: "CNC-12 is running/idle/down/faulted"
  const pattern = new RegExp(`${LINE_ID_PATTERN.source}[^.]*?\\bis\\s+(running|idle|down|faulted|offline|in\\s*progress|stopped)\\b`, 'g');
  let match;
  while ((match = pattern.exec(response)) !== null) {
    claims.push({ line: match[1], status: match[2].toLowerCase().replace(/\s+/g, '_') });
  }
  return claims;
}

function _verifyStatus(claim, evidencePackage) {
  const lineData = evidencePackage.data?.lines;
  if (!lineData) return false;

  // Check various line data formats
  const checkLine = (m) => {
    const name = (m.name || m.lineName || '').toLowerCase();
    const claimName = claim.line.toLowerCase().replace(/\s+/g, '');
    const normalizedName = name.replace(/\s+/g, '').replace(/-/g, '');
    const normalizedClaim = claimName.replace(/-/g, '');

    if (normalizedName === normalizedClaim || name.includes(claimName) || claimName.includes(normalizedName)) {
      const status = (m.status || '').toLowerCase().replace(/\s+/g, '_');
      return status === claim.status;
    }
    return null; // Line not found (as opposed to false = found but wrong status)
  };

  if (lineData.name || lineData.lineName) {
    const result = checkLine(lineData);
    if (result !== null) return result;
  }
  if (lineData.lines) {
    for (const m of lineData.lines) {
      const result = checkLine(m);
      if (result !== null) return result;
    }
  }

  return false;
}

// ──────────────────────────────────────────────────────────────────────
// Page-Ref Preservation
// ──────────────────────────────────────────────────────────────────────

function _preservePageRefs(response, evidencePackage, log) {
  const expectedRefs = new Set();

  // Collect all page-refs from evidence
  if (evidencePackage.documents?.chunks) {
    for (const chunk of evidencePackage.documents.chunks) {
      if (chunk.pageRef) {
        expectedRefs.add(chunk.pageRef);
      }
    }
  }

  if (expectedRefs.size === 0) return response;

  // Check if the response already contains page-ref links
  const existingRefs = response.match(/\[.*?\]\(page-ref:[a-f0-9]+:\d+\)/g) || [];

  if (existingRefs.length > 0) {
    log.push({ type: 'page_ref', result: 'pass', count: existingRefs.length });
    return response;
  }

  // Response references documents but dropped page-refs — re-append
  const mentionsDocuments = evidencePackage.documents.chunks.some(chunk =>
    response.toLowerCase().includes(chunk.sourceTitle?.toLowerCase()?.slice(0, 20) || '')
  );

  if (mentionsDocuments && expectedRefs.size > 0) {
    // Deduplicate by document + page
    const seen = new Set();
    const uniqueRefs = [];
    for (const ref of expectedRefs) {
      const key = ref.match(/page-ref:([a-f0-9]+:\d+)/)?.[1];
      if (key && !seen.has(key)) {
        seen.add(key);
        uniqueRefs.push(ref);
      }
    }

    response += '\n\n---\n**Sources:**\n';
    uniqueRefs.forEach(ref => {
      response += `- ${ref}\n`;
    });

    log.push({ type: 'page_ref', result: 'reattached', count: uniqueRefs.length });
  } else {
    log.push({ type: 'page_ref', result: 'not_applicable' });
  }

  return response;
}

// ──────────────────────────────────────────────────────────────────────
// Safety Disclaimer
// ──────────────────────────────────────────────────────────────────────

// Hands-on work at a line. Words like "check", "review" or "change" are left out on
// purpose: they appear in answers about data ("check the dashboard", "a changeover").
const PHYSICAL_ACTION = '(?:restart|re-?start|reset|clear|adjust|replace|remove|install|reinstall|tighten|loosen|realign|align|lubricate|grease|clean|unjam|swap|re-?thread|re-?seat|disconnect|reconnect|isolate|lock\\s*out|tag\\s*out|power\\s*(?:down|off|cycle)|shut\\s*(?:down|off)|turn\\s*(?:off|on)|switch\\s*(?:off|on)|open|close|drain|bleed|inspect|recalibrate|calibrate)';

// An instruction: the verb, followed by what it acts on ("the", "a", "it"...), starts a
// line, list item or sentence ("1. Reset the drive", "- **Replace** the belt"), or the
// verb follows "try", "you should", "you need to", "please" and the like.
const OBJECT = '(?:\\*\\*)?\\s+(?:the|a|an|any|all|its|each|both|it|them|this|that|your)\\b';
const INSTRUCTION_PATTERNS = [
  new RegExp(`^\\s*(?:[-*•]|\\d+[.)]|step\\s*\\d+:?)?\\s*(?:\\*\\*)?(?:first,?\\s+|then,?\\s+|next,?\\s+)?${PHYSICAL_ACTION}${OBJECT}`, 'im'),
  new RegExp(`[.!?]\\s+(?:first,?\\s+|then,?\\s+|next,?\\s+)?${PHYSICAL_ACTION}${OBJECT}`, 'i'),
  new RegExp(`\\b(?:try|you\\s+(?:should|could|can|need\\s+to|must|may\\s+need\\s+to)|need\\s+to|please|be\\s+sure\\s+to|make\\s+sure\\s+to)\\s+(?:to\\s+)?${PHYSICAL_ACTION}[a-z]*\\b`, 'i')
];

/** True when the answer tells someone to do something physical at the line. */
function _givesPhysicalInstruction(response) {
  return INSTRUCTION_PATTERNS.some(pattern => pattern.test(response));
}

/**
 * In English the notice follows the instruction words above. In other languages those
 * words can't be matched, so the notice (in that language, server/locales) goes on every
 * critical or high-risk answer instead.
 */
function _injectSafetyDisclaimer(response, language = 'en', riskTier = null) {
  const english = !language || language === 'en' || language.startsWith('en-');
  const label = english ? 'Safety Notice' : t(language, 'merlin:safetyLabel');
  if (response.includes(label) || response.includes('Safety Notice')) return response;
  const needed = english
    ? _givesPhysicalInstruction(response)
    : _givesPhysicalInstruction(response) || [RISK_TIERS.CRITICAL, RISK_TIERS.HIGH].includes(riskTier);
  if (!needed) return response;
  return `${response}\n\n> **${label}:** ${t(english ? 'en' : language, 'merlin:safetyText')}`;
}

// ──────────────────────────────────────────────────────────────────────
// Proposal Validation
// ──────────────────────────────────────────────────────────────────────

function _validateProposals(proposals, evidencePackage, log) {
  if (proposals.length === 0) return [];

  // Cap at 2 proposals per response
  const capped = proposals.slice(0, 2);

  const validated = capped.filter(proposal => {
    // Basic validation: required fields present
    if (!proposal.proposalType) {
      log.push({ type: 'proposal', result: 'stripped', reason: 'missing_proposalType' });
      return false;
    }

    // Validate by type
    switch (proposal.proposalType) {
      case 'pm_task':
        if (!proposal.title || !proposal.rationale) {
          log.push({ type: 'proposal', proposal: proposal.proposalType, result: 'stripped', reason: 'missing_fields' });
          return false;
        }
        break;
      case 'issue_update':
        if (!proposal.issueId) {
          log.push({ type: 'proposal', proposal: proposal.proposalType, result: 'stripped', reason: 'missing_issueId' });
          return false;
        }
        break;
      case 'safety_action':
        if (!proposal.actionDescription) {
          log.push({ type: 'proposal', proposal: proposal.proposalType, result: 'stripped', reason: 'missing_actionDescription' });
          return false;
        }
        break;
      default:
        break;
    }

    log.push({ type: 'proposal', proposal: proposal.proposalType, result: 'pass' });
    return true;
  });

  return validated;
}

// ──────────────────────────────────────────────────────────────────────
// Utility: Walk object tree for number extraction
// ──────────────────────────────────────────────────────────────────────

function _walkObject(obj, callback, path = '') {
  if (!obj || typeof obj !== 'object') return;

  if (Array.isArray(obj)) {
    obj.forEach((item, i) => {
      if (typeof item === 'object') {
        _walkObject(item, callback, `${path}[${i}]`);
      } else {
        callback(`${path}[${i}]`, item, `${path}[${i}]`);
      }
    });
  } else {
    for (const [key, value] of Object.entries(obj)) {
      const currentPath = path ? `${path}.${key}` : key;
      if (typeof value === 'object' && value !== null) {
        _walkObject(value, callback, currentPath);
      } else {
        callback(key, value, currentPath);
      }
    }
  }
}

module.exports = { postProcess, _givesPhysicalInstruction };
