// services/contextEngine.js
// Context Engine
// Assembles a rich ContextObject before any LLM runs.
// Centralizes user loading, conversation state, operational awareness,
// and cross-session memory into a single structured object.

const mongoose = require('mongoose');
const User = require('../models/User');
const { holdsPermission } = require('../config/permissions');
const Issue = require('../models/Issue');
const MerlinConversation = require('../models/MerlinConversation');
const { FEATURES } = require('../config/aiChatConstants');
const { logger } = require('../utils/errorHandler');

// Thresholds
const CRISIS_OPEN_ISSUE_THRESHOLD = 10;
const MAX_HISTORY_MSG_LENGTH = 300;


class ContextEngine {
  /**
   * Build the full ContextObject for a chat request.
   * Runs queries in parallel for speed.
   *
   * @param {string} userId
   * @param {string|null} conversationId
   * @returns {Promise<ContextObject>}
   */
  async buildContext(userId, conversationId = null) {
    const startTime = Date.now();

    // Run all independent queries in parallel
    const [user, conversationState, operationalState, crossSession] = await Promise.all([
      this._loadUser(userId),
      this._loadConversationState(conversationId),
      this._getOperationalState(),
      this._getCrossSessionMemory(userId)
    ]);

    // Derive user context from loaded data — roles come from RBAC, not hardcoded maps
    const roleKey = user.dynamicRole?.key || user.dynamicRole?.name?.toLowerCase().replace(/\s+/g, '_') || 'user';
    const permissions = this._collectPermissions(user);
    const shift = this._computeShift();

    // Build role context from actual RBAC data (primary + additional roles)
    const roles = this._buildRoleContext(user);

    const contextObject = {
      // WHO is asking
      user: {
        id: user._id,
        name: user.name,
        roleKey,
        roleName: user.dynamicRole?.name || 'User',
        permissions,
        roles,
        shift,
        language: user.language || null // their own pick; Merlin falls back to the plant's
      },

      // WHAT conversation is active
      conversation: conversationState,

      // WHAT is happening right now
      operational: operationalState,

      // Cross-session memory
      crossSession,

      // Raw user object (for backward compatibility with agents that need it)
      _rawUser: user,

      // Timing
      _buildDurationMs: Date.now() - startTime
    };

    logger.debug('Context built', {
      userId,
      conversationId,
      roleKey,
      shift,
      activeIssueCount: operationalState.activeIssueCount,
      crisisMode: operationalState.crisisMode,
      buildMs: contextObject._buildDurationMs
    });

    return contextObject;
  }

  // ──────────────────────────────────────────────────────────────────────
  // User Loading
  // ──────────────────────────────────────────────────────────────────────

  async _loadUser(userId) {
    const user = await User.findById(userId)
      .populate({
        path: 'dynamicRole',
        populate: { path: 'permissions', match: { deletedAt: null } }
      })
      .populate({
        path: 'additionalRoles',
        populate: { path: 'permissions', match: { deletedAt: null } }
      });

    if (!user) {
      throw new Error(`User not found: ${userId}`);
    }

    return user;
  }

  /**
   * Build role context from actual RBAC role documents.
   * Returns primary role + additional roles with their descriptions (job duties).
   */
  _buildRoleContext(user) {
    const primary = user.dynamicRole ? {
      key: user.dynamicRole.key,
      name: user.dynamicRole.name,
      description: user.dynamicRole.description || '',
      duties: user.dynamicRole.duties || ''
    } : null;

    const additional = (user.additionalRoles || [])
      .filter(r => r && r._id?.toString() !== user.dynamicRole?._id?.toString())
      .map(r => ({
        key: r.key,
        name: r.name,
        description: r.description || '',
        duties: r.duties || ''
      }));

    return { primary, additional };
  }

