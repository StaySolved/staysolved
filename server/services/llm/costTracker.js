// services/llm/costTracker.js - Token usage and cost tracking service

const { logger } = require('../../utils/errorHandler');
const { calculateCost } = require('./modelConfig');

/**
 * Tracks token usage and estimated cost per API call.
 * Listens to LLMRouter 'usage' events and persists to MongoDB.
 */
class CostTracker {
  constructor() {
    this.MerlinUsage = null; // Lazy-loaded to avoid circular dependency at startup
  }

  /**
   * Get the MerlinUsage model (lazy load).
   */
  _getModel() {
    if (!this.MerlinUsage) {
      this.MerlinUsage = require('../../models/MerlinUsage');
    }
    return this.MerlinUsage;
  }

  /**
   * Record a usage event. Called by LLMRouter 'usage' event listener.
   * Non-blocking: errors are logged but never thrown.
   */
  async recordUsage(usageData) {
    try {
      const {
        model,
        provider,
        promptTokens,
        completionTokens,
        totalTokens,
        durationMs,
        userId,
        agentId,
        conversationId,
        purpose
      } = usageData;

      const estimatedCost = calculateCost(model, promptTokens, completionTokens);
      const MerlinUsage = this._getModel();

      await MerlinUsage.create({
        conversationId: conversationId || undefined,
        userId: userId || undefined,
        agentId,
        model,
        provider,
        purpose: purpose || 'chat',
        promptTokens,
        completionTokens,
        totalTokens: totalTokens || (promptTokens + completionTokens),
        estimatedCost,
        durationMs
      });
    } catch (error) {
      // Non-blocking: never let cost tracking failures affect the main flow
      logger.error('CostTracker.recordUsage() failed', { error: error.message });
    }
  }

  /**
   * Get aggregated usage summary.
   * @param {Object} params
   * @param {Date} [params.from] - Start date
   * @param {Date} [params.to] - End date
   * @param {string} [params.groupBy] - 'model' | 'provider' | 'agent' | 'user' | 'day'
   * @param {string} [params.userId] - Filter by specific user
   * @returns {Promise<Object>}
   */
  async getUsageSummary({ from, to, groupBy = 'model', userId } = {}) {
    const MerlinUsage = this._getModel();

    const match = {};
    if (from || to) {
      match.timestamp = {};
      if (from) match.timestamp.$gte = new Date(from);
      if (to) match.timestamp.$lte = new Date(to);
    }
    if (userId) match.userId = userId;

    // Group key based on groupBy
    const groupKeys = {
      model: { model: '$model' },
      provider: { provider: '$provider' },
      agent: { agentId: '$agentId' },
      user: { userId: '$userId' },
      day: { day: { $dateToString: { format: '%Y-%m-%d', date: '$timestamp' } } }
    };

    const groupKey = groupKeys[groupBy] || groupKeys.model;

    const pipeline = [
      { $match: match },
      {
        $group: {
          _id: groupKey,
          totalTokens: { $sum: '$totalTokens' },
          promptTokens: { $sum: '$promptTokens' },
          completionTokens: { $sum: '$completionTokens' },
          totalCost: { $sum: '$estimatedCost' },
          requestCount: { $sum: 1 },
          avgDurationMs: { $avg: '$durationMs' }
        }
      },
      { $sort: { totalCost: -1 } }
    ];

    // Also get totals
    const totalsPipeline = [
      { $match: match },
      {
        $group: {
          _id: null,
          totalTokens: { $sum: '$totalTokens' },
          totalCost: { $sum: '$estimatedCost' },
          requestCount: { $sum: 1 },
          avgDurationMs: { $avg: '$durationMs' }
        }
      }
    ];

    const [breakdown, totals] = await Promise.all([
      MerlinUsage.aggregate(pipeline),
      MerlinUsage.aggregate(totalsPipeline)
    ]);

    return {
      totals: totals[0] || { totalTokens: 0, totalCost: 0, requestCount: 0, avgDurationMs: 0 },
      breakdown: breakdown.map(b => ({
        ...b._id,
        totalTokens: b.totalTokens,
        promptTokens: b.promptTokens,
        completionTokens: b.completionTokens,
        totalCost: Number(b.totalCost.toFixed(4)),
        requestCount: b.requestCount,
        avgDurationMs: Math.round(b.avgDurationMs)
      }))
    };
  }

  /**
   * Get cost breakdown for a specific conversation.
   * @param {string} conversationId
   * @returns {Promise<Object>}
   */
  async getConversationCost(conversationId) {
    const MerlinUsage = this._getModel();

    const pipeline = [
      { $match: { conversationId: require('mongoose').Types.ObjectId.createFromHexString(conversationId) } },
      {
        $group: {
          _id: { agentId: '$agentId', model: '$model' },
          totalTokens: { $sum: '$totalTokens' },
          totalCost: { $sum: '$estimatedCost' },
          requestCount: { $sum: 1 },
          avgDurationMs: { $avg: '$durationMs' }
        }
      },
      { $sort: { totalCost: -1 } }
    ];

    const totalsPipeline = [
      { $match: { conversationId: require('mongoose').Types.ObjectId.createFromHexString(conversationId) } },
      {
        $group: {
          _id: null,
          totalTokens: { $sum: '$totalTokens' },
          totalCost: { $sum: '$estimatedCost' },
          requestCount: { $sum: 1 }
        }
      }
    ];

    const [breakdown, totals] = await Promise.all([
      MerlinUsage.aggregate(pipeline),
      MerlinUsage.aggregate(totalsPipeline)
    ]);

    return {
      conversationId,
      totals: totals[0] || { totalTokens: 0, totalCost: 0, requestCount: 0 },
      breakdown: breakdown.map(b => ({
        agentId: b._id.agentId,
        model: b._id.model,
        totalTokens: b.totalTokens,
        totalCost: Number(b.totalCost.toFixed(4)),
        requestCount: b.requestCount,
        avgDurationMs: Math.round(b.avgDurationMs)
      }))
    };
  }
}

module.exports = new CostTracker();
