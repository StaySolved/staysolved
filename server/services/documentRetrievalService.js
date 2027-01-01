// services/documentRetrievalService.js
// Document retrieval (phase 3 of the pipeline in services/aiService.js, beside data retrieval)
// Searches documents with several reformulated queries and merges the results.
// Code-controlled: no LLM decides whether/how to search.
// Always runs multiple query variants, deduplicates, ranks.

const { logger } = require('../utils/errorHandler');
const { RISK_TIERS } = require('./riskScorer');
const { scoreDocuments, evaluateConfidence, expandTopDocuments } = require('./documentCascade');

// Query variant limits by tier
const MAX_VARIANTS = {
  [RISK_TIERS.CRITICAL]: 5,
  [RISK_TIERS.HIGH]: 3,
  [RISK_TIERS.STANDARD]: 2,
  [RISK_TIERS.ANALYTICAL]: 2,
  [RISK_TIERS.LOW]: 1
};

// Stop words for keyword extraction (no LLM needed)
const STOP_WORDS = new Set([
  'what', 'is', 'the', 'for', 'at', 'in', 'on', 'a', 'an', 'of', 'to',
  'and', 'or', 'how', 'can', 'you', 'me', 'my', 'i', 'do', 'does',
  'show', 'tell', 'find', 'get', 'give', 'please', 'whats', "what's",
  'could', 'would', 'should', 'about', 'from', 'with', 'not', 'fetch',
  'it', 'this', 'that', 'there', 'where', 'which', 'who', 'why',
  'are', 'was', 'were', 'been', 'being', 'have', 'has', 'had',
  'any', 'all', 'each', 'every', 'some', 'more', 'most'
]);

// General manufacturing synonyms (expand search coverage)
const DOMAIN_SYNONYMS = {
  'air pressure': ['compressed air', 'supply pressure', 'pneumatic pressure'],
  'cycle time': ['cycle', 'throughput', 'production rate'],
  'temperature': ['heat', 'heater', 'thermocouple', 'temp'],
  'cooling': ['chiller', 'cooling water', 'temperature controller'],
  'downtime': ['stoppage', 'breakdown', 'line down'],
  'changeover': ['setup', 'tooling change', 'tool change'],
  'leak': ['leakage', 'loss of pressure', 'seal failure']
};

class DocumentRetrievalService {

  /**
   * Multi-query semantic search with deduplication and ranking.
   * The core document retrieval for Merlin's answers.
   *
   * @param {string} userMessage - Original user message
   * @param {string[]} lineNames - Resolved line/asset names
   * @param {string} riskTier - From riskScorer
   * @param {Object} options
   * @param {boolean} options.includeInventory - Fetch document inventory list
   * @param {boolean} options.includeSimilarIssues - Search similar past issues
   * @param {boolean} options.includeDiagnosticTrees - Search diagnostic trees
   * @returns {Promise<Object>} { chunks, inventory, similarIssues, diagnosticTrees }
   */
  async search(userMessage, lineNames = [], riskTier = 'standard', options = {}) {
    const startTime = Date.now();
    const embeddingService = require('./embeddingService');

    // 1. Generate query variants (deterministic, no LLM)
    const queries = this._generateQueryVariants(userMessage, lineNames, riskTier);

    logger.debug('DocumentRetrieval multi-query search', {
      queryCount: queries.length,
      lineNames,
      riskTier,
      options
    });

    // 2. Run ALL searches in parallel
    const searches = [
      // Multi-query knowledge search → deduplicate
      this._multiQueryKnowledgeSearch(embeddingService, queries, lineNames),

      // Similar issues (optional)
      options.includeSimilarIssues
        ? this._searchSimilarIssues(embeddingService, userMessage)
        : Promise.resolve([]),

      // Diagnostic trees (optional)
      options.includeDiagnosticTrees
        ? this._searchDiagnosticTrees(userMessage)
        : Promise.resolve([]),

      // Document inventory (optional — for "what documents do we have" queries)
      options.includeInventory
        ? this._getDocumentInventory(lineNames)
        : Promise.resolve(null)
    ];

    const [chunks, similarIssues, diagnosticTrees, inventory] = await Promise.all(searches);

    // ═══ Cascading Document Retrieval ═══
    const { KNOWLEDGE_CONFIG } = require('../config/aiChatConstants');

    // Stage 1: Document-level scoring
    const documentScores = scoreDocuments(chunks);

    // Stage 2: Confidence evaluation
    const confidence = evaluateConfidence(documentScores, chunks.length, KNOWLEDGE_CONFIG);

    // Stage 3: Document expansion (skip for LOW/NONE — those need clarification, not more data)
    let cascadedChunks = chunks;
    let expandedDocumentIds = [];
    if (confidence.level !== 'NONE' && confidence.level !== 'LOW') {
      const expansion = await expandTopDocuments(documentScores, chunks, embeddingService, KNOWLEDGE_CONFIG);
      cascadedChunks = expansion.expandedChunks;
      expandedDocumentIds = expansion.expandedDocumentIds;
    }

    // Stage 4: Filter irrelevant documents when HIGH confidence
    // Keep only the top document (clear winner) — discard noise from other documents
    if (documentScores.length > 1 && confidence.level === 'HIGH') {
      const topDocId = documentScores[0].documentId;
      cascadedChunks = cascadedChunks.filter(c => c.document?.toString() === topDocId);
    }

    // 3. Keyword fallback if zero semantic results and risk >= STANDARD
    let finalChunks = cascadedChunks;
    if (cascadedChunks.length === 0 && riskTier !== RISK_TIERS.LOW) {
      logger.debug('DocumentRetrieval: zero semantic results, trying keyword fallback');
      finalChunks = await this._keywordFallbackSearch(embeddingService, userMessage, lineNames);
    }

    const durationMs = Date.now() - startTime;
    logger.debug('DocumentRetrieval complete', {
      chunkCount: finalChunks.length,
      similarIssueCount: similarIssues.length,
      diagnosticTreeCount: diagnosticTrees.length,
      hasInventory: !!inventory,
      confidence: confidence.level,
      expandedDocumentIds,
      durationMs
    });

    return {
      chunks: finalChunks,
      similarIssues,
      diagnosticTrees,
      inventory,
      _meta: {
        queriesUsed: queries,
        durationMs,
        fallbackUsed: chunks.length === 0 && finalChunks.length > 0,
        confidence,
        documentScores: documentScores.slice(0, 5),
        expandedDocumentIds
      }
    };
  }

