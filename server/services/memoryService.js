// services/memoryService.js
// Episodic Memory Service
//
// Handles writing, recalling, and injecting memories for the CognitiveAgent.
// Memories are semantically embedded so they can be recalled by similarity,
// not just keyword matching — like how a human remembers related experiences.

const MerlinMemory = require('../models/MerlinMemory');
const { logger } = require('../utils/errorHandler');

// Config
const VECTOR_INDEX_NAME = 'memory_vector_index';
const MIN_SIMILARITY_SCORE = 0.50;  // Lower than docs (0.55) — memories are more loosely associated
const RECALL_TOP_K = 5;
const CANDIDATE_MULTIPLIER = 10;
const MAX_MEMORIES_IN_PROMPT = 3;   // Don't overwhelm the context
const DUPLICATE_SIMILARITY_THRESHOLD = 0.92; // Above this = too similar, update instead of create

class MemoryService {
  constructor() {
    this._embeddingService = null;
  }

  _getEmbeddingService() {
    if (!this._embeddingService) {
      this._embeddingService = require('./embeddingService');
    }
    return this._embeddingService;
  }

  // ────────────────────────────────────────────────────────────────
  // WRITE — Store a new memory
  // ────────────────────────────────────────────────────────────────

  /**
   * Store a new memory with semantic embedding.
   * Checks for near-duplicates first — if a very similar memory exists,
   * updates it instead of creating a duplicate.
   *
   * @param {Object} params
   * @param {string} params.type - 'event' | 'pattern' | 'learning' | 'observation'
   * @param {string} params.content - The memory text
   * @param {string} [params.summary] - Short summary
   * @param {Object} [params.context] - Context (lines, toolings, topic, etc.)
   * @param {number} [params.importance] - 1-5 (default 3)
   * @param {string} [params.source] - Who created this memory
   * @param {number} [params.ttlDays] - Optional expiry in days (null = never)
   * @returns {Promise<Object>} The created/updated memory
   */
  async remember(params) {
    const { type, content, summary, context = {}, importance = 3, source = 'cognitive_agent', ttlDays = null } = params;

    try {
      // Generate embedding for the memory content
      const embeddingService = this._getEmbeddingService();
      const embedding = await embeddingService.generateEmbedding(content);

      if (!embedding) {
        logger.warn('memoryService.remember: Failed to generate embedding, storing without vector');
      }

      // Check for near-duplicate memories
      if (embedding) {
        const duplicate = await this._findDuplicate(embedding, content);
        if (duplicate) {
          // Update existing memory instead of creating duplicate
          duplicate.content = content;
          if (summary) duplicate.summary = summary;
          duplicate.importance = Math.max(duplicate.importance, importance); // Keep higher importance
          duplicate.accessCount += 1;
          duplicate.lastAccessedAt = new Date();
          if (embedding) duplicate.embedding = embedding;
          await duplicate.save();

          logger.debug('memoryService: Updated existing memory (near-duplicate)', {
            memoryId: duplicate._id,
            type: duplicate.type
          });

          return { action: 'updated', memory: this._sanitize(duplicate) };
        }
      }

      // Create new memory
      const memory = new MerlinMemory({
        type,
        content,
        summary: summary || content.slice(0, 200),
        context,
        importance,
        source,
        embedding: embedding || [],
        expiresAt: ttlDays ? new Date(Date.now() + ttlDays * 24 * 60 * 60 * 1000) : null
      });

      await memory.save();

      logger.debug('memoryService: New memory stored', {
        memoryId: memory._id,
        type,
        topic: context.topic,
        lines: context.lines
      });

      return { action: 'created', memory: this._sanitize(memory) };
    } catch (error) {
      logger.error('memoryService.remember failed', { error: error.message, type, content: content?.slice(0, 100) });
      throw error;
    }
  }

  // ────────────────────────────────────────────────────────────────
  // RECALL — Search memories by semantic similarity
  // ────────────────────────────────────────────────────────────────

