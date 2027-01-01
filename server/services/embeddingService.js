// server/services/embeddingService.js
// Standalone service for embeddings + MongoDB Atlas Vector Search.
// Used by: aiService.js (vector search), Issue post-save hook, backfill script.
// Routes through LLMRouter for provider-agnostic embedding calls + cost tracking.

const { logger } = require('../utils/errorHandler');
const { EMBEDDING_CONFIG } = require('../config/aiChatConstants');

class EmbeddingService {
  constructor() {
    // LLMRouter loaded lazily to avoid circular dependency at startup
    this._llmRouter = null;
  }

  /**
   * Get LLMRouter instance (lazy-loaded to avoid circular imports at module init time).
   */
  _getRouter() {
    if (!this._llmRouter) {
      this._llmRouter = require('./llm').llmRouter;
    }
    return this._llmRouter;
  }

  // ──────────────────────────────────────────────────────────────────────
  // Text preparation
  // ──────────────────────────────────────────────────────────────────────

  /**
   * Build a single text string from an issue document for embedding.
   * Combines the fields that carry the most semantic meaning.
   * Keeps it short — avg issue is ~110 chars, well within token limits.
   */
  buildIssueText(issue) {
    const parts = [];

    if (issue.description) parts.push(issue.description);
    if (issue.additionalComments) parts.push(issue.additionalComments);

    if (issue.resolution) {
      if (issue.resolution.rootCause) {
        parts.push(`Root cause: ${issue.resolution.rootCause.replace(/_/g, ' ')}`);
      }
      if (issue.resolution.actionsTaken?.length) {
        parts.push(`Actions: ${issue.resolution.actionsTaken.map(a => a.replace(/_/g, ' ')).join(', ')}`);
      }
      if (issue.resolution.additionalComments) {
        parts.push(issue.resolution.additionalComments);
      }
    }

    // Include work note text (limit to first 3 for token budget)
    if (issue.workNotes?.length) {
      const noteTexts = issue.workNotes
        .filter(n => n.text && !n.isSystemGenerated)
        .slice(0, 3)
        .map(n => n.text);
      if (noteTexts.length) parts.push(noteTexts.join(' '));
    }

    return parts.join(' | ').slice(0, EMBEDDING_CONFIG.MAX_TEXT_LENGTH);
  }

  // ──────────────────────────────────────────────────────────────────────
  // OpenAI Embeddings API
  // ──────────────────────────────────────────────────────────────────────

  /**
   * True when an AI provider that makes embeddings has a key. Only OpenAI does today, so
   * with only an Anthropic or Google key (or none, or on the demo) nothing is embedded
   * and similar issues, knowledge and memories are found by matching words.
   */
  /** False while Merlin is switched off in Plant Settings: then nothing is sent to an AI provider */
  aiAllowed() {
    return require('./plantSettingsService').isModuleOn('merlin');
  }

  canEmbed() {
    const router = this._getRouter();
    // OpenAI, or the plant's own AI server when it names an embedding model
    return router.hasProvider('openai') || (router.hasProvider('local') && !!EMBEDDING_CONFIG.MODEL);
  }

  /**
   * A vector of the wrong size would poison the vector index, so it is dropped, with one
   * clear line in the log: the usual cause is AI_EMBEDDING_DIMENSIONS not matching the model.
   */
  _checked(vector) {
    if (!Array.isArray(vector) || vector.length === EMBEDDING_CONFIG.DIMENSIONS) return vector;
    if (!this._warnedSize) {
      this._warnedSize = true;
      logger.error(`Embedding size mismatch: ${EMBEDDING_CONFIG.MODEL} returns ${vector.length} numbers but AI_EMBEDDING_DIMENSIONS is ${EMBEDDING_CONFIG.DIMENSIONS}. Set AI_EMBEDDING_DIMENSIONS=${vector.length} and create the vector indexes again. Searches match words until then.`);
    }
    return null;
  }

