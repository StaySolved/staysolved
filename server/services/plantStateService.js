// services/plantStateService.js
// Working Memory
//
// Maintains an ambient, always-fresh snapshot of plant state so the
// CognitiveAgent starts every conversation already knowing what's
// happening on the floor — like a shift supervisor who just walked
// through the plant.
//
// Refreshes periodically (default: every 2 minutes).
// Queries are lightweight and indexed.
// The snapshot is formatted as natural language, not raw JSON,
// because it's injected directly into the system prompt.

const { logger } = require('../utils/errorHandler');

// Refresh interval (configurable via env, default 2 minutes)
const REFRESH_INTERVAL_MS = parseInt(process.env.PLANT_STATE_REFRESH_MS, 10) || 2 * 60 * 1000;
const CRISIS_THRESHOLD = 10;

class PlantStateService {
  constructor() {
    this._snapshot = null;
    this._lastRefresh = null;
    this._refreshTimer = null;
    this._isRefreshing = false;
  }

  /**
   * Start periodic background refresh.
   * Called once at server startup after DB is connected.
   */
  start() {
    // Initial refresh
    this.refresh().catch(err =>
      logger.error('PlantStateService initial refresh failed', { error: err.message })
    );

    // Periodic refresh
    this._refreshTimer = setInterval(() => {
      this.refresh().catch(err =>
        logger.error('PlantStateService refresh failed', { error: err.message })
      );
    }, REFRESH_INTERVAL_MS);

    // Don't prevent process exit
    if (this._refreshTimer.unref) {
      this._refreshTimer.unref();
    }

    logger.info('PlantStateService started', { refreshIntervalMs: REFRESH_INTERVAL_MS });
  }

  /**
   * Stop periodic refresh (for graceful shutdown).
   */
  stop() {
    if (this._refreshTimer) {
      clearInterval(this._refreshTimer);
      this._refreshTimer = null;
    }
    logger.info('PlantStateService stopped');
  }

  /**
   * Get the current plant state snapshot.
   * Returns null if no refresh has completed yet.
   */
  getSnapshot() {
    return this._snapshot;
  }

  /**
   * Get the formatted working memory text for injection into the CognitiveAgent prompt.
   * This is what Merlin "already knows" about the plant without looking anything up.
   */
  getWorkingMemory() {
    if (!this._snapshot) return null;
    return this._formatAsWorkingMemory(this._snapshot);
  }

  /**
   * Get time since last refresh in ms (for staleness detection).
   */
  getAge() {
    if (!this._lastRefresh) return Infinity;
    return Date.now() - this._lastRefresh;
  }

  /**
   * Force an immediate refresh (useful after major events like issue creation).
   */
  async refresh() {
    if (this._isRefreshing) return; // Prevent overlapping refreshes
    this._isRefreshing = true;

    const startTime = Date.now();

    try {
      const [
        lineStates,
        activeIssues,
        recentChangeovers,
        shiftInfo
      ] = await Promise.all([
        this._fetchLineStates(),
        this._fetchActiveIssues(),
        this._fetchRecentChangeovers(),
        this._computeShiftInfo()
      ]);

      // Compute derived insights
      const linesDown = lineStates.filter(m => m.status === 'down' || m.status === 'fault');
      const linesInSetup = lineStates.filter(m => m.status === 'setup');
      const linesRunning = lineStates.filter(m => m.status === 'production');
      const linesIdle = lineStates.filter(m => m.status === 'idle');

      const issuesByLine = {};
      activeIssues.forEach(issue => {
        const name = issue.lineName || 'Unassigned';
        if (!issuesByLine[name]) issuesByLine[name] = [];
        issuesByLine[name].push(issue);
      });

      const multiIssueLines = Object.entries(issuesByLine)
        .filter(([, issues]) => issues.length >= 2)
        .sort((a, b) => b[1].length - a[1].length);

      this._snapshot = {
        timestamp: new Date(),
        refreshDurationMs: Date.now() - startTime,

        // Line fleet
        totalLines: lineStates.length,
        lineStates,
        linesRunning: linesRunning.length,
        linesIdle: linesIdle.length,
        linesInSetup: linesInSetup.length,
        linesDown: linesDown.length,
        linesDownList: linesDown.map(m => m.name),

        // Issues
        totalActiveIssues: activeIssues.length,
        crisisMode: activeIssues.length >= CRISIS_THRESHOLD,
        activeIssues,
        issuesByLine,
        multiIssueLines: multiIssueLines.map(([name, issues]) => ({
          name,
          issueCount: issues.length,
          issues: issues.map(i => i.description?.slice(0, 80))
        })),

        // Changeovers
        recentChangeovers,
        activeChangeovers: recentChangeovers.filter(c => c.status === 'in_progress'),

        // Shift
        shift: shiftInfo
      };

      this._lastRefresh = Date.now();

      logger.debug('PlantStateService refreshed', {
        lines: lineStates.length,
        running: linesRunning.length,
        down: linesDown.length,
        issues: activeIssues.length,
        crisisMode: activeIssues.length >= CRISIS_THRESHOLD,
        durationMs: this._snapshot.refreshDurationMs
      });

    } catch (error) {
      logger.error('PlantStateService refresh error', { error: error.message, stack: error.stack });
    } finally {
      this._isRefreshing = false;
    }
  }

