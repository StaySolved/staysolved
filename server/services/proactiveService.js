// services/proactiveService.js
// Proactive Intelligence Service
//
// Connects and correlates existing data streams to surface insights the user
// hasn't asked for but should know about. This is what separates a chatbot
// from a colleague — a veteran doesn't wait to be asked, they notice things.
//
// Four capabilities:
// 1. Cross-conversation pattern detection — "This is the 3rd time Line 2 came up this week"
// 2. Follow-through tracking — "Last time you asked about the oven temperature on Line 2 — did the adjustment work?"
// 3. Anticipatory alerts — "PM on Line 2 is 3 days overdue and you've been troubleshooting it"
// 4. Anomaly flagging — "Parameter X is 20% above its 30-day average"

const { logger } = require('../utils/errorHandler');
const { looseNamePattern } = require('../utils/textSearch');

// Config
const RECURRING_ISSUE_THRESHOLD = 3;     // Same root cause on same line = recurring
const RECURRING_ISSUE_DAYS = 30;         // Window for recurring detection
const CROSS_CONV_PATTERN_THRESHOLD = 3;  // Same line in N conversations = pattern
const MAX_PROACTIVE_INSIGHTS = 5;        // Don't overwhelm the prompt

class ProactiveInsightService {

  // ──────────────────────────────────────────────────────────────────
  // MAIN ENTRY — Get all proactive insights for the current context
  // ──────────────────────────────────────────────────────────────────

  /**
   * Generate proactive insights relevant to the current conversation.
   * Returns formatted text for injection into the cognitive prompt.
   *
   * @param {string} userId
   * @param {Object} context - Conversation context
   * @param {string[]} [context.focusedLines] - Lines in current conversation
   * @param {Object[]} [context.activeTopics] - Active conversation topics
   * @param {string[]} [context.crossSessionLines] - Lines from recent other conversations
   * @returns {Promise<string|null>} Formatted insights for prompt injection
   */
  async getProactiveInsights(userId, context = {}) {
    const insights = [];
    const focusedLines = context.focusedLines || [];
    const allLines = [...new Set([...focusedLines, ...(context.crossSessionLines || [])])];

    try {
      // Run all insight generators in parallel
      const [patterns, followThroughs, anticipatory, recurringIssues] = await Promise.all([
        this._detectCrossConversationPatterns(userId, focusedLines).catch(e => {
          logger.debug('Proactive: cross-conversation patterns failed', { error: e.message });
          return [];
        }),
        this._getFollowThroughs(userId, focusedLines).catch(e => {
          logger.debug('Proactive: follow-throughs failed', { error: e.message });
          return [];
        }),
        this._getAnticipatoryAlerts(allLines).catch(e => {
          logger.debug('Proactive: anticipatory alerts failed', { error: e.message });
          return [];
        }),
        this._detectRecurringIssues(allLines).catch(e => {
          logger.debug('Proactive: recurring issues failed', { error: e.message });
          return [];
        })
      ]);

      insights.push(...patterns, ...followThroughs, ...anticipatory, ...recurringIssues);

      if (insights.length === 0) return null;

      // Deduplicate and prioritize
      const unique = this._deduplicateInsights(insights);
      const top = unique
        .sort((a, b) => b.priority - a.priority)
        .slice(0, MAX_PROACTIVE_INSIGHTS);

      // Format for prompt injection
      const lines = top.map(i => {
        const icon = i.type === 'pattern' ? '🔁'
          : i.type === 'follow_through' ? '↩️'
          : i.type === 'anticipatory' ? '⚡'
          : i.type === 'recurring' ? '⚠️'
          : '💡';
        return `- ${icon} **${i.label}:** ${i.text}`;
      });

      return `## Proactive Observations\nThings you've noticed that may be relevant to this conversation:\n${lines.join('\n')}`;
    } catch (error) {
      logger.error('proactiveService.getProactiveInsights failed', { error: error.message });
      return null;
    }
  }

  // ──────────────────────────────────────────────────────────────────
  // 1. CROSS-CONVERSATION PATTERNS
  // "This is the 3rd time Line 2 came up this week"
  // ──────────────────────────────────────────────────────────────────

  async _detectCrossConversationPatterns(userId, focusedLines) {
    if (!userId || focusedLines.length === 0) return [];

    const MerlinConversation = require('../models/MerlinConversation');
    const insights = [];

    // Look at recent conversations for this user
    const recentConversations = await MerlinConversation.find({
      userId,
      status: 'active',
      lastMessageAt: { $gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) } // Last 7 days
    })
      .select('focusedLines activeTopics runningSummary lastMessageAt')
      .sort({ lastMessageAt: -1 })
      .limit(20)
      .lean();