  /**
   * Generate a single embedding vector for a text string (null when nothing can embed).
   * Returns array of floats (1536 dimensions for text-embedding-3-small).
   */
  async generateEmbedding(text) {
    if (!text || text.trim().length === 0 || !this.canEmbed()) return null;

    return this._checked(await this._getRouter().embed(text.trim(), {
      model: EMBEDDING_CONFIG.MODEL,
      dimensions: EMBEDDING_CONFIG.DIMENSIONS
    }));
  }

  /**
   * Generate embeddings for multiple texts in a single API call (batch).
   * OpenAI supports up to 2048 inputs per call.
   * Returns array of embedding vectors in the same order as inputs.
   */
  async generateEmbeddingsBatch(texts) {
    if (!texts?.length || !this.canEmbed()) return [];

    const validTexts = texts.map(t => (t || '').trim()).filter(Boolean);
    if (validTexts.length === 0) return [];

    const vectors = await this._getRouter().embedBatch(validTexts, {
      model: EMBEDDING_CONFIG.MODEL,
      dimensions: EMBEDDING_CONFIG.DIMENSIONS
    });
    return vectors.some(vector => this._checked(vector) === null) ? [] : vectors;
  }

  // ──────────────────────────────────────────────────────────────────────
  // Issue embedding helpers
  // ──────────────────────────────────────────────────────────────────────

  /**
   * Generate and store embedding for a single issue.
   * Non-blocking — errors are logged but never thrown to caller.
   */
  async embedIssue(issue) {
    try {
      const IssueEmbedding = require('../models/IssueEmbedding');
      // Reopened or deferred: its embedding (if any) stops matching the resolved filter
      if (issue.status !== 'resolved') {
        await IssueEmbedding.updateOne({ issue: issue._id }, { $set: { status: issue.status } });
        return null;
      }
      // Only where vector search can use it, and only when the text changed
      if (!this.canEmbed() || !(await this.aiAllowed()) || !(await this.vectorSearchAvailable())) return null;
      const text = this.buildIssueText(issue);
      if (!text) return null;
      const textHash = require('crypto').createHash('sha256').update(text).digest('hex');
      const existing = await IssueEmbedding.findOne({ issue: issue._id }).select('textHash').lean();
      if (existing?.textHash === textHash) {
        await IssueEmbedding.updateOne({ issue: issue._id }, { $set: { status: 'resolved' } });
        return null;
      }

      const embedding = await this.generateEmbedding(text);
      if (!embedding) return null;
      await IssueEmbedding.updateOne(
        { issue: issue._id },
        { $set: { embedding, textHash, status: 'resolved' } },
        { upsert: true }
      );
      return embedding;
    } catch (error) {
      logger.error('Failed to embed issue', {
        issueId: issue._id?.toString(),
        error: error.message
      });
      return null;
    }
  }

  /**
   * Whether this database has Atlas Vector Search (asked once: listing search indexes fails
   * on plain MongoDB). Embeddings aren't made or stored without it.
   */
  async vectorSearchAvailable() {
    if (this._vectorSearchMissing) return false;
    if (this._vectorSearchKnown) return true;
    try {
      await require('../models/IssueEmbedding').listSearchIndexes();
      this._vectorSearchKnown = true;
      return true;
    } catch (error) {
      this._vectorSearchMissing = true;
      logger.info('Atlas Vector Search is not available on this database; issues are not embedded', { error: error.message });
      return false;
    }
  }

  // ──────────────────────────────────────────────────────────────────────
  // Atlas Vector Search
  // ──────────────────────────────────────────────────────────────────────