  /**
   * Recall memories relevant to a query using semantic search.
   *
   * @param {string} query - The search query (will be embedded)
   * @param {Object} [options]
   * @param {number} [options.topK] - Max results (default 5)
   * @param {string[]} [options.lines] - Filter by line names
   * @param {string} [options.topic] - Filter by topic
   * @param {string} [options.type] - Filter by memory type
   * @returns {Promise<Array>} Recalled memories sorted by relevance
   */
  async recall(query, options = {}) {
    const { topK = RECALL_TOP_K, lines, topic, type } = options;

    try {
      const embeddingService = this._getEmbeddingService();
      const queryEmbedding = await embeddingService.generateEmbedding(query);

      // Nothing makes embeddings (no OpenAI key): match words instead
      if (!queryEmbedding) return this._fallbackTextSearch(query, topK, { lines, topic, type });

      // Build vector search filter
      const filter = { deletedAt: null };
      if (lines?.length > 0) {
        filter['context.lines'] = { $in: lines };
      }
      if (topic) {
        filter['context.topic'] = topic;
      }

      // Try vector search first
      let results;
      try {
        results = await MerlinMemory.aggregate([
          {
            $vectorSearch: {
              index: VECTOR_INDEX_NAME,
              path: 'embedding',
              queryVector: queryEmbedding,
              numCandidates: topK * CANDIDATE_MULTIPLIER,
              limit: topK,
              filter
            }
          },
          {
            $project: {
              content: 1,
              summary: 1,
              type: 1,
              context: 1,
              importance: 1,
              accessCount: 1,
              createdAt: 1,
              lastAccessedAt: 1,
              score: { $meta: 'vectorSearchScore' }
            }
          }
        ]);
      } catch (vectorError) {
        // No vector search on this database (any MongoDB but Atlas), or no index yet: by words
        if (/\$vectorSearch/.test(vectorError.message || '') || vectorError.codeName === 'InvalidPipelineOperator' || vectorError.code === 40324) {
          results = await this._fallbackTextSearch(query, topK, { lines, topic, type });
        } else {
          throw vectorError;
        }
      }

      // Filter by minimum similarity
      results = results.filter(r => !r.score || r.score >= MIN_SIMILARITY_SCORE);

      // Filter by type if specified (post-filter since vector search filter fields are limited)
      if (type) {
        results = results.filter(r => r.type === type);
      }

      // Record access on recalled memories (fire-and-forget)
      if (results.length > 0) {
        const ids = results.map(r => r._id);
        MerlinMemory.updateMany(
          { _id: { $in: ids } },
          { $inc: { accessCount: 1 }, $set: { lastAccessedAt: new Date() } }
        ).catch(err => logger.error('Failed to update memory access counts', { error: err.message }));
      }

      return results;
    } catch (error) {
      logger.error('memoryService.recall failed', { error: error.message, query: query?.slice(0, 100) });
      return [];
    }
  }

  // ────────────────────────────────────────────────────────────────
  // INJECT — Get relevant memories for a conversation prompt
  // ────────────────────────────────────────────────────────────────

  /**
   * Get memories relevant to the current conversation context.
   * Used by the CognitiveAgent to inject into its system prompt.
   * Lightweight — returns formatted text, not raw objects.
   *
   * @param {string} userMessage - The current user message
   * @param {Object} [context] - Conversation context
   * @param {string[]} [context.focusedLines] - Lines in current conversation
   * @param {string[]} [context.activeTopics] - Active conversation topics
   * @returns {Promise<string|null>} Formatted memory text for prompt injection, or null
   */
  async getRelevantMemories(userMessage, context = {}) {
    try {
      // Build a query that combines the user message with conversation context
      let query = userMessage;
      if (context.focusedLines?.length > 0) {
        query += ` (lines: ${context.focusedLines.join(', ')})`;
      }

      const memories = await this.recall(query, {
        topK: MAX_MEMORIES_IN_PROMPT + 2,  // Fetch a few extra, trim after scoring
        lines: context.focusedLines
      });

      if (memories.length === 0) return null;

      // Take top N by score
      const topMemories = memories.slice(0, MAX_MEMORIES_IN_PROMPT);

      // Format as natural language for prompt injection
      const lines = topMemories.map(m => {
        const age = this._formatAge(m.createdAt);
        const typeLabel = m.type === 'pattern' ? 'Pattern noticed'
          : m.type === 'learning' ? 'Learned'
          : m.type === 'event' ? 'Notable event'
          : 'Observed';
        return `- **${typeLabel}** (${age}): ${m.content}`;
      });

      return `## Relevant Memories\nThings you've noticed or learned from past conversations that may be relevant:\n${lines.join('\n')}`;
    } catch (error) {
      logger.error('memoryService.getRelevantMemories failed', { error: error.message });
      return null;
    }
  }

