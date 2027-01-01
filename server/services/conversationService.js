// services/conversationService.js
// Conversation persistence + rolling summarization.
// Manages conversation CRUD, message storage, and context window construction.

const MerlinConversation = require('../models/MerlinConversation');
const MerlinMessage = require('../models/MerlinMessage');
const { logger } = require('../utils/errorHandler');

// Thresholds for summarization
const SUMMARIZE_THRESHOLD = 8;    // Trigger summarization when unsummarized messages exceed this
const KEEP_RECENT = 4;            // Number of recent messages to keep unsummarized
const MAX_SUMMARY_LENGTH = 500;   // Max chars for running summary

class ConversationService {
  constructor() {
    // LLMRouter loaded lazily to avoid circular dependency at startup
    this._llmRouter = null;
  }

  _getRouter() {
    if (!this._llmRouter) {
      this._llmRouter = require('./llm').llmRouter;
    }
    return this._llmRouter;
  }

  // ──────────────────────────────────────────────────────────────────────
  // Conversation CRUD
  // ──────────────────────────────────────────────────────────────────────

  /**
   * Create a new conversation for a user.
   */
  async createConversation(userId) {
    const conversation = await MerlinConversation.create({
      userId,
      title: 'New Conversation',
      status: 'active'
    });

    logger.info('Conversation created', { conversationId: conversation._id, userId });
    return conversation;
  }

  /**
   * Get a conversation by ID, verifying ownership.
   */
  async getConversation(conversationId, userId) {
    return MerlinConversation.findOne({ _id: conversationId, userId });
  }

  /**
   * List a user's conversations, newest first.
   */
  async getUserConversations(userId, { limit = 30, offset = 0 } = {}) {
    const [conversations, total] = await Promise.all([
      MerlinConversation.find({ userId, status: 'active' })
        .sort({ lastMessageAt: -1 })
        .skip(offset)
        .limit(limit)
        .select('title status messageCount lastMessageAt totalTokens totalCost activeTopics focusedLines')
        .lean(),
      MerlinConversation.countDocuments({ userId, status: 'active' })
    ]);

    return { conversations, total };
  }

  /**
   * Archive (soft-delete) a conversation.
   */
  async archiveConversation(conversationId, userId) {
    const result = await MerlinConversation.findOneAndUpdate(
      { _id: conversationId, userId },
      { $set: { status: 'archived' } },
      { returnDocument: 'after' }
    );
    if (result) {
      logger.info('Conversation archived', { conversationId });
    }
    return result;
  }

  /**
   * Rename a conversation.
   */
  async renameConversation(conversationId, userId, title) {
    return MerlinConversation.findOneAndUpdate(
      { _id: conversationId, userId },
      { $set: { title } },
      { returnDocument: 'after' }
    );
  }

  // ──────────────────────────────────────────────────────────────────────
  // Message persistence
  // ──────────────────────────────────────────────────────────────────────

  /**
   * Add a message to a conversation.
   * Updates conversation counters and lastMessageAt.
   */
  async addMessage(conversationId, role, content, metadata = {}) {
    const message = await MerlinMessage.create({
      conversationId,
      role,
      content,
      agentMetadata: metadata.agentMetadata,
      toolResults: metadata.toolResults,
      proposals: metadata.proposals
    });

    // Update conversation stats
    const updateFields = {
      $inc: { messageCount: 1 },
      $set: { lastMessageAt: new Date() }
    };

    if (metadata.agentMetadata?.totalTokens) {
      updateFields.$inc.totalTokens = metadata.agentMetadata.totalTokens;
    }
    if (metadata.agentMetadata?.totalCost) {
      updateFields.$inc.totalCost = metadata.agentMetadata.totalCost;
    }

    await MerlinConversation.updateOne({ _id: conversationId }, updateFields);

    return message;
  }

  /**
   * Get paginated messages for a conversation (for UI history loading).
   */
  async getMessages(conversationId, { limit = 50, before } = {}) {
    const query = { conversationId };
    if (before) {
      query.createdAt = { $lt: new Date(before) };
    }

    return MerlinMessage.find(query)
      .sort({ createdAt: -1 })
      .limit(limit)
      .lean()
      .then(msgs => msgs.reverse()); // Return in chronological order
  }