  /**
   * Search for semantically similar resolved issues using Atlas Vector Search.
   * Falls back to keyword search if vector search fails or returns nothing.
   *
   * @param {string} query - User's natural language question
   * @param {number} topK - Number of results to return
   * @param {Object} [options]
   * @param {boolean} [options.wordFallback=true] - false returns [] where vector search can't
   *   run, for callers with a better fallback of their own (Merlin's search_everything)
   * @returns {Array} - Matched issue documents with similarity scores
   */
  async searchSimilarIssues(query, topK = EMBEDDING_CONFIG.SEARCH_TOP_K, { wordFallback = true } = {}) {
    const byWords = () => (wordFallback ? this._wordSearchIssues(query, topK) : []);
    if (this._vectorSearchMissing || !this.canEmbed() || !(await this.aiAllowed())) return byWords();
    try {
      const queryEmbedding = await this.generateEmbedding(query);
      if (!queryEmbedding) return [];

      // The nearest embeddings (their own collection), then their issues
      const IssueEmbedding = require('../models/IssueEmbedding');
      const nearest = await IssueEmbedding.aggregate([
        {
          $vectorSearch: {
            index: EMBEDDING_CONFIG.INDEX_NAME,
            path: 'embedding',
            queryVector: queryEmbedding,
            numCandidates: topK * EMBEDDING_CONFIG.CANDIDATE_MULTIPLIER,
            limit: topK,
            filter: { status: 'resolved' }
          }
        },
        { $project: { issue: 1, score: { $meta: 'vectorSearchScore' } } }
      ]);
      const Issue = require('../models/Issue');
      const issues = await Issue.find({ _id: { $in: nearest.map(n => n.issue) }, status: 'resolved' })
        .select('description additionalComments status line resolution createdAt resolvedAt resolvedBy workNotes')
        .populate('line', 'name')
        .populate('resolvedBy', 'name')
        .lean();
      const byId = new Map(issues.map(i => [String(i._id), i]));
      const results = nearest
        .filter(n => byId.has(String(n.issue)))
        .map((n) => {
          const issue = byId.get(String(n.issue));
          return {
            ...issue,
            line: issue.line ? { _id: issue.line._id, lineName: issue.line.name } : null,
            resolvedBy: (issue.resolvedBy || []).map(u => ({ _id: u._id, name: u.name })),
            workNotes: (issue.workNotes || []).slice(0, 3),
            score: n.score
          };
        });

      return results;
    } catch (error) {
      if (this._noVectorSearch(error)) return byWords();
      logger.error('Vector search failed', { error: error.message });
      return [];
    }
  }

  // ──────────────────────────────────────────────────────────────────────
  // Without Atlas Vector Search (plain MongoDB): word matching
  // ──────────────────────────────────────────────────────────────────────

  /** True (and remembered) when the database has no $vectorSearch, as on plain MongoDB */
  _noVectorSearch(error) {
    if (!/\$vectorSearch/.test(error?.message || '')) return false;
    if (!this._vectorSearchMissing) {
      logger.info('Atlas Vector Search is not available on this database; similar issues and knowledge use word matching');
    }
    this._vectorSearchMissing = true;
    return true;
  }

  /** Resolved issues that share the most words with the query, shaped like the vector results */
  async _wordSearchIssues(query, topK) {
    const { anyWord, rankByWords } = require('../utils/textSearch');
    const condition = anyWord(['description', 'additionalComments'], query);
    if (!condition) return [];
    const Issue = require('../models/Issue');
    const candidates = await Issue.find({ status: 'resolved', ...condition })
      .select('description additionalComments status line resolution createdAt resolvedAt resolvedBy workNotes')
      .populate('line', 'name')
      .populate('resolvedBy', 'name')
      .sort({ resolvedAt: -1 })
      .limit(topK * 20)
      .lean();
    return rankByWords(candidates, query, i => `${i.description} ${i.additionalComments || ''}`, topK)
      .map(i => ({ ...i, workNotes: (i.workNotes || []).slice(0, 3) }));
  }

  /** Knowledge chunks that share the most words with the query */
  async _wordSearchKnowledge(query, topK, filters) {
    const { anyWord, rankByWords } = require('../utils/textSearch');
    const condition = anyWord(['text', 'sourceTitle'], query);
    if (!condition) return [];
    const KnowledgeChunk = require('../models/KnowledgeChunk');
    const candidates = await KnowledgeChunk.find({
      deletedAt: null, ...(filters.category && { sourceCategory: filters.category }), ...condition
    }).select('-embedding').limit(topK * 20).lean();
    return this.getAdjacentChunks(rankByWords(candidates, query, c => `${c.sourceTitle || ''} ${c.text}`, topK));
  }

