// server/utils/assetCrudHelpers.js
// Shared utilities for Line, Tooling, and Product CRUD operations
// Eliminates duplication across lineManagement, toolingManagement, productManagement, and assetTree routes

const { validationResult } = require('express-validator');
const { APIError } = require('./APIError');
const Asset = require('../models/Asset');

// ============================================================================
// VALIDATION MIDDLEWARE
// ============================================================================

/**
 * Express middleware that checks express-validator results and throws APIError.
 * Replaces the 4-line boilerplate repeated in every write handler.
 */
function validateRequest(req, _res, next) {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw APIError.validation('Validation error', errors.array());
  }
  next();
}

/**
 * Validate that all IDs in the array reference active (non-deleted) documents.
 * @param {string[]} ids - Array of ObjectId strings
 * @param {Model} model - Mongoose model to query
 * @param {string} entityName - Human-readable name for error messages
 */
async function validateAssociatedEntities(ids, model, entityName) {
  if (!ids?.length) return;
  const validEntities = await model.countDocuments({
    _id: { $in: ids },
    deletedAt: null
  });
  if (validEntities !== ids.length) {
    throw APIError.validation(`One or more invalid ${entityName} IDs provided`);
  }
}

// ============================================================================
// ASSET NODE HELPERS
// ============================================================================

/**
 * Generate a unique, URL-safe key from an entity name.
 * Appends numeric suffix if key already exists.
 * @param {string} prefix - Key prefix (e.g. 'tooling', 'product', 'pl')
 * @param {string} entityName - The entity name to slugify
 * @returns {Promise<string>} Unique key
 */
async function generateUniqueAssetKey(prefix, entityName) {
  const baseKey = `${prefix}_${entityName.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '')}`;
  let key = baseKey;
  let suffix = 1;
  while (await Asset.findOne({ key })) {
    key = `${baseKey}_${suffix}`;
    suffix++;
  }
  return key;
}

/**
 * Build a MongoDB search criteria object for asset entity list endpoints.
 * Handles text search across entity name + related entity names.
 *
 * @param {Object} query - req.query object
 * @param {string} nameField - Primary name field ('toolingName', 'productName')
 * @param {Array<Object>} relatedSearches - Related models to search across
 *   Each entry: { model, nameField, associationField, queryParam }
 * @returns {Promise<Object>} MongoDB filter criteria
 */
async function buildSearchCriteria(query, nameField, relatedSearches = []) {
  const criteria = { deletedAt: null };

  // General text search across name and related entities
  if (query.search) {
    criteria.$or = [
      { [nameField]: { $regex: query.search, $options: 'i' } }
    ];

    for (const { model, nameField: relatedNameField, associationField } of relatedSearches) {
      const matchingEntities = await model.find({
        [relatedNameField]: { $regex: query.search, $options: 'i' },
        deletedAt: null
      }).select('_id');

      if (matchingEntities.length > 0) {
        criteria.$or.push({
          [associationField]: { $in: matchingEntities.map(e => e._id) }
        });
      }
    }
  }

  // Specific name filter
  if (query[nameField]) {
    criteria[nameField] = { $regex: query[nameField], $options: 'i' };
  }

  // Specific related-entity filters (e.g. ?line=..., ?tooling=...)
  for (const { model, nameField: relatedNameField, associationField, queryParam } of relatedSearches) {
    if (query[queryParam]) {
      const matchingEntities = await model.find({
        [relatedNameField]: { $regex: query[queryParam], $options: 'i' },
        deletedAt: null
      }).select('_id');

      if (matchingEntities.length > 0) {
        criteria[associationField] = { $in: matchingEntities.map(e => e._id) };
      } else {
        // No matches — ensure zero results returned
        criteria._id = { $exists: false };
      }
    }
  }

  return criteria;
}

// ============================================================================
// AUTO-CREATE & CASCADE-DELETE HELPERS (Asset Tree)
// ============================================================================

module.exports = {
  validateRequest,
  validateAssociatedEntities,
  generateUniqueAssetKey,
  buildSearchCriteria,
};
