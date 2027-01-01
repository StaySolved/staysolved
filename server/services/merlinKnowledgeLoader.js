// services/merlinKnowledgeLoader.js
// Extracted from aiService.js — shared knowledge loader for all agents.
// Loads MerlinKnowledge entries from DB with caching.

const { logger } = require('../utils/errorHandler');

let _cache = {
  entries: null,
  lastUpdate: null
};
const CACHE_VALIDITY_MS = 10 * 60 * 1000; // 10 minutes

/**
 * Load active MerlinKnowledge entries from DB, optionally filtered by role.
 * Cached for 10 minutes to avoid hitting DB on every agent call.
 * @param {string} [roleKey] - Optional role key to filter entries by includeFor
 * @returns {Array} Knowledge entries
 */
async function getMerlinKnowledge(roleKey) {
  if (_cache.entries && _cache.lastUpdate &&
      (Date.now() - _cache.lastUpdate) < CACHE_VALIDITY_MS) {
    return roleKey
      ? _cache.entries.filter(e => !e.includeFor?.length || e.includeFor.includes(roleKey))
      : _cache.entries;
  }

  try {
    const MerlinKnowledge = require('../models/MerlinKnowledge');
    // Not the entries an administrator switched off
    const entries = await MerlinKnowledge.find({ deletedAt: null, switchedOffAt: null })
      .sort('category order')
      .lean();

    _cache = { entries, lastUpdate: Date.now() };

    return roleKey
      ? entries.filter(e => !e.includeFor?.length || e.includeFor.includes(roleKey))
      : entries;
  } catch (error) {
    logger.error('Failed to load MerlinKnowledge', { error: error.message });
    return [];
  }
}

/**
 * Invalidate the cache (called after CRUD operations on MerlinKnowledge).
 */
function invalidateCache() {
  _cache = { entries: null, lastUpdate: null };
}

module.exports = { getMerlinKnowledge, invalidateCache };