  /**
   * Get recent unsummarized messages (for context window building).
   */
  async getRecentMessages(conversationId, limit = 20) {
    return MerlinMessage.find({
      conversationId,
      isSummarized: false
    })
      .sort({ createdAt: 1 })
      .limit(limit)
      .lean();
  }

  // ──────────────────────────────────────────────────────────────────────
  // Context window construction
  // ──────────────────────────────────────────────────────────────────────

  /**
   * Build the context window for an LLM call.
   * Returns the running summary + recent unsummarized messages.
   * This keeps token budget constant regardless of conversation length.
   */
  async buildContextWindow(conversationId) {
    const conversation = await MerlinConversation.findById(conversationId)
      .select('runningSummary activeTopics focusedLines')
      .lean();

    if (!conversation) {
      return { runningSummary: '', recentMessages: [], activeTopics: [], focusedLines: [] };
    }

    const recentMessages = await this.getRecentMessages(conversationId);

    return {
      runningSummary: conversation.runningSummary || '',
      recentMessages,
      activeTopics: conversation.activeTopics || [],
      focusedLines: conversation.focusedLines || []
    };
  }

  // ──────────────────────────────────────────────────────────────────────
  // Summarization
  // ──────────────────────────────────────────────────────────────────────

  /**
   * Check if summarization is needed, and run it if so.
   * Trigger: >SUMMARIZE_THRESHOLD unsummarized messages.
   *
   * Strategy:
   * 1. Count unsummarized messages
   * 2. If over threshold, send current summary + unsummarized messages to LLM
   * 3. LLM produces updated summary, activeTopics, focusedLines
   * 4. Mark all but last KEEP_RECENT messages as summarized
   * 5. Update conversation with new summary/topics
   */
  async summarizeIfNeeded(conversationId) {
    try {
      const unsummarizedCount = await MerlinMessage.countDocuments({
        conversationId,
        isSummarized: false
      });

      if (unsummarizedCount <= SUMMARIZE_THRESHOLD) return;

      const conversation = await MerlinConversation.findById(conversationId).lean();
      if (!conversation) return;

      const unsummarized = await MerlinMessage.find({
        conversationId,
        isSummarized: false
      })
        .sort({ createdAt: 1 })
        .lean();

      // Build summarization input
      const messagesText = unsummarized
        .map(m => `[${m.role}]: ${m.content.slice(0, 400)}`)
        .join('\n');

      const prompt = `You are summarizing a manufacturing facility AI chat conversation.

${conversation.runningSummary ? `PREVIOUS SUMMARY:\n${conversation.runningSummary}\n` : ''}
NEW MESSAGES TO INCORPORATE:
${messagesText}

Produce a JSON response with:
1. "summary": An updated conversation summary (max ${MAX_SUMMARY_LENGTH} chars). Include key topics discussed, problems being investigated, data requested, and any resolutions or pending actions.
2. "activeTopics": Array of { "topic": "short description", "status": "investigating"|"resolved"|"monitoring" } for ongoing work items.
3. "focusedLines": Array of machine names/IDs mentioned as focus areas.

Respond ONLY in JSON.`;

      const { MODEL_ASSIGNMENTS } = require('./llm/modelConfig');

      const llmResponse = await this._getRouter().chat({
        model: MODEL_ASSIGNMENTS.context_summary,
        messages: [
          { role: 'system', content: 'You summarize manufacturing AI chat conversations into concise context. Output valid JSON only.' },
          { role: 'user', content: prompt }
        ],
        temperature: 0.2,
        maxTokens: 400,
        responseFormat: { type: 'json_object' },
        purpose: 'summarization'
      });

      let parsed;
      try {
        // Strip markdown fences if LLM wraps JSON in ```json ... ```
        let raw = (llmResponse.content || '').trim();
        raw = raw.replace(/^```(?:json)?\s*\n?/i, '').replace(/\n?```\s*$/,'');
        parsed = JSON.parse(raw);
      } catch (e) {
        logger.error('Failed to parse summarization response', { conversationId, error: e.message });
        return;
      }

      // Mark all but the last KEEP_RECENT messages as summarized
      const messagesToSummarize = unsummarized.slice(0, -KEEP_RECENT);
      if (messagesToSummarize.length > 0) {
        const idsToMark = messagesToSummarize.map(m => m._id);
        await MerlinMessage.updateMany(
          { _id: { $in: idsToMark } },
          { $set: { isSummarized: true } }
        );
      }

      // Update conversation with new summary and topics
      const updateData = {
        runningSummary: (parsed.summary || '').slice(0, MAX_SUMMARY_LENGTH)
      };

      if (Array.isArray(parsed.activeTopics)) {
        updateData.activeTopics = parsed.activeTopics.slice(0, 10).map(t => ({
          topic: t.topic,
          status: ['investigating', 'resolved', 'monitoring'].includes(t.status)
            ? t.status : 'investigating',
          lastUpdated: new Date()
        }));
      }

      if (Array.isArray(parsed.focusedLines)) {
        updateData.focusedLines = parsed.focusedLines.slice(0, 10);
      }

      await MerlinConversation.updateOne(
        { _id: conversationId },
        { $set: updateData }
      );

      logger.info('Conversation summarized', {
        conversationId,
        summarizedMessages: messagesToSummarize.length,
        summaryLength: updateData.runningSummary.length,
        topicCount: updateData.activeTopics?.length || 0
      });
    } catch (error) {
      // Non-blocking — summarization failure shouldn't break chat
      logger.error('Summarization failed', { conversationId, error: error.message });
    }
  }