  _collectPermissions(user) {
    const permissionSet = new Set();
    if (user.dynamicRole?.permissions) {
      user.dynamicRole.permissions.forEach(p => {
        if (p?.key) permissionSet.add(p.key.toUpperCase());
      });
    }
    if (user.additionalRoles) {
      user.additionalRoles.forEach(role => {
        if (role?.permissions) {
          role.permissions.forEach(p => {
            if (p?.key) permissionSet.add(p.key.toUpperCase());
          });
        }
      });
    }
    return Array.from(permissionSet);
  }

  // ──────────────────────────────────────────────────────────────────────
  // Conversation State
  // ──────────────────────────────────────────────────────────────────────

  async _loadConversationState(conversationId) {
    if (!conversationId || !FEATURES.CONVERSATION_PERSISTENCE) {
      return {
        id: null,
        runningSummary: '',
        activeTopics: [],
        focusedLines: [],
        recentMessages: [],
        messageCount: 0,
        isFollowUp: false,
        lastAssistantResponse: ''
      };
    }

    const conversationService = require('./conversationService');
    const ctx = await conversationService.buildContextWindow(conversationId);

    // Get message count for follow-up detection
    const conversation = await MerlinConversation.findById(conversationId)
      .select('messageCount')
      .lean();

    const messageCount = conversation?.messageCount || 0;

    // Extract last assistant response for follow-up context
    const lastAssistantMsg = [...(ctx.recentMessages || [])]
      .reverse()
      .find(m => m.role === 'assistant');

    return {
      id: conversationId,
      runningSummary: ctx.runningSummary || '',
      activeTopics: ctx.activeTopics || [],
      focusedLines: ctx.focusedLines || [],
      recentMessages: (ctx.recentMessages || []).map(m => ({
        role: m.role,
        content: m.content?.length > MAX_HISTORY_MSG_LENGTH
          ? m.content.slice(0, MAX_HISTORY_MSG_LENGTH) + '...'
          : m.content || ''
      })),
      messageCount,
      isFollowUp: messageCount > 0,
      lastAssistantResponse: lastAssistantMsg?.content?.slice(0, 500) || ''
    };
  }

  // ──────────────────────────────────────────────────────────────────────
  // Operational State
  // ──────────────────────────────────────────────────────────────────────

  async _getOperationalState() {
    try {
      // Count active issues by status
      const [activeIssues, linesWithMultiple] = await Promise.all([
        Issue.countDocuments({ status: { $in: ['open', 'in_progress'] } }),
        Issue.aggregate([
          { $match: { status: { $in: ['open', 'in_progress'] } } },
          { $group: { _id: '$line', count: { $sum: 1 } } },
          { $match: { count: { $gte: 2 } } },
          {
            $lookup: {
              from: mongoose.model('Line').collection.name,
              localField: '_id',
              foreignField: '_id',
              as: 'lineDoc'
            }
          },
          { $unwind: { path: '$lineDoc', preserveNullAndEmptyArrays: true } },
          { $project: { lineName: '$lineDoc.name', issueCount: '$count' } }
        ])
      ]);

      return {
        timestamp: new Date(),
        activeIssueCount: activeIssues,
        crisisMode: activeIssues >= CRISIS_OPEN_ISSUE_THRESHOLD,
        linesWithMultipleIssues: linesWithMultiple.map(m => ({
          lineName: m.lineName || 'Unknown',
          issueCount: m.issueCount
        }))
      };
    } catch (error) {
      logger.error('Failed to get operational state', { error: error.message });
      return {
        timestamp: new Date(),
        activeIssueCount: 0,
        crisisMode: false,
        linesWithMultipleIssues: []
      };
    }
  }

  // ──────────────────────────────────────────────────────────────────────
  // Cross-Session Memory
  // ──────────────────────────────────────────────────────────────────────

  async _getCrossSessionMemory(userId) {
    try {
      const conversationService = require('./conversationService');
      const crossCtx = await conversationService.getUserContext(userId, 5);

      return {
        conversations: crossCtx.conversations || [],
        allActiveTopics: crossCtx.allActiveTopics || [],
        allFocusedLines: crossCtx.allFocusedLines || []
      };
    } catch (error) {
      logger.error('Failed to get cross-session memory', { error: error.message });
      return { conversations: [], allActiveTopics: [], allFocusedLines: [] };
    }
  }