  // ────────────────────────────────────────────────────────────────
  // HELPERS
  // ────────────────────────────────────────────────────────────────

  /**
   * Check for near-duplicate memories using vector similarity.
   * Returns the existing memory if one is very similar, null otherwise.
   */
  async _findDuplicate(embedding, _content) {
    try {
      const results = await MerlinMemory.aggregate([
        {
          $vectorSearch: {
            index: VECTOR_INDEX_NAME,
            path: 'embedding',
            queryVector: embedding,
            numCandidates: 20,
            limit: 3,
            filter: { deletedAt: null }
          }
        },
        {
          $project: {
            content: 1,
            summary: 1,
            type: 1,
            context: 1,
            importance: 1,
            accessCount: 1,
            score: { $meta: 'vectorSearchScore' }
          }
        }
      ]);

      // Check if any result is above the duplicate threshold
      const duplicate = results.find(r => r.score >= DUPLICATE_SIMILARITY_THRESHOLD);
      if (duplicate) {
        return await MerlinMemory.findById(duplicate._id).select('+embedding');
      }

      return null;
    } catch {
      // Vector index may not exist — skip dedup check
      return null;
    }
  }

  /**
   * Memories that share the most words with the query, for databases without Atlas Vector
   * Search and installs where nothing makes embeddings (the same matching as similar issues).
   */
  async _fallbackTextSearch(query, topK, filters = {}) {
    const { anyWord, rankByWords } = require('../utils/textSearch');
    const condition = anyWord(['content', 'summary'], query);
    if (!condition) return [];
    const filter = { deletedAt: null, ...condition };
    if (filters.lines?.length > 0) {
      filter['context.lines'] = { $in: filters.lines };
    }
    if (filters.topic) {
      filter['context.topic'] = filters.topic;
    }
    if (filters.type) {
      filter.type = filters.type;
    }

    const memories = await MerlinMemory.find(filter)
      .sort({ importance: -1, createdAt: -1 })
      .limit(topK * 20)
      .lean();

    // A fixed score: word matches have no similarity measure, and this clears MIN_SIMILARITY_SCORE
    return rankByWords(memories, query, m => `${m.summary || ''} ${m.content}`, topK)
      .map(m => ({ ...m, score: 0.6 }));
  }

  /**
   * Format a date as a human-readable age string.
   */
  _formatAge(date) {
    if (!date) return 'unknown';
    const ms = Date.now() - new Date(date).getTime();
    const minutes = Math.floor(ms / 60000);
    if (minutes < 60) return `${minutes}m ago`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours}h ago`;
    const days = Math.floor(hours / 24);
    if (days < 7) return `${days}d ago`;
    const weeks = Math.floor(days / 7);
    if (weeks < 4) return `${weeks}w ago`;
    const months = Math.floor(days / 30);
    return `${months}mo ago`;
  }

  /**
   * Strip embedding from memory for safe serialization.
   */
  _sanitize(memory) {
    const obj = memory.toObject ? memory.toObject() : { ...memory };
    delete obj.embedding;
    return obj;
  }
}

module.exports = new MemoryService();