  // ──────────────────────────────────────────────────────────────────────
  // Query Variant Generation (deterministic, no LLM)
  // ──────────────────────────────────────────────────────────────────────

  _generateQueryVariants(userMessage, lineNames, riskTier) {
    const variants = [userMessage]; // Always include original
    const maxVariants = MAX_VARIANTS[riskTier] || 2;

    // Extract keywords (strip stop words)
    const keyTerms = this._extractKeywords(userMessage);
    const keyTermQuery = keyTerms.join(' ');

    // Variant 2: Keywords only
    if (keyTerms.length > 0 && keyTermQuery !== userMessage.toLowerCase().trim()) {
      variants.push(keyTermQuery);
    }

    // Variant 3: Line-scoped (prepend line name to key terms)
    if (lineNames.length > 0) {
      const lineLower = lineNames[0].toLowerCase();
      const lineTokens = new Set(lineLower.split(/[\s-]+/));
      lineTokens.add(lineLower);
      lineTokens.add(lineLower.replace(/\s+/g, '-'));
      lineTokens.add(lineLower.replace(/-/g, ' '));

      const nonLineTerms = keyTerms.filter(w => !lineTokens.has(w));
      const lineQuery = `${lineNames[0]} ${nonLineTerms.join(' ')}`.trim();
      if (lineQuery && !variants.includes(lineQuery)) {
        variants.push(lineQuery);
      }
    }

    // Variants 4-5: Domain synonym expansion (CRITICAL/HIGH only)
    if (maxVariants >= 3) {
      const synonymVariants = this._expandDomainSynonyms(keyTerms);
      for (const sv of synonymVariants) {
        if (!variants.includes(sv) && variants.length < maxVariants) {
          variants.push(sv);
        }
      }
    }

    // Variant: Partial name matching for abbreviations (CRITICAL/HIGH only)
    if (maxVariants >= 4 && lineNames.length > 0) {
      const partialVariants = this._generatePartialNameVariants(lineNames, keyTerms);
      for (const pv of partialVariants) {
        if (!variants.includes(pv) && variants.length < maxVariants) {
          variants.push(pv);
        }
      }
    }

    return variants.slice(0, maxVariants);
  }

  _extractKeywords(message) {
    return message
      .toLowerCase()
      .replace(/[^a-z0-9\s-]/g, ' ')
      .split(/\s+/)
      .filter(w => w.length > 1 && !STOP_WORDS.has(w));
  }

  _expandDomainSynonyms(keyTerms) {
    const variants = [];
    const joinedTerms = keyTerms.join(' ');

    for (const [term, synonyms] of Object.entries(DOMAIN_SYNONYMS)) {
      if (joinedTerms.includes(term)) {
        // Replace the domain term with each synonym
        for (const syn of synonyms) {
          const variant = joinedTerms.replace(term, syn);
          if (variant !== joinedTerms) {
            variants.push(variant);
          }
        }
        break; // Only expand one term to avoid combinatorial explosion
      }
    }

    return variants;
  }

  _generatePartialNameVariants(lineNames, keyTerms) {
    const variants = [];
    const name = lineNames[0];

    // Try common abbreviation patterns
    // "CNC-12" → "CNC 12", "CNC12"
    const spaced = name.replace(/-/g, ' ');
    const collapsed = name.replace(/[-\s]/g, '');
    const terms = keyTerms.filter(w => !w.includes(name.toLowerCase())).join(' ');

    if (spaced !== name) variants.push(`${spaced} ${terms}`.trim());
    if (collapsed !== name) variants.push(`${collapsed} ${terms}`.trim());

    return variants;
  }

  // ──────────────────────────────────────────────────────────────────────
  // Search Execution
  // ──────────────────────────────────────────────────────────────────────