  // ──────────────────────────────────────────────────────────────────────
  // Shift Computation
  // ──────────────────────────────────────────────────────────────────────

  // The plant's shift now ('first', 'second', 'third'), from its own shift hours and timezone
  _computeShift() {
    return require('../config/timezone.config').currentShift().key || 'none';
  }

  // ──────────────────────────────────────────────────────────────────────
  // Smart Pre-Fetch — load data BEFORE agents run
  // ──────────────────────────────────────────────────────────────────────

  /**
   * Pre-fetch data based on the Intent Engine's dataPlan.
   * For common query patterns, loads the answer before agents even run,
   * eliminating 60-70% of tool calls.
   *
   * @param {Object} intentResult - From IntentEngine.analyzeIntent()
   * @param {Object} contextObject - The rich ContextObject
   * @returns {Promise<Object|null>} Pre-fetched data or null if not applicable
   */
  async prefetchData(intentResult, contextObject) {
    const startTime = Date.now();
    const dataPlan = intentResult?.dataPlan;

    if (!dataPlan || dataPlan.collections.length === 0) {
      return null;
    }

    const permissions = contextObject.user?.permissions || [];
    const prefetched = {};
    const loaders = [];

    // Resolve line names from intent into IDs (shared across loaders)
    // Filter out hallucinated names — real line names contain a number and are short identifiers
    const rawLineNames = dataPlan.entities?.lines || [];
    const lineNames = rawLineNames.filter(n => n && n.length < 40 && /\d/.test(n));
    let resolvedLines = [];
    if (lineNames.length > 0) {
      const { resolveLines } = require('./merlinToolHandlers');
      const lineArrays = await Promise.all(lineNames.map(n => resolveLines(n)));
      resolvedLines = lineArrays.flat();
    }

    // Also consider focused lines from conversation context
    // Triggers when: intent names were filtered out as garbage, resolution returned empty, or it's a follow-up
    const conversationLines = contextObject.conversation?.focusedLines || [];
    if (resolvedLines.length === 0 && conversationLines.length > 0 &&
        (intentResult.conversationIntent?.isFollowUp || lineNames.length < rawLineNames.length)) {
      const { resolveLines } = require('./merlinToolHandlers');
      const lineArrays = await Promise.all(conversationLines.map(n => resolveLines(n)));
      resolvedLines = lineArrays.flat();
    }

    const lineIds = resolvedLines.map(m => m._id);

    // ── Status check: pre-load line status + active issues ──
    if (dataPlan.needsLiveStatus && lineIds.length > 0) {
      loaders.push(
        this._prefetchLineStatus(lineIds, resolvedLines, permissions).then(d => { prefetched.lineStatus = d; })
      );
    }

    // ── Status check for ALL lines (no specific line mentioned) ──
    if (dataPlan.needsLiveStatus && lineIds.length === 0 && dataPlan.collections.includes('lines')) {
      loaders.push(
        this._prefetchAllLines(permissions).then(d => { prefetched.lineStatus = d; })
      );
    }

    // ── Issue queries: pre-load issues based on intent ──
    if (dataPlan.collections.includes('issues') && !dataPlan.needsStatistics) {
      loaders.push(
        this._prefetchIssues(lineIds, dataPlan, permissions).then(d => { prefetched.issues = d; })
      );
    }

    // ── Parameter queries ──
    if (dataPlan.collections.includes('parameters') && lineIds.length > 0) {
      loaders.push(
        this._prefetchParameters(lineIds[0]).then(d => { prefetched.parameters = d; })
      );
    }

    // ── Changeover queries ──
    if (dataPlan.collections.includes('changeovers') && lineIds.length > 0) {
      loaders.push(
        this._prefetchChangeovers(lineIds).then(d => { prefetched.changeovers = d; })
      );
    }

    await Promise.all(loaders);

    const durationMs = Date.now() - startTime;
    const sectionCount = Object.keys(prefetched).length;

    if (sectionCount === 0) return null;

    logger.debug('Pre-fetch completed', {
      userId: contextObject.user?.id,
      sections: Object.keys(prefetched),
      lineCount: resolvedLines.length,
      durationMs
    });

    return {
      ...prefetched,
      _meta: {
        durationMs,
        sections: Object.keys(prefetched),
        resolvedLines: resolvedLines.map(m => m.name)
      }
    };
  }