    if (recentConversations.length < 2) return [];

    // Count line mentions across conversations
    const lineCounts = {};
    for (const conv of recentConversations) {
      for (const line of (conv.focusedLines || [])) {
        const key = line.toLowerCase();
        if (!lineCounts[key]) lineCounts[key] = { name: line, count: 0, topics: [] };
        lineCounts[key].count += 1;
        const topics = (conv.activeTopics || []).map(t => t.topic).filter(Boolean);
        lineCounts[key].topics.push(...topics);
      }
    }

    // Flag lines that appear in many conversations
    for (const line of focusedLines) {
      const key = line.toLowerCase();
      const data = lineCounts[key];
      if (data && data.count >= CROSS_CONV_PATTERN_THRESHOLD) {
        const uniqueTopics = [...new Set(data.topics)].slice(0, 3);
        insights.push({
          type: 'pattern',
          label: 'Recurring focus',
          text: `${data.name} has come up in ${data.count} of your recent conversations${uniqueTopics.length > 0 ? ` (topics: ${uniqueTopics.join(', ')})` : ''}. This may indicate a persistent issue worth investigating systematically.`,
          priority: Math.min(data.count, 8),
          key: `cross_conv_${key}`
        });
      }
    }

    return insights;
  }

  // ──────────────────────────────────────────────────────────────────
  // 2. FOLLOW-THROUGH TRACKING
  // "Last conversation about Line 2 was about the oven temperature — did the fix work?"
  // ──────────────────────────────────────────────────────────────────

  async _getFollowThroughs(userId, focusedLines) {
    if (!userId || focusedLines.length === 0) return [];

    const MerlinConversation = require('../models/MerlinConversation');
    const insights = [];

    // Find recent conversations about the same lines that had unresolved topics
    const pastConversations = await MerlinConversation.find({
      userId,
      status: 'active',
      focusedLines: { $in: focusedLines },
      lastMessageAt: {
        $gte: new Date(Date.now() - 14 * 24 * 60 * 60 * 1000), // Last 14 days
        $lt: new Date(Date.now() - 30 * 60 * 1000) // But not THIS conversation (>30min ago)
      }
    })
      .select('focusedLines activeTopics runningSummary lastMessageAt')
      .sort({ lastMessageAt: -1 })
      .limit(5)
      .lean();

    for (const conv of pastConversations) {
      // Find topics that were "investigating" or "monitoring" (not resolved)
      const openTopics = (conv.activeTopics || []).filter(
        t => t.status === 'investigating' || t.status === 'monitoring'
      );

      if (openTopics.length > 0) {
        const lineOverlap = (conv.focusedLines || []).filter(
          m => focusedLines.map(f => f.toLowerCase()).includes(m.toLowerCase())
        );

        const topicNames = openTopics.map(t => t.topic).join(', ');
        const daysAgo = Math.round((Date.now() - new Date(conv.lastMessageAt).getTime()) / (1000 * 60 * 60 * 24));
        const timeLabel = daysAgo === 0 ? 'earlier today' : daysAgo === 1 ? 'yesterday' : `${daysAgo} days ago`;

        insights.push({
          type: 'follow_through',
          label: 'Follow-up needed',
          text: `${timeLabel} you were looking at ${lineOverlap.join(', ')} — topics still open: ${topicNames}. Worth checking if the earlier actions resolved things.`,
          priority: 6 + (openTopics.some(t => t.status === 'investigating') ? 2 : 0),
          key: `followthrough_${conv._id}`
        });
      }
    }

    return insights.slice(0, 2); // Max 2 follow-throughs
  }

  // ──────────────────────────────────────────────────────────────────
  // 3. ANTICIPATORY ALERTS
  // "PM on Line 2 is overdue — and you've been troubleshooting it"
  // ──────────────────────────────────────────────────────────────────

  async _getAnticipatoryAlerts(lines) {
    if (lines.length === 0) return [];

    const insights = [];

    // 3b. Deferred issues with approaching target dates
    try {
      const Issue = require('../models/Issue');
      const Line = require('../models/Line');

      const linePattern = lines.map(m => new RegExp(looseNamePattern(m), 'i'));
      const lineRecords = await Line.find({
        name: { $in: linePattern },
        deletedAt: null
      }).select('_id name').lean();

      if (lineRecords.length > 0) {
        const lineIds = lineRecords.map(m => m._id);

        // Issues being monitored on focused lines
        const monitoredIssues = await Issue.find({
          line: { $in: lineIds },
          'monitoring.isMonitoring': true,
          status: { $nin: ['resolved'] }
        })
          .populate('line', 'name')
          .select('description line monitoring status')
          .limit(3)
          .lean();

        for (const issue of monitoredIssues) {
          insights.push({
            type: 'anticipatory',
            label: 'Issue being monitored',
            text: `${issue.line?.name || 'Machine'} has a monitored issue: "${(issue.description || '').slice(0, 100)}". Check if the monitoring conditions have changed.`,
            priority: 5,
            key: `monitored_${issue._id}`
          });
        }

        // Deferred issues whose action is due in the next 3 days
        const { plantToday, daysBetween } = require('../config/timezone.config');
        const dueSoon = await require('../models/Action').find({
          'about.kind': 'issue', 'about.line': { $in: lineIds }, state: 'open', 'due.date': { $gte: plantToday(), $lte: plantToday(new Date(Date.now() + 3 * 24 * 3600e3)) }
        }).select('about due').limit(3).lean();
        const deferredIssues = await Issue.find({ 'deferral.action': { $in: dueSoon.map(action => action._id) }, status: 'long_term_action' })
          .populate('line', 'name')
          .select('description line deferral')
          .lean();
        const dayOf = new Map(dueSoon.map(action => [String(action._id), action.due.date]));

        for (const issue of deferredIssues) {
          const daysUntil = daysBetween(plantToday(), dayOf.get(String(issue.deferral.action)));
          insights.push({
            type: 'anticipatory',
            label: 'Deferred issue due soon',
            text: `${issue.line?.name || 'Machine'} has a deferred issue due ${daysUntil <= 0 ? 'today' : `in ${daysUntil} days`}: "${(issue.description || '').slice(0, 100)}"`,
            priority: 6 + (daysUntil <= 1 ? 2 : 0),
            key: `deferred_${issue._id}`
          });
        }
      }
    } catch (e) {
      logger.debug('Proactive: issue anticipation failed', { error: e.message });
    }

    return insights;
  }

  // ──────────────────────────────────────────────────────────────────
  // 4. RECURRING ISSUE DETECTION
  // "Same root cause 3 times in 30 days on this line"
  // ──────────────────────────────────────────────────────────────────

  async _detectRecurringIssues(lines) {
    if (lines.length === 0) return [];

    const Issue = require('../models/Issue');
    const Line = require('../models/Line');
    const insights = [];

    try {
      const linePattern = lines.map(m => new RegExp(looseNamePattern(m), 'i'));
      const lineRecords = await Line.find({
        name: { $in: linePattern },
        deletedAt: null
      }).select('_id name').lean();

      if (lineRecords.length === 0) return [];

      const lineIds = lineRecords.map(m => m._id);
      const lineNameMap = {};
      lineRecords.forEach(m => { lineNameMap[m._id.toString()] = m.name; });

      const startDate = new Date(Date.now() - RECURRING_ISSUE_DAYS * 24 * 60 * 60 * 1000);

      // Aggregate root causes per line in the last 30 days
      const recurring = await Issue.aggregate([
        {
          $match: {
            line: { $in: lineIds },
            createdAt: { $gte: startDate },
            'resolution.rootCause': { $exists: true, $ne: null }
          }
        },
        {
          $group: {
            _id: { line: '$line', rootCause: '$resolution.rootCause' },
            count: { $sum: 1 },
            latestDate: { $max: '$createdAt' }
          }
        },
        {
          $match: { count: { $gte: RECURRING_ISSUE_THRESHOLD } }
        },
        { $sort: { count: -1 } },
        { $limit: 5 }
      ]);

      for (const rec of recurring) {
        const lineName = lineNameMap[rec._id.line?.toString()] || 'Machine';
        insights.push({
          type: 'recurring',
          label: 'Recurring root cause',
          text: `${lineName} has had "${rec._id.rootCause}" as root cause ${rec.count} times in the last ${RECURRING_ISSUE_DAYS} days. This pattern suggests a systemic issue that needs a different approach than fixing individual occurrences.`,
          priority: 8 + Math.min(rec.count - RECURRING_ISSUE_THRESHOLD, 3),
          key: `recurring_${rec._id.line}_${rec._id.rootCause}`
        });
      }
    } catch (e) {
      logger.debug('Proactive: recurring issue detection failed', { error: e.message });
    }

    return insights;
  }

  // ──────────────────────────────────────────────────────────────────
  // HELPERS
  // ──────────────────────────────────────────────────────────────────

  /**
   * Remove duplicate insights (same key).
   */
  _deduplicateInsights(insights) {
    const seen = new Set();
    return insights.filter(i => {
      if (seen.has(i.key)) return false;
      seen.add(i.key);
      return true;
    });
  }
}

module.exports = new ProactiveInsightService();