  // ────────────────────────────────────────────────────────────────
  // Data Fetchers (lightweight, indexed queries)
  // ────────────────────────────────────────────────────────────────

  async _fetchLineStates() {
    const Line = require('../models/Line');
    const lines = await Line.find({ deletedAt: null }).inUse()
      .select('name')
      .lean();
    // The toolings in each line: the ones that sit right under it in the tree
    const installed = await require('./whatRuns').installedIn(lines.map(m => m._id));

    return lines.map(m => ({
      name: m.name,
      currentToolings: (installed.get(m._id.toString()) || []).map(mo => mo.name)
    }));
  }

  async _fetchActiveIssues() {
    const Issue = require('../models/Issue');
    const issues = await Issue.find({
      status: { $in: ['open', 'in_progress', 'long_term_action'] }
    })
      .populate('line', 'name')
      .populate('activeWorkers.technician', 'name')
      .select('description status line createdAt activeWorkers monitoring deferral priority')
      .sort({ createdAt: -1 })
      .limit(30)
      .lean();

    return issues.map(issue => {
      const ageMs = Date.now() - new Date(issue.createdAt).getTime();
      const ageMinutes = Math.floor(ageMs / 60000);
      const ageStr = ageMinutes < 60 ? `${ageMinutes}m`
        : ageMinutes < 1440 ? `${Math.floor(ageMinutes / 60)}h`
        : `${Math.floor(ageMinutes / 1440)}d`;

      return {
        id: issue._id,
        description: issue.description?.slice(0, 150),
        lineName: issue.line?.name || 'Unknown',
        status: issue.status,
        age: ageStr,
        priority: issue.priority,
        workers: issue.activeWorkers
          ?.filter(w => w.workStatus === 'working')
          .map(w => w.technician?.name)
          .filter(Boolean) || [],
        isMonitoring: issue.monitoring?.isMonitoring || false,
        isDeferred: !!issue.deferral?.reason
      };
    });
  }