  /**
   * Pre-fetch line status + active issues for specific lines.
   */
  async _prefetchLineStatus(lineIds, resolvedLines, permissions) {
    if (!holdsPermission(permissions, 'VIEW_LINES')) return null;

    const Line = require('../models/Line');
    const lines = await Line.find({ _id: { $in: lineIds } })
      .select('name')
      .lean();
    // The toolings in each line: the ones that sit right under it in the tree
    const installed = await require('./whatRuns').installedIn(lines.map(m => m._id));

    // Active issue counts per line
    const issueCounts = await Issue.aggregate([
      { $match: { line: { $in: lineIds }, status: { $in: ['open', 'in_progress', 'long_term_action'] } } },
      { $group: { _id: { line: '$line', status: '$status' }, count: { $sum: 1 } } }
    ]);

    const issueMap = {};
    issueCounts.forEach(s => {
      const mId = s._id.line.toString();
      if (!issueMap[mId]) issueMap[mId] = {};
      issueMap[mId][s._id.status] = s.count;
    });

    return {
      count: lines.length,
      lines: lines.map(m => {
        const mStats = issueMap[m._id.toString()] || {};
        return {
          name: m.name,
          currentToolings: (installed.get(m._id.toString()) || []).map(mo => mo.name),
          openIssues: mStats.open || 0,
          inProgressIssues: mStats.in_progress || 0,
          deferredIssues: mStats.long_term_action || 0
        };
      })
    };
  }

  /**
   * Pre-fetch all line statuses (broad status check).
   */
  async _prefetchAllLines(permissions) {
    if (!holdsPermission(permissions, 'VIEW_LINES')) return null;

    const Line = require('../models/Line');
    const lines = await Line.find({ deletedAt: null }).inUse()
      .select('name')
      .lean();

    const issueCounts = await Issue.aggregate([
      { $match: { status: { $in: ['open', 'in_progress'] } } },
      { $group: { _id: '$line', count: { $sum: 1 } } }
    ]);

    const issueMap = {};
    issueCounts.forEach(s => { issueMap[s._id.toString()] = s.count; });

    return {
      count: lines.length,
      lines: lines.map(m => ({
        name: m.name,
        activeIssues: issueMap[m._id.toString()] || 0
      }))
    };
  }

