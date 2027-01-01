// services/dataRetrievalService.js
// Data retrieval (phase 3 of the pipeline in services/aiService.js, beside document retrieval)
// Code-controlled orchestration of data queries.
// Calls existing merlinToolHandler functions directly — no LLM tool loop.

const { logger } = require('../utils/errorHandler');
const { holdsPermission } = require('../config/permissions');
const { RISK_TIERS } = require('./riskScorer');

class DataRetrievalService {

  /**
   * Execute data retrieval based on intent data plan and risk tier.
   * All queries run in parallel where independent.
   *
   * @param {Object} intentResult - From IntentEngine
   * @param {Object} contextObject - From ContextEngine
   * @param {string} riskTier - From riskScorer
   * @returns {Promise<Object>} Retrieved data organized by domain
   */
  async retrieve(intentResult, contextObject, riskTier) {
    const startTime = Date.now();
    const dataPlan = intentResult?.dataPlan || {};
    const entities = dataPlan.entities || {};
    const permissions = contextObject?.user?.permissions || [];

    // Resolve line names to DB objects (fuzzy matching)
    const resolvedLines = await this._resolveLines(entities.lines || [], contextObject);
    // Lines the question names that this plant doesn't have ("Line 4"), so Merlin says so
    const unknownLines = await this._unknownLines([
      ...(entities.lines || []),
      ...(await this._lineMentions(intentResult?._originalMessage))
    ]);

    // Build the query plan based on intent + risk
    const queryPlan = this._buildQueryPlan(dataPlan, entities, resolvedLines, riskTier, permissions, intentResult);

    logger.debug('DataRetrieval executing', {
      riskTier,
      queryCount: queryPlan.length,
      queries: queryPlan.map(q => q.type)
    });

    // Execute all independent queries in parallel
    const results = await Promise.allSettled(
      queryPlan.map(q => this._executeQuery(q))
    );

    // Organize results by domain, note failures
    const organized = this._organizeResults(results, queryPlan);
    if (unknownLines) organized.unknown_lines = unknownLines;
    organized._meta = {
      durationMs: Date.now() - startTime,
      resolvedLines: resolvedLines.map(m => m.name),
      queryCount: queryPlan.length,
      successCount: results.filter(r => r.status === 'fulfilled').length,
      failureCount: results.filter(r => r.status === 'rejected').length
    };

    return organized;
  }

  // ──────────────────────────────────────────────────────────────────────
  // Line Resolution
  // ──────────────────────────────────────────────────────────────────────

  /**
   * Keep only names that look like real line names: short and with a number
   * ("Line 2", "CNC-12"). The intent step sometimes returns descriptions instead.
   */
  realLineNames(names) {
    return (names || []).filter(n => n && n.length < 40 && /\d/.test(n));
  }