  async _fetchRecentChangeovers() {
    try {
      const ChangeoverExecution = require('../models/ChangeoverExecution');
      const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000); // Last 24 hours

      const changeovers = await ChangeoverExecution.find({
        $or: [
          { status: 'in_progress' },
          { actualCompletion: { $gte: cutoff } },
          { scheduledStart: { $gte: cutoff } }
        ]
      })
        .populate('lineId', 'name')
        .select('lineId fromToolings toToolings status scheduledStart actualStart actualCompletion')
        .sort({ scheduledStart: -1 })
        .limit(10)
        .lean();

      const { toolingNames } = ChangeoverExecution;
      return changeovers.map(c => ({
        line: c.lineId?.name || 'Unknown',
        fromToolings: toolingNames(c.fromToolings) || 'New Setup',
        toToolings: toolingNames(c.toToolings) || 'Unknown',
        status: c.status,
        scheduledStart: c.scheduledStart,
        durationMinutes: c.actualStart && c.actualCompletion
          ? Math.round((new Date(c.actualCompletion) - new Date(c.actualStart)) / 60000)
          : null
      }));
    } catch {
      return []; // Changeover model may not exist in all deployments
    }
  }

  // The plant's own shifts, in the plant's timezone (config/timezone.config.js), and the
  // crew its patterns put on now (services/crewService.js): the calendar's answer, which
  // does not know who is covering
  async _computeShiftInfo() {
    const shift = require('../config/timezone.config').currentShift();
    const [start, end] = shift.hours.split(' - ');
    const crews = shift.key ? (await require('./crewService').on()).crews.map(crew => crew.name) : [];
    return {
      name: shift.name.replace(/ Shift$/, ''),
      crews,
      start,
      end,
      hoursIn: Math.floor(shift.minutesIn / 60),
      minutesIn: shift.minutesIn,
      progressPercent: Math.round((shift.minutesIn / shift.lengthMinutes) * 100)
    };
  }

  // ────────────────────────────────────────────────────────────────
  // Formatter: Convert snapshot to natural language working memory
  // ────────────────────────────────────────────────────────────────

  _formatAsWorkingMemory(snapshot) {
    const parts = [];

    // Shift context
    parts.push(`## What You Know Right Now (auto-refreshed ${this._formatAge()} ago)`);
    parts.push(`**Shift:** ${snapshot.shift.name} shift (${snapshot.shift.start}–${snapshot.shift.end}), ${snapshot.shift.hoursIn}h ${snapshot.shift.minutesIn % 60}m in (${snapshot.shift.progressPercent}% through)`);
    if (snapshot.shift.crews?.length) parts.push(`**Crew on, by the plant's pattern:** ${snapshot.shift.crews.join(', ')} (it does not say who is covering)`);

    // Fleet overview — one line
    const fleetParts = [];
    if (snapshot.linesRunning > 0) fleetParts.push(`${snapshot.linesRunning} running`);
    if (snapshot.linesIdle > 0) fleetParts.push(`${snapshot.linesIdle} idle`);
    if (snapshot.linesInSetup > 0) fleetParts.push(`${snapshot.linesInSetup} in setup`);
    if (snapshot.linesDown > 0) fleetParts.push(`${snapshot.linesDown} DOWN`);
    parts.push(`**Lines (${snapshot.totalLines} total):** ${fleetParts.join(', ')}`);

    // Lines that are down — call them out
    if (snapshot.linesDownList.length > 0) {
      parts.push(`**⚠ Down:** ${snapshot.linesDownList.join(', ')}`);
    }

    // Active issues summary
    if (snapshot.crisisMode) {
      parts.push(`\n**⚠ CRISIS: ${snapshot.totalActiveIssues} active issues** — multiple machines affected, prioritize urgent responses.`);
    } else if (snapshot.totalActiveIssues > 0) {
      parts.push(`\n**Active issues:** ${snapshot.totalActiveIssues}`);
    } else {
      parts.push(`\n**Issues:** Floor is clean — no active issues.`);
    }

    // Top active issues (brief)
    if (snapshot.activeIssues.length > 0) {
      const topIssues = snapshot.activeIssues.slice(0, 8);
      const issueLines = topIssues.map(i => {
        let line = `- **${i.lineName}** [${i.status}] "${i.description}" (${i.age})`;
        if (i.workers.length > 0) line += ` — ${i.workers.join(', ')} working`;
        else line += ` — unassigned`;
        if (i.isMonitoring) line += ` [monitoring fix]`;
        if (i.isDeferred) line += ` [deferred]`;
        return line;
      });
      parts.push(issueLines.join('\n'));

      if (snapshot.activeIssues.length > 8) {
        parts.push(`... and ${snapshot.activeIssues.length - 8} more`);
      }
    }

    // Multi-issue lines — flag correlation
    if (snapshot.multiIssueLines.length > 0) {
      parts.push(`\n**Machines with multiple issues (check for shared root cause):**`);
      snapshot.multiIssueLines.forEach(m => {
        parts.push(`- **${m.name}**: ${m.issueCount} issues`);
      });
    }

    // Active changeovers
    if (snapshot.activeChangeovers.length > 0) {
      parts.push(`\n**Active changeovers:**`);
      snapshot.activeChangeovers.forEach(c => {
        parts.push(`- **${c.line}**: ${c.fromToolings} → ${c.toToolings}`);
      });
    }

    // Recent completed changeovers (last 24h)
    const completedChangeovers = snapshot.recentChangeovers.filter(c => c.status === 'completed');
    if (completedChangeovers.length > 0) {
      parts.push(`\n**Recent changeovers (24h):**`);
      completedChangeovers.slice(0, 5).forEach(c => {
        const duration = c.durationMinutes ? ` (${c.durationMinutes} min)` : '';
        parts.push(`- **${c.line}**: ${c.fromToolings} → ${c.toToolings}${duration}`);
      });
    }

    // Line-tooling mapping (which tooling is on which line right now)
    const linesWithToolings = snapshot.lineStates.filter(m => m.currentToolings.length > 0);
    if (linesWithToolings.length > 0) {
      parts.push(`\n**Current tooling assignments:**`);
      linesWithToolings.forEach(m => {
        parts.push(`- ${m.name}: ${m.currentToolings.join(', ')}`);
      });
    }

    return parts.join('\n');
  }

  _formatAge() {
    if (!this._lastRefresh) return 'never';
    const ageMs = Date.now() - this._lastRefresh;
    if (ageMs < 60000) return `${Math.round(ageMs / 1000)}s`;
    return `${Math.round(ageMs / 60000)}m`;
  }
}

// Singleton
const plantStateService = new PlantStateService();

module.exports = plantStateService;
