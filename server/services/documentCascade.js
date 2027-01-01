// services/documentCascade.js
// Shared document-level scoring, confidence evaluation, and expansion logic.
// Used by documentRetrievalService (Merlin's document search).

const { logger } = require('../utils/errorHandler');

/**
 * Group chunks by source document and compute a confidence score per document.
 *
 * @param {Array} chunks - Deduplicated chunk array from vector search
 * @returns {Array} Document scores sorted by documentConfidence DESC
 */
function scoreDocuments(chunks) {
  if (!chunks?.length) return [];

  const docMap = new Map();

  for (const chunk of chunks) {
    const docId = chunk.document?.toString();
    if (!docId) continue;

    let entry = docMap.get(docId);
    if (!entry) {
      entry = {
        documentId: docId,
        hitCount: 0,
        scores: [],
        anchorPages: new Set(),
        metadata: {
          sourceTitle: chunk.sourceTitle,
          sourceCategory: chunk.sourceCategory,
          assetName: chunk.assetName,
          totalChunks: chunk.totalChunks
        }
      };
      docMap.set(docId, entry);
    }

    entry.hitCount++;
    entry.scores.push(chunk.score || 0);
    if (chunk.pageNumber) entry.anchorPages.add(chunk.pageNumber);
  }

  return Array.from(docMap.values())
    .map(entry => {
      const maxScore = Math.max(...entry.scores);
      const avgScore = entry.scores.reduce((a, b) => a + b, 0) / entry.scores.length;
      // Weight: maxScore (0.5) + breadth capped at 5 hits (0.3) + avgScore (0.2)
      const documentConfidence = (maxScore * 0.5) + (Math.min(entry.hitCount, 5) / 5 * 0.3) + (avgScore * 0.2);

      return {
        documentId: entry.documentId,
        hitCount: entry.hitCount,
        maxScore,
        avgScore,
        documentConfidence,
        anchorPages: Array.from(entry.anchorPages),
        metadata: entry.metadata
      };
    })
    .sort((a, b) => b.documentConfidence - a.documentConfidence);
}

/**
 * Classify retrieval confidence based on document scores.
 * No LLM call — pure arithmetic.
 *
 * @param {Array} documentScores - From scoreDocuments()
 * @param {number} totalChunkCount - Total chunks found
 * @param {Object} config - KNOWLEDGE_CONFIG thresholds
 * @returns {{ level: string, reason: string }}
 */
function evaluateConfidence(documentScores, totalChunkCount, config = {}) {
  const highMinScore = config.CONFIDENCE_HIGH_MIN_SCORE || 0.65;
  const highMinHits = config.CONFIDENCE_HIGH_MIN_HITS || 2;
  const lowMaxScore = config.CONFIDENCE_LOW_MAX_SCORE || 0.55;
  const lowMaxDocs = config.CONFIDENCE_LOW_MAX_DOCS || 4;

  if (!documentScores?.length || totalChunkCount === 0) {
    return { level: 'NONE', reason: 'No matching documents found' };
  }

  const topDoc = documentScores[0];
  const secondDoc = documentScores[1];

  // HIGH: strong top document with clear lead
  // Clear lead = confidence ratio >= 1.3x OR hit count ratio >= 2.5x
  const hasConfidenceLead = !secondDoc || topDoc.documentConfidence > secondDoc.documentConfidence * 1.3;
  const hasHitCountLead = !secondDoc || topDoc.hitCount >= secondDoc.hitCount * 2.5;
  if (
    topDoc.maxScore >= highMinScore &&
    topDoc.hitCount >= highMinHits &&
    (hasConfidenceLead || hasHitCountLead)
  ) {
    return {
      level: 'HIGH',
      reason: `Strong match in "${topDoc.metadata.sourceTitle}" (${Math.round(topDoc.maxScore * 100)}% relevance, ${topDoc.hitCount} sections matched)`
    };
  }

  // LOW: weak scores or scattered across many documents
  if (topDoc.maxScore < lowMaxScore) {
    return {
      level: 'LOW',
      reason: `Best match is only ${Math.round(topDoc.maxScore * 100)}% relevant — results may not match what you are looking for`
    };
  }

  if (documentScores.length >= lowMaxDocs && topDoc.documentConfidence < 0.5) {
    return {
      level: 'LOW',
      reason: `Results scattered across ${documentScores.length} documents with no clear winner`
    };
  }

  // MEDIUM: default
  return {
    level: 'MEDIUM',
    reason: `Moderate match in "${topDoc.metadata.sourceTitle}" (${Math.round(topDoc.maxScore * 100)}% relevance)`
  };
}