  async _multiQueryKnowledgeSearch(embeddingService, queries, lineNames) {
    const { KNOWLEDGE_CONFIG } = require('../config/aiChatConstants');
    const topK = KNOWLEDGE_CONFIG.SEARCH_TOP_K || 8;

    // Run all query variants in parallel
    const searchPromises = queries.map(query => this._singleKnowledgeSearch(embeddingService, query, lineNames, topK));
    const allResults = await Promise.all(searchPromises);

    // Deduplicate by chunk ID, keep highest relevance score
    return this._deduplicateAndRank(allResults);
  }

  async _singleKnowledgeSearch(embeddingService, query, lineNames, topK) {
    try {
      const filters = {};
      if (lineNames.length > 0) {
        filters.assetNamePattern = lineNames[0];
      }
      return await embeddingService.searchKnowledge(query, topK, filters);
    } catch (error) {
      logger.error('DocumentRetrieval knowledge search failed', { query, error: error.message });
      return [];
    }
  }

  async _searchSimilarIssues(embeddingService, query) {
    try {
      return await embeddingService.searchSimilarIssues(query);
    } catch (error) {
      logger.error('DocumentRetrieval similar issues search failed', { error: error.message });
      return [];
    }
  }

  async _searchDiagnosticTrees(query) {
    try {
      const DiagnosticTree = require('../models/DiagnosticTree');
      const keywords = query.toLowerCase().split(/\s+/).filter(w => w.length >= 3);
      if (keywords.length === 0) return [];

      const conditions = [];
      conditions.push({ triggerKeywords: { $in: keywords } });

      const regexPatterns = keywords
        .filter(k => k.length >= 3)
        .map(k => new RegExp(k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'));
      if (regexPatterns.length > 0) {
        conditions.push({ triggerKeywords: { $in: regexPatterns } });
      }

      return await DiagnosticTree.find({ $or: conditions }).lean();
    } catch (error) {
      logger.error('DocumentRetrieval diagnostic tree lookup failed', { error: error.message });
      return [];
    }
  }

  async _getDocumentInventory(_lineNames = []) {
    try {
      const AssetDocument = require('../models/AssetDocument');
      const filter = { deletedAt: null };

      const docs = await AssetDocument.find(filter)
        .populate('asset', 'name')
        .select('title category totalPages chunkCount processingStatus')
        .sort({ createdAt: -1 })
        .lean();

      return docs.map(d => ({
        _id: d._id,
        title: d.title,
        category: d.category,
        totalPages: d.totalPages,
        chunkCount: d.chunkCount,
        processingStatus: d.processingStatus,
        assetName: d.asset?.name || 'Knowledge Base'
      }));
    } catch (error) {
      logger.error('DocumentRetrieval inventory query failed', { error: error.message });
      return [];
    }
  }

  async _keywordFallbackSearch(embeddingService, userMessage, _lineNames) {
    try {
      // Use the search_everything keyword fallback path
      const KnowledgeChunk = require('../models/KnowledgeChunk');
      const keywords = this._extractKeywords(userMessage);
      if (keywords.length === 0) return [];

      const regexPattern = keywords.map(k =>
        k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      ).join('|');

      const regex = new RegExp(regexPattern, 'i');
      const chunks = await KnowledgeChunk.find({
        $or: [
          { text: regex },
          { sourceTitle: regex }
        ],
        deletedAt: null
      })
        .populate('document', 'title category')
        .sort({ pageNumber: 1 })
        .limit(8)
        .lean();

      return chunks.map(c => ({
        _id: c._id,
        document: c.document?._id || c.document,
        text: c.text,
        tableData: c.tableData,
        sourceTitle: c.document?.title || c.sourceTitle,
        sourceCategory: c.document?.category || c.sourceCategory,
        assetName: c.assetName,
        pageNumber: c.pageNumber,
        chunkIndex: c.chunkIndex,
        totalChunks: c.totalChunks,
        chunkType: c.chunkType,
        score: 0.4 // Lower confidence for keyword matches
      }));
    } catch (error) {
      logger.error('DocumentRetrieval keyword fallback failed', { error: error.message });
      return [];
    }
  }

  // ──────────────────────────────────────────────────────────────────────
  // Deduplication & Ranking
  // ──────────────────────────────────────────────────────────────────────

  _deduplicateAndRank(queryResults) {
    const chunkMap = new Map();

    for (const results of queryResults) {
      for (const chunk of results) {
        const id = chunk._id?.toString();
        if (!id) continue;
        const existing = chunkMap.get(id);
        if (!existing || (chunk.score || 0) > (existing.score || 0)) {
          chunkMap.set(id, chunk);
        }
      }
    }

    return Array.from(chunkMap.values())
      .sort((a, b) => {
        const scoreDiff = (b.score || 0) - (a.score || 0);
        if (Math.abs(scoreDiff) > 0.01) return scoreDiff;
        // Secondary sort: group by document, then by page/chunk order
        const docCmp = String(a.document).localeCompare(String(b.document));
        return docCmp !== 0 ? docCmp : (a.chunkIndex || 0) - (b.chunkIndex || 0);
      });
  }
}

module.exports = new DocumentRetrievalService();
