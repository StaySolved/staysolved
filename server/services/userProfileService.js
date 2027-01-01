// services/userProfileService.js
// Relationship Memory Service
//
// What Merlin notes about a person: the machines they ask about, and what they say about how
// they like answers. Nobody is rated. Each person sees their notes on their Profile and can
// clear them. Two things write here:
// 1. After a conversation: its count, and the machines it was about.
// 2. The observe_user tool, during one: a note about a strength, a gap or a mistake is refused.

const MerlinUserProfile = require('../models/MerlinUserProfile');
const { logger } = require('../utils/errorHandler');

// ─────────────────────────────────────────────────────────────────────
// Config
// ─────────────────────────────────────────────────────────────────────

const PROFILE_CACHE_TTL = 10 * 60 * 1000;  // 10 minutes (longer than context engine's 1hr — profiles change less often)
const LINE_AFFINITY_DECAY_DAYS = 90;  // Lines not discussed in 90 days decay to 'rare'

// ─────────────────────────────────────────────────────────────────────
// In-memory cache
// ─────────────────────────────────────────────────────────────────────
const profileCache = new Map();

class UserProfileService {

  // ──────────────────────────────────────────────────────────────────
  // GET PROFILE — Returns the full relationship profile for prompt injection
  // ──────────────────────────────────────────────────────────────────

  /**
   * Get (or create) the deep user profile.
   * Returns a formatted object ready for prompt injection.
   *
   * @param {string} userId - MongoDB ObjectId string
   * @returns {Promise<Object>} User profile
   */
  async getProfile(userId) {
    if (!userId) return null;
    const key = userId.toString();

    // Check cache
    const cached = profileCache.get(key);
    if (cached && Date.now() - cached.ts < PROFILE_CACHE_TTL) {
      return cached.profile;
    }

    try {
      let profile = await MerlinUserProfile.findOne({ userId }).lean();

      if (!profile) {
        // First interaction — create a blank profile
        profile = await this._createBlankProfile(userId);
      }

      // Cache it
      profileCache.set(key, { profile, ts: Date.now() });
      return profile;
    } catch (error) {
      logger.error('userProfileService.getProfile failed', { error: error.message, userId });
      return null;
    }
  }

  // ──────────────────────────────────────────────────────────────────
  // UPDATE AFTER CONVERSATION — Post-conversation profile enrichment
  // ──────────────────────────────────────────────────────────────────

  /**
   * Update the user profile after a conversation completes or at periodic intervals.
   * Analyzes the conversation to update expertise signals, line affinity, and stats.
   *
   * @param {string} userId
   * @param {Object} conversationData - Data from the conversation
   * @param {string[]} conversationData.focusedLines - Lines discussed
   * @param {Object[]} conversationData.activeTopics - Topics with status
   * @param {number} conversationData.messageCount - Messages in this conversation
   * @param {string[]} [conversationData.topicTypes] - Classified topic types
   */
  async updateAfterConversation(userId, conversationData) {
    if (!userId) return;

    try {
      let profile = await MerlinUserProfile.findOne({ userId });
      if (!profile) {
        profile = new MerlinUserProfile({ userId });
      }

      const { focusedLines = [], messageCount = 0, topicTypes = [] } = conversationData;

      // 1. Update interaction stats
      profile.interactionStats.totalConversations += 1;
      profile.interactionStats.totalMessages += messageCount;
      profile.interactionStats.avgMessagesPerConversation = Math.round(
        profile.interactionStats.totalMessages / profile.interactionStats.totalConversations
      );
      if (!profile.interactionStats.firstInteraction) {
        profile.interactionStats.firstInteraction = new Date();
      }
      profile.interactionStats.lastInteraction = new Date();

      // Update topic distribution
      for (const topicType of topicTypes) {
        const current = profile.interactionStats.topicDistribution.get(topicType) || 0;
        profile.interactionStats.topicDistribution.set(topicType, current + 1);
      }

      // 2. Update line affinity
      this._updateLineAffinity(profile, focusedLines);

      // 3. No skill levels: Merlin doesn't rate people. It keeps how
      // someone likes answers and which lines they work with, nothing about how good they are.

      // 4. Decay stale line affinities
      this._decayLineAffinity(profile);

      profile.lastProfileUpdate = new Date();
      await profile.save();

      // Invalidate cache
      profileCache.delete(userId.toString());

      logger.debug('userProfileService: Profile updated after conversation', {
        userId,
        totalConversations: profile.interactionStats.totalConversations,
        lineCount: profile.lineAffinity.length
      });
    } catch (error) {
      logger.error('userProfileService.updateAfterConversation failed', { error: error.message, userId });
    }
  }