/**
 * Expand top-scoring documents by fetching all their chunks.
 * Merges expansion chunks with existing results, preserving original scores.
 *
 * @param {Array} documentScores - From scoreDocuments()
 * @param {Array} existingChunks - Original deduplicated chunks
 * @param {Object} embeddingService - For getDocumentChunks()
 * @param {Object} config - KNOWLEDGE_CONFIG thresholds
 * @returns {Promise<{ expandedChunks: Array, expandedDocumentIds: string[] }>}
 */
async function expandTopDocuments(documentScores, existingChunks, embeddingService, config = {}) {
  const topN = config.DOCUMENT_EXPANSION_TOP_N || 2;
  const minScore = config.DOCUMENT_EXPANSION_MIN_SCORE || 0.55;
  const minChunks = config.DOCUMENT_SCORE_MIN_CHUNKS || 2;
  const maxTotal = config.MAX_TOTAL_CHUNKS_AFTER_EXPANSION || 40;
  const maxChunksPerDoc = config.DOCUMENT_EXPANSION_MAX_CHUNKS || 30;

  // Filter to documents that qualify for expansion
  const qualifiedDocs = documentScores
    .filter(d => d.documentConfidence >= minScore && d.hitCount >= minChunks)
    .slice(0, topN);

  if (qualifiedDocs.length === 0) {
    return { expandedChunks: existingChunks, expandedDocumentIds: [] };
  }

  // Build a map of existing chunk IDs → chunk (for merging)
  const chunkMap = new Map();
  for (const chunk of existingChunks) {
    chunkMap.set(chunk._id.toString(), chunk);
  }

  const expandedDocumentIds = [];

  // Expand each qualifying document
  for (const doc of qualifiedDocs) {
    try {
      const allDocChunks = await embeddingService.getDocumentChunks(doc.documentId, {
        maxChunks: maxChunksPerDoc,
        anchorPages: doc.anchorPages
      });

      expandedDocumentIds.push(doc.documentId);

      // Merge: existing chunks keep original score, new expansion chunks get discounted score
      const syntheticScore = doc.avgScore * 0.85;
      for (const chunk of allDocChunks) {
        const chunkId = chunk._id.toString();
        if (!chunkMap.has(chunkId)) {
          chunkMap.set(chunkId, { ...chunk, score: syntheticScore });
        }
        // Existing chunks keep their higher original score — no overwrite
      }
    } catch (error) {
      logger.error('Document expansion failed', { documentId: doc.documentId, error: error.message });
    }
  }

  // Sort by document grouping, then chunkIndex for reading order
  let expandedChunks = Array.from(chunkMap.values())
    .sort((a, b) => {
      const docCmp = String(a.document).localeCompare(String(b.document));
      return docCmp !== 0 ? docCmp : (a.chunkIndex || 0) - (b.chunkIndex || 0);
    });

  // Cap total chunks
  if (expandedChunks.length > maxTotal) {
    // Keep all chunks from expanded documents, trim others
    const expandedDocSet = new Set(expandedDocumentIds);
    const fromExpanded = expandedChunks.filter(c => expandedDocSet.has(c.document?.toString()));
    const fromOther = expandedChunks.filter(c => !expandedDocSet.has(c.document?.toString()));

    // Prioritize expanded documents, fill remaining with highest-scoring others
    fromOther.sort((a, b) => (b.score || 0) - (a.score || 0));
    const remaining = maxTotal - fromExpanded.length;
    expandedChunks = [...fromExpanded, ...fromOther.slice(0, Math.max(0, remaining))];

    // Re-sort by document + chunkIndex
    expandedChunks.sort((a, b) => {
      const docCmp = String(a.document).localeCompare(String(b.document));
      return docCmp !== 0 ? docCmp : (a.chunkIndex || 0) - (b.chunkIndex || 0);
    });
  }

  logger.debug('Document expansion complete', {
    expandedDocumentIds,
    originalChunks: existingChunks.length,
    expandedChunks: expandedChunks.length
  });

  return { expandedChunks, expandedDocumentIds };
}

module.exports = { scoreDocuments, evaluateConfidence, expandTopDocuments };