  /**
   * Pre-fetch issues based on intent dataPlan.
   */
  async _prefetchIssues(lineIds, dataPlan, permissions) {
    if (!holdsPermission(permissions, 'VIEW_LINES')) return null;

    const filter = {};

    if (lineIds.length > 0) {
      filter.line = { $in: lineIds };
    }

    // Default to active issues unless historical analysis
    if (!dataPlan.needsHistorical) {
      filter.status = { $in: ['open', 'in_progress', 'long_term_action'] };
    }

    // Apply time range if specified
    if (dataPlan.timeRange) {
      const daysMatch = dataPlan.timeRange.match(/(\d+)\s*day/i);
      const weeksMatch = dataPlan.timeRange.match(/(\d+)\s*week/i);
      const monthsMatch = dataPlan.timeRange.match(/(\d+)\s*month/i);

      let ms = 30 * 24 * 60 * 60 * 1000; // default 30 days
      if (daysMatch) ms = parseInt(daysMatch[1]) * 24 * 60 * 60 * 1000;
      else if (weeksMatch) ms = parseInt(weeksMatch[1]) * 7 * 24 * 60 * 60 * 1000;
      else if (monthsMatch) ms = parseInt(monthsMatch[1]) * 30 * 24 * 60 * 60 * 1000;

      filter.createdAt = { $gte: new Date(Date.now() - ms) };
    }

    const issues = await Issue.find(filter)
      .populate('line', 'name')
      .populate('createdBy', 'name')
      .populate('activeWorkers.technician', 'name')
      .select('description status line createdAt resolvedAt resolution activeWorkers monitoring deferral')
      .sort({ createdAt: -1 })
      .limit(15)
      .lean();

    return {
      count: issues.length,
      issues: issues.map(i => ({
        id: i._id,
        description: i.description?.slice(0, 200),
        line: i.line?.name || 'Unknown',
        status: i.status,
        createdAt: i.createdAt,
        resolvedAt: i.resolvedAt,
        rootCause: i.resolution?.rootCause,
        workers: i.activeWorkers?.filter(w => w.workStatus === 'working').map(w => w.technician?.name) || [],
        isMonitoring: i.monitoring?.isMonitoring || false
      }))
    };
  }

  /**
   * Pre-fetch summary parameters for a line.
   */
  async _prefetchParameters(lineId) {
    // The line's settings as they stand now, in words (services/setupSheetService.js)
    const { count, sheetFor, parameters } = await require('./setupSheetService').said(lineId, { limit: 20 });
    return { count, sheetFor, parameters };
  }

  /**
   * Pre-fetch recent changeovers for lines.
   */
  async _prefetchChangeovers(lineIds) {
    const ChangeoverExecution = require('../models/ChangeoverExecution');
    const { toolingNames } = ChangeoverExecution;
    const changeovers = await ChangeoverExecution.find({ lineId: { $in: lineIds } })
      .populate('lineId', 'name')
      .select('changeoverId lineId fromToolings toToolings status scheduledStart actualStart actualCompletion')
      .sort({ scheduledStart: -1 })
      .limit(5)
      .lean();

    return {
      count: changeovers.length,
      changeovers: changeovers.map(c => ({
        id: c.changeoverId,
        line: c.lineId?.name || 'Unknown',
        fromToolings: toolingNames(c.fromToolings) || 'New Setup',
        toToolings: toolingNames(c.toToolings) || 'Unknown',
        status: c.status,
        scheduledStart: c.scheduledStart,
        durationMinutes: c.actualStart && c.actualCompletion
          ? Math.round((new Date(c.actualCompletion) - new Date(c.actualStart)) / 60000) : null
      }))
    };
  }

  // ──────────────────────────────────────────────────────────────────────
  // Helper: Build orchestrator-compatible context from ContextObject
  // ──────────────────────────────────────────────────────────────────────

  /**
   * Convert ContextObject into the format expected by the orchestrator.
   * Provides backward compatibility with the existing pipeline.
   */
  toOrchestratorContext(contextObject) {
    // Build the conversationContext string (for orchestrator routing prompt)
    let conversationContext = '';
    if (contextObject.conversation.runningSummary) {
      conversationContext = contextObject.conversation.runningSummary;
      if (contextObject.conversation.activeTopics.length > 0) {
        conversationContext += `\nActive topics: ${contextObject.conversation.activeTopics.map(t => `${t.topic} (${t.status})`).join(', ')}`;
      }
      if (contextObject.conversation.focusedLines.length > 0) {
        conversationContext += `\nFocused machines: ${contextObject.conversation.focusedLines.join(', ')}`;
      }
    }

    // Build conversationHistory array (for agent LLM context)
    const conversationHistory = contextObject.conversation.recentMessages.filter(m => m.role !== 'system');

    return {
      userId: contextObject.user.id,
      user: contextObject._rawUser,
      userPermissions: contextObject.user.permissions,
      conversationContext,
      conversationHistory,
      // New fields the orchestrator can use for smarter routing
      contextObject
    };
  }
}

module.exports = new ContextEngine();