  // ──────────────────────────────────────────────────────────────────────
  // Knowledge Base Vector Search
  // ──────────────────────────────────────────────────────────────────────

  /**
   * Search for semantically similar knowledge chunks using Atlas Vector Search.
   * Searches the KnowledgeChunk collection (separate from issues).
   *
   * @param {string} query - User's natural language question
   * @param {number} topK - Number of results to return
   * @param {Object} [filters] - Optional pre-filters applied inside $vectorSearch
   * @param {string} [filters.category] - Filter by sourceCategory
   * @param {string} [filters.assetNamePattern] - Regex-safe pattern string for assetName
   * @returns {Array} - Matched chunks with similarity scores and source metadata
   */
  async searchKnowledge(query, topK = 5, filters = {}) {
    if (this._vectorSearchMissing || !this.canEmbed() || !(await this.aiAllowed())) return this._wordSearchKnowledge(query, topK, filters);
    try {
      const { KNOWLEDGE_CONFIG } = require('../config/aiChatConstants');
      const queryEmbedding = await this.generateEmbedding(query);
      if (!queryEmbedding) return [];

      // Build $vectorSearch filter — category and asset name are pre-filtered
      const vectorFilter = { deletedAt: null };
      if (filters.category) {
        vectorFilter.sourceCategory = filters.category;
      }

      const KnowledgeChunk = require('../models/KnowledgeChunk');
      const results = await KnowledgeChunk.aggregate([
        {
          $vectorSearch: {
            index: KNOWLEDGE_CONFIG.INDEX_NAME,
            path: 'embedding',
            queryVector: queryEmbedding,
            numCandidates: topK * KNOWLEDGE_CONFIG.CANDIDATE_MULTIPLIER,
            limit: topK,
            filter: vectorFilter
          }
        },
        {
          $project: {
            text: 1,
            sourceTitle: 1,
            sourceCategory: 1,
            assetName: 1,
            assetPath: 1,
            linkedAssets: 1,
            linkedAssetNames: 1,
            chunkIndex: 1,
            totalChunks: 1,
            document: 1,
            pageNumber: 1,
            pageNumbers: 1,
            chunkType: 1,
            tableData: 1,
            score: { $meta: 'vectorSearchScore' }
          }
        }
      ]);

      // Post-filter: discard chunks below minimum similarity score
      const minScore = KNOWLEDGE_CONFIG.MIN_SIMILARITY_SCORE || 0;
      const filtered = minScore > 0
        ? results.filter(chunk => chunk.score >= minScore)
        : results;

      // Post-filter: if assetNamePattern provided, prioritize asset-matched chunks
      // Atlas $vectorSearch filter only supports equality, not regex, so we post-filter
      let assetFiltered = filtered;
      if (filters.assetNamePattern) {
        const escapedPattern = filters.assetNamePattern.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const assetPattern = new RegExp(escapedPattern, 'i');
        const matched = filtered.filter(chunk => {
          if (chunk.assetName && assetPattern.test(chunk.assetName)) return true;
          if (chunk.linkedAssetNames?.some(name => assetPattern.test(name))) return true;
          return false;
        });
        // Only use asset-filtered results if we found any; otherwise fall back to all
        if (matched.length > 0) {
          assetFiltered = matched;
        }
      }

      // Expand with adjacent chunks for context continuity
      return this.getAdjacentChunks(assetFiltered);
    } catch (error) {
      if (this._noVectorSearch(error)) return this._wordSearchKnowledge(query, topK, filters);
      logger.error('Knowledge search failed', { error: error.message });
      return [];
    }
  }