  // ──────────────────────────────────────────────────────────────────
  // OBSERVE — Agent stores a note about the user during conversation
  // ──────────────────────────────────────────────────────────────────

  /**
   * Store an agent observation about a user.
   * Called via the observe_user tool when the CognitiveAgent notices
   * something about the person worth remembering.
   *
   * @param {string} userId
   * @param {Object} observation
   * @param {string} observation.note - The observation text
   * @param {string} [observation.context] - What prompted this
   * @param {string} [observation.domain] - Related domain
   * @param {string} [observation.type] - strength|gap|interest|misconception|preference
   */
  async addObservation(userId, observation) {
    if (!userId || !observation?.note) return { error: 'userId and note are required' };

    // Only what someone is interested in or prefers. Nothing that judges them: no strengths,
    // gaps or misconceptions
    if (!['interest', 'preference'].includes(observation.type)) return null;

    try {
      let profile = await MerlinUserProfile.findOne({ userId });
      if (!profile) {
        profile = new MerlinUserProfile({ userId });
      }

      // Add agent note
      profile.agentNotes.push({
        note: observation.note,
        context: observation.context || '',
        createdAt: new Date()
      });

      // If it's a typed observation, also add to knowledge observations
      if (observation.type && observation.domain) {
        profile.knowledgeObservations.push({
          observation: observation.note,
          domain: observation.domain,
          type: observation.type,
          observedAt: new Date()
        });

      }

      // Update communication style if it's a preference observation
      if (observation.type === 'preference') {
        this._updateCommunicationPreference(profile, observation.note);
      }

      profile.lastProfileUpdate = new Date();
      await profile.save();

      // Invalidate cache
      profileCache.delete(userId.toString());

      return {
        action: 'observation_stored',
        noteCount: profile.agentNotes.length,
        summary: observation.note.slice(0, 100)
      };
    } catch (error) {
      logger.error('userProfileService.addObservation failed', { error: error.message, userId });
      throw error;
    }
  }

  // ──────────────────────────────────────────────────────────────────
  // FORMAT FOR PROMPT — Build rich "who you're talking to" text
  // ──────────────────────────────────────────────────────────────────

  /**
   * Format the user profile as natural language for prompt injection.
   * Returns text that enhances the "Who You're Talking To" section.
   *
   * @param {string} userId
   * @returns {Promise<string|null>} Formatted profile text
   */
  async getProfileForPrompt(userId) {
    const profile = await this.getProfile(userId);
    if (!profile) return null;

    const parts = [];


    // Line affinity
    const activeLines = (profile.lineAffinity || [])
      .filter(m => m.relationship !== 'rare')
      .sort((a, b) => b.interactionCount - a.interactionCount)
      .slice(0, 8);
    if (activeLines.length > 0) {
      const lineLines = activeLines.map(m => {
        const label = m.relationship === 'assigned' ? `**${m.lineName}** (assigned)`
          : m.relationship === 'frequent' ? `${m.lineName} (frequent)`
          : m.lineName;
        return label;
      });
      parts.push(`Their machines: ${lineLines.join(', ')}`);
    }

    // Communication preferences (only if we've learned something beyond defaults)
    const style = profile.communicationStyle;
    if (style?.notes) {
      parts.push(`Communication style: ${style.notes}`);
    } else {
      const styleNotes = [];
      if (style?.preferredDepth === 'brief') styleNotes.push('prefers brief answers');
      if (style?.preferredDepth === 'detailed') styleNotes.push('likes detailed explanations');
      if (style?.prefersActionItems) styleNotes.push('likes action items');
      if (style?.prefersDataTables) styleNotes.push('likes data tables');
      if (style?.technicalComfort === 'prefers_technical') styleNotes.push('comfortable with technical jargon');
      if (style?.technicalComfort === 'avoids_jargon') styleNotes.push('prefers plain language');
      if (styleNotes.length > 0) parts.push(`Communication preferences: ${styleNotes.join(', ')}`);
    }

    // Recent knowledge observations (top 5 most recent)
    const recentObs = (profile.knowledgeObservations || [])
      .filter(o => o.type === 'interest' || o.type === 'preference')
      .sort((a, b) => new Date(b.observedAt) - new Date(a.observedAt))
      .slice(0, 5);
    if (recentObs.length > 0) {
      const obsLines = recentObs.map(o => {
        const typeLabel = o.type === 'strength' ? 'Strong in'
          : o.type === 'gap' ? 'Learning about'
          : o.type === 'interest' ? 'Interested in'
          : o.type === 'misconception' ? 'Possible misconception about'
          : 'Note';
        return `- ${typeLabel}: ${o.observation}`;
      });
      parts.push(`What you've noticed about them:\n${obsLines.join('\n')}`);
    }

    // Agent notes (top 3 most recent)
    const recentNotes = (profile.agentNotes || [])
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
      .slice(0, 3);
    if (recentNotes.length > 0) {
      const noteLines = recentNotes.map(n => `- ${n.note}`);
      parts.push(`Your notes about them:\n${noteLines.join('\n')}`);
    }

    // Interaction history summary
    const stats = profile.interactionStats;
    if (stats?.totalConversations > 0) {
      const tenure = stats.firstInteraction
        ? this._formatTenure(stats.firstInteraction)
        : 'unknown';
      parts.push(`Interaction history: ${stats.totalConversations} conversations over ${tenure}, avg ${stats.avgMessagesPerConversation} messages each`);
    }

    return parts.length > 0 ? parts.join('\n') : null;
  }