  // ──────────────────────────────────────────────────────────────────────
  // Auto-title generation
  // ──────────────────────────────────────────────────────────────────────

  /**
   * Generate a title from the first user message.
   * Called after the first message in a conversation.
   */
  async generateTitle(conversationId) {
    try {
      const firstMessage = await MerlinMessage.findOne({
        conversationId,
        role: 'user'
      })
        .sort({ createdAt: 1 })
        .lean();

      if (!firstMessage) return;

      const { MODEL_ASSIGNMENTS } = require('./llm/modelConfig');

      const llmResponse = await this._getRouter().chat({
        model: MODEL_ASSIGNMENTS.context_summary,
        messages: [
          {
            role: 'system',
            content: 'Generate a concise title (3-7 words) for a manufacturing AI chat conversation based on the first user message. Respond with ONLY the title text, no quotes or punctuation.'
          },
          { role: 'user', content: firstMessage.content.slice(0, 200) }
        ],
        temperature: 0.3,
        maxTokens: 30,
        purpose: 'summarization'
      });

      const title = (llmResponse.content || '').trim().slice(0, 100);
      if (title) {
        await MerlinConversation.updateOne(
          { _id: conversationId },
          { $set: { title } }
        );
      }
    } catch (error) {
      // Non-blocking — title generation failure is cosmetic
      logger.warn('Title generation failed', { conversationId, error: error.message });
    }
  }

  // ──────────────────────────────────────────────────────────────────────
  // Cross-session context: what this person discussed in earlier conversations
  // ──────────────────────────────────────────────────────────────────────

  /**
   * Get user's recent conversation context for cross-session awareness.
   * Returns summaries and active topics from last N conversations.
   */
  async getUserContext(userId, maxConversations = 5) {
    const recentConversations = await MerlinConversation.find({
      userId,
      status: 'active',
      runningSummary: { $ne: '' }
    })
      .sort({ lastMessageAt: -1 })
      .limit(maxConversations)
      .select('title runningSummary activeTopics focusedLines lastMessageAt')
      .lean();

    return {
      conversations: recentConversations.map(c => ({
        title: c.title,
        summary: c.runningSummary,
        activeTopics: c.activeTopics,
        focusedLines: c.focusedLines,
        lastActive: c.lastMessageAt
      })),
      // Aggregate all active topics across conversations
      allActiveTopics: recentConversations
        .flatMap(c => (c.activeTopics || []).filter(t => t.status !== 'resolved'))
        .slice(0, 15),
      // Aggregate all focused lines
      allFocusedLines: [...new Set(
        recentConversations.flatMap(c => c.focusedLines || [])
      )]
    };
  }
}

module.exports = new ConversationService();