  /**
   * Fetch adjacent chunks from the same document to provide reading continuity.
   * If chunk 5 matched, also fetch chunks 4 and 6 so the AI reads a coherent passage.
   * Caps total expanded chunks at 15 to control token budget.
   */
  async getAdjacentChunks(matchedChunks) {
    if (!matchedChunks?.length) return matchedChunks;

    try {
      const KnowledgeChunk = require('../models/KnowledgeChunk');
      const expanded = new Map();

      // Add all matched chunks first
      for (const chunk of matchedChunks) {
        expanded.set(chunk._id.toString(), chunk);
      }

      // Fetch neighbors for each matched chunk
      for (const chunk of matchedChunks) {
        if (expanded.size >= 15) break;

        const neighbors = await KnowledgeChunk.find({
          document: chunk.document,
          deletedAt: null,
          chunkIndex: { $in: [chunk.chunkIndex - 1, chunk.chunkIndex + 1] }
        }).lean();

        for (const neighbor of neighbors) {
          if (expanded.size >= 15) break;
          const neighborId = neighbor._id.toString();
          if (!expanded.has(neighborId)) {
            expanded.set(neighborId, {
              ...neighbor,
              score: chunk.score * 0.8,
              sourceTitle: chunk.sourceTitle,
              sourceCategory: chunk.sourceCategory,
              assetName: chunk.assetName
            });
          }
        }
      }

      // Sort by document + chunkIndex so sequential content reads naturally
      return Array.from(expanded.values())
        .sort((a, b) => {
          const docCmp = String(a.document).localeCompare(String(b.document));
          return docCmp !== 0 ? docCmp : a.chunkIndex - b.chunkIndex;
        });
    } catch (error) {
      logger.error('Adjacent chunk retrieval failed', { error: error.message });
      return matchedChunks; // Return original results on failure
    }
  }

  /**
   * Fetch all chunks from a specific document, ordered by chunkIndex.
   * Used for document-level expansion in cascading retrieval.
   * Leverages existing compound index: { document: 1, chunkIndex: 1 }
   *
   * @param {ObjectId|string} documentId - The AssetDocument _id
   * @param {Object} [options]
   * @param {number} [options.maxChunks=30] - Cap on chunks returned
   * @param {number[]} [options.anchorPages] - Prioritize chunks near these pages
   * @returns {Array} Chunks sorted by chunkIndex
   */
  async getDocumentChunks(documentId, options = {}) {
    try {
      const { KNOWLEDGE_CONFIG } = require('../config/aiChatConstants');
      const maxChunks = options.maxChunks || KNOWLEDGE_CONFIG.DOCUMENT_EXPANSION_MAX_CHUNKS || 30;
      const KnowledgeChunk = require('../models/KnowledgeChunk');

      const chunks = await KnowledgeChunk.find({
        document: documentId,
        deletedAt: null
      })
        .select('text tableData sourceTitle sourceCategory assetName pageNumber pageNumbers chunkIndex totalChunks chunkType document')
        .sort({ chunkIndex: 1 })
        .lean();

      if (!chunks.length) return [];

      // If within budget, return all chunks
      if (chunks.length <= maxChunks) return chunks;

      // Large document — prioritize chunks near anchor pages
      const anchorPages = options.anchorPages || [];
      if (anchorPages.length === 0) {
        // No anchors, just take first maxChunks by reading order
        return chunks.slice(0, maxChunks);
      }

      // Score each chunk by proximity to nearest anchor page
      const scored = chunks.map(chunk => {
        const page = chunk.pageNumber || 0;
        const minDistance = Math.min(...anchorPages.map(ap => Math.abs(page - ap)));
        return { chunk, proximity: minDistance };
      });

      // Sort by proximity (closest first), take top maxChunks, then re-sort by chunkIndex
      scored.sort((a, b) => a.proximity - b.proximity);
      const selected = scored.slice(0, maxChunks).map(s => s.chunk);
      selected.sort((a, b) => a.chunkIndex - b.chunkIndex);

      return selected;
    } catch (error) {
      logger.error('Document chunk retrieval failed', { documentId, error: error.message });
      return [];
    }
  }
}

// Export singleton
module.exports = new EmbeddingService();