  // ──────────────────────────────────────────────────────────────────
  // PRIVATE HELPERS
  // ──────────────────────────────────────────────────────────────────

  async _createBlankProfile(userId) {
    try {
      const profile = new MerlinUserProfile({ userId });
      await profile.save();
      return profile.toObject();
    } catch (error) {
      // Handle duplicate key (race condition)
      if (error.code === 11000) {
        return MerlinUserProfile.findOne({ userId }).lean();
      }
      throw error;
    }
  }

  /**
   * Update line affinity based on lines discussed in a conversation.
   */
  _updateLineAffinity(profile, focusedLines) {
    for (const lineName of focusedLines) {
      const existing = profile.lineAffinity.find(
        m => m.lineName.toLowerCase() === lineName.toLowerCase()
      );

      if (existing) {
        existing.interactionCount += 1;
        existing.lastInteraction = new Date();
        // Upgrade relationship based on frequency
        if (existing.interactionCount >= 20) existing.relationship = 'assigned';
        else if (existing.interactionCount >= 8) existing.relationship = 'frequent';
        else if (existing.interactionCount >= 3) existing.relationship = 'occasional';
      } else {
        profile.lineAffinity.push({
          lineName,
          interactionCount: 1,
          lastInteraction: new Date(),
          relationship: 'occasional'
        });
      }
    }

    // Cap at 30 lines — trim rarely-used ones
    if (profile.lineAffinity.length > 30) {
      profile.lineAffinity = profile.lineAffinity
        .sort((a, b) => b.interactionCount - a.interactionCount)
        .slice(0, 30);
    }
  }

  /**
   * Decay line affinity for lines not discussed recently.
   */
  _decayLineAffinity(profile) {
    const now = Date.now();
    for (const line of profile.lineAffinity) {
      const daysSince = (now - new Date(line.lastInteraction).getTime()) / (1000 * 60 * 60 * 24);
      if (daysSince > LINE_AFFINITY_DECAY_DAYS && line.relationship !== 'assigned') {
        line.relationship = 'rare';
      }
    }
  }

  /**
   * Parse communication preference observations and update the style.
   */
  _updateCommunicationPreference(profile, note) {
    const lower = note.toLowerCase();

    if (lower.includes('brief') || lower.includes('short') || lower.includes('concise')) {
      profile.communicationStyle.preferredDepth = 'brief';
    } else if (lower.includes('detailed') || lower.includes('thorough') || lower.includes('in-depth')) {
      profile.communicationStyle.preferredDepth = 'detailed';
    }

    if (lower.includes('action item') || lower.includes('next step') || lower.includes('to-do')) {
      profile.communicationStyle.prefersActionItems = true;
    }

    if (lower.includes('table') || lower.includes('spreadsheet') || lower.includes('data')) {
      profile.communicationStyle.prefersDataTables = true;
    }

    if (lower.includes('technical') || lower.includes('jargon') || lower.includes('specific terms')) {
      profile.communicationStyle.technicalComfort = 'prefers_technical';
    } else if (lower.includes('simple') || lower.includes('plain') || lower.includes('no jargon')) {
      profile.communicationStyle.technicalComfort = 'avoids_jargon';
    }
  }

  /**
   * Format a date as tenure string.
   */
  _formatTenure(date) {
    const ms = Date.now() - new Date(date).getTime();
    const days = Math.floor(ms / (1000 * 60 * 60 * 24));
    if (days < 7) return `${days} days`;
    if (days < 30) return `${Math.floor(days / 7)} weeks`;
    if (days < 365) return `${Math.floor(days / 30)} months`;
    return `${Math.round(days / 365 * 10) / 10} years`;
  }
}

module.exports = new UserProfileService();