  /**
   * "<line word> <number>" in the question itself ("Line 4", "Line 12"), using the
   * plant's word for a line. The intent step doesn't always list them.
   */
  async _lineMentions(message) {
    if (!message) return [];
    const { getTerminology } = require('./plantSettingsService');
    const terms = await getTerminology();
    const words = [...new Set(['machine', terms?.line?.singular].filter(Boolean).map(w => w.toLowerCase()))];
    const escaped = words.map(w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    const pattern = new RegExp(`\\b(${escaped.join('|')})[\\s-]*(\\d+)\\b`, 'gi');
    return [...message.matchAll(pattern)].map(m => `${m[1]} ${m[2]}`);
  }

  /** The named lines this plant doesn't have, with the plant's lines listed. */
  async _unknownLines(lineNames) {
    const { resolveLines, noLineMessage } = require('./merlinToolHandlers');
    const names = [...new Set(this.realLineNames(lineNames).map(n => n.toLowerCase()))]
      .map(lower => lineNames.find(n => n.toLowerCase() === lower));
    const found = await Promise.all(names.map(n => resolveLines(n)));
    const unknown = names.filter((_, i) => found[i].length === 0);
    if (unknown.length === 0) return null;
    return {
      notInThisPlant: unknown,
      message: `${await noLineMessage(unknown.join(', '))} Start your answer by saying this plant has no ${unknown.join(' or ')}; never report zero issues or other numbers for it.`
    };
  }

  async _resolveLines(lineNames, contextObject) {
    const conversationLines = contextObject?.conversation?.focusedLines || [];

    if (lineNames.length === 0) {
      // Fall back to conversation's focused lines for follow-ups
      if (conversationLines.length > 0) {
        lineNames = conversationLines;
      }
    }

    if (lineNames.length === 0) return [];

    try {
      const { resolveLines } = require('./merlinToolHandlers');
      const lineArrays = await Promise.all(lineNames.map(n => resolveLines(n)));
      let resolved = lineArrays.flat();

      // Defense-in-depth: if intent-provided names resolved to nothing
      // (e.g. LLM hallucinated a description instead of a real name),
      // fall back to conversation's focused lines.
      if (resolved.length === 0 && conversationLines.length > 0 && lineNames !== conversationLines) {
        logger.warn('DataRetrieval: intent machine names resolved to nothing, falling back to focusedLines', {
          intentLines: lineNames,
          focusedLines: conversationLines
        });
        const fallbackArrays = await Promise.all(conversationLines.map(n => resolveLines(n)));
        resolved = fallbackArrays.flat();
      }

      return resolved;
    } catch (error) {
      logger.error('DataRetrieval line resolution failed', { lineNames, error: error.message });
      return [];
    }
  }

  // ──────────────────────────────────────────────────────────────────────
  // Query Plan Builder
  // ──────────────────────────────────────────────────────────────────────

  _buildQueryPlan(dataPlan, entities, resolvedLines, riskTier, permissions, intentResult) {
    const plan = [];
    const lineIds = resolvedLines.map(m => m._id);
    const hasViewLines = holdsPermission(permissions, 'VIEW_LINES');

    // ── Line context (holistic view of a specific line) ──
    if (resolvedLines.length > 0 && hasViewLines) {
      plan.push({
        type: 'line_context',
        handler: 'handleGetLineContext',
        args: { lineName: resolvedLines[0].name },
        domain: 'lines'
      });
    }

    // ── Issues ──
    // CRITICAL/HIGH: always fetch issues for referenced lines (risk scorer requires it)
    const needsIssues = dataPlan.collections?.includes('issues') ||
      [RISK_TIERS.CRITICAL, RISK_TIERS.HIGH].includes(riskTier);
    if (needsIssues && hasViewLines) {
      const issueFilter = {};
      if (lineIds.length > 0) {
        issueFilter.line = resolvedLines[0].name;
      }
      // Default to active issues unless historical
      if (!dataPlan.needsHistorical) {
        issueFilter.status = 'open';
      }
      if (dataPlan.timeRange) {
        issueFilter.timeRange = dataPlan.timeRange;
      }

      plan.push({
        type: 'issues',
        handler: 'handleQueryData',
        args: {
          collection: 'issues',
          filters: issueFilter,
          limit: 15
        },
        domain: 'issues'
      });
    }

    // ── Parameters ──
    if (dataPlan.collections?.includes('parameters') && resolvedLines.length > 0) {
      plan.push({
        type: 'parameters',
        handler: 'handleGetLineParameters',
        args: { lineName: resolvedLines[0].name },
        domain: 'parameters'
      });
    }

    // ── Statistics ──
    if (dataPlan.needsStatistics) {
      const statsDomain = this._inferStatsDomain(dataPlan);
      plan.push({
        type: 'statistics',
        handler: 'handleGetStatistics',
        args: {
          domain: statsDomain,
          lineName: resolvedLines[0]?.name,
          days: this._parseTimeRangeDays(dataPlan.timeRange)
        },
        domain: 'statistics'
      });
    }

    // ── Changeovers ──
    if (dataPlan.collections?.includes('changeovers') && resolvedLines.length > 0) {
      plan.push({
        type: 'changeovers',
        handler: 'handleQueryData',
        args: {
          collection: 'changeovers',
          filters: { line: resolvedLines[0].name },
          sort: 'scheduledStart:-1',
          limit: 5
        },
        domain: 'changeovers'
      });
    }

    // ── PM Tasks ──
    if (dataPlan.collections?.includes('pm_tasks')) {
      const pmFilter = {};
      if (resolvedLines.length > 0) {
        pmFilter.line = resolvedLines[0].name;
      }
      plan.push({
        type: 'pm_tasks',
        handler: 'handleQueryData',
        args: {
          collection: 'pm_tasks',
          filters: pmFilter,
          limit: 10
        },
        domain: 'pm_tasks'
      });
    }

    // ── Safety incidents (always included for CRITICAL) ──
    if (riskTier === RISK_TIERS.CRITICAL && resolvedLines.length > 0) {
      plan.push({
        type: 'safety_incidents',
        handler: 'handleQueryData',
        args: {
          collection: 'safety_incidents',
          filters: { line: resolvedLines[0].name },
          limit: 5
        },
        domain: 'safety_incidents'
      });
    }

    // ── Quality holds (included for CRITICAL and HIGH quality queries) ──
    if ([RISK_TIERS.CRITICAL, RISK_TIERS.HIGH].includes(riskTier) &&
        dataPlan.collections?.includes('issues')) {
      plan.push({
        type: 'quality_holds',
        handler: 'handleQueryData',
        args: {
          collection: 'issues',
          filters: {
            isQualityRelated: true,
            ...(resolvedLines.length > 0 ? { line: resolvedLines[0].name } : {})
          },
          limit: 5
        },
        domain: 'quality_holds'
      });
    }

    // ── Training (if training inquiry) ──
    if (dataPlan.collections?.includes('training_assignments') || dataPlan.collections?.includes('training')) {
      plan.push({
        type: 'training',
        handler: 'handleQueryData',
        args: {
          collection: 'training_assignments',
          filters: {},
          limit: 10
        },
        domain: 'training'
      });
    }

    // ── Work Notes (keyword search across line's issues) ──
    const keywords = intentResult?.keywords || [];
    if (resolvedLines.length > 0 && keywords.length > 0) {
      plan.push({
        type: 'work_notes',
        handler: 'handleSearchWorkNotes',
        args: {
          lineName: resolvedLines[0].name,
          keywords,
          limit: 15
        },
        domain: 'work_notes'
      });
    }

    // ── All lines status (broad status check, no specific line) ──
    if (dataPlan.needsLiveStatus && resolvedLines.length === 0 && hasViewLines) {
      plan.push({
        type: 'all_lines',
        handler: 'handleQueryData',
        args: {
          collection: 'lines',
          filters: {},
          limit: 30
        },
        domain: 'lines'
      });
    }

    return plan;
  }

  // ──────────────────────────────────────────────────────────────────────
  // Query Execution
  // ──────────────────────────────────────────────────────────────────────

  async _executeQuery(queryItem) {
    const handlers = require('./merlinToolHandlers');
    const handler = handlers[queryItem.handler];

    if (!handler) {
      throw new Error(`Unknown handler: ${queryItem.handler}`);
    }

    const result = await handler(queryItem.args);
    return { ...queryItem, result };
  }

  // ──────────────────────────────────────────────────────────────────────
  // Result Organization
  // ──────────────────────────────────────────────────────────────────────

  _organizeResults(settledResults, queryPlan) {
    const organized = {
      lines: null,
      issues: null,
      parameters: null,
      statistics: null,
      changeovers: null,
      pm_tasks: null,
      safety_incidents: null,
      quality_holds: null,
      training: null,
      work_notes: null,
      _failures: []
    };

    settledResults.forEach((result, index) => {
      const query = queryPlan[index];
      if (result.status === 'fulfilled') {
        const data = result.value.result;
        // Merge into the appropriate domain
        if (organized[query.domain] && typeof organized[query.domain] === 'object' && !Array.isArray(organized[query.domain])) {
          // Merge if domain already has data (e.g., quality_holds into issues domain)
          organized[query.domain] = { ...organized[query.domain], ...data };
        } else {
          organized[query.domain] = data;
        }
      } else {
        organized._failures.push({
          type: query.type,
          domain: query.domain,
          error: result.reason?.message || 'Unknown error'
        });
        logger.error('DataRetrieval query failed', {
          type: query.type,
          error: result.reason?.message
        });
      }
    });

    return organized;
  }

  // ──────────────────────────────────────────────────────────────────────
  // Helpers
  // ──────────────────────────────────────────────────────────────────────

  _inferStatsDomain(dataPlan) {
    const collections = dataPlan.collections || [];
    if (collections.includes('changeovers')) return 'changeovers';
    if (collections.includes('training_assignments') || collections.includes('training')) return 'training';
    if (collections.includes('safety_incidents')) return 'safety';
    return 'issues'; // Default domain for statistics
  }

  _parseTimeRangeDays(timeRange) {
    if (!timeRange) return 30;
    const daysMatch = timeRange.match(/(\d+)\s*day/i);
    const weeksMatch = timeRange.match(/(\d+)\s*week/i);
    const monthsMatch = timeRange.match(/(\d+)\s*month/i);

    if (daysMatch) return parseInt(daysMatch[1]);
    if (weeksMatch) return parseInt(weeksMatch[1]) * 7;
    if (monthsMatch) return parseInt(monthsMatch[1]) * 30;
    return 30;
  }
}

module.exports = new DataRetrievalService();
