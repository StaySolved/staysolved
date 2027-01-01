// server/utils/queryHelpers.js
// Shared query utilities to eliminate duplication across routes.

const { APIError } = require('./APIError');

/**
 * Paginated query helper. Runs a find + countDocuments in parallel
 * and returns items + pagination metadata.
 *
 * @param {import('mongoose').Model} Model
 * @param {object} filter - Mongoose filter object
 * @param {object} opts
 * @param {number}  [opts.page=1]
 * @param {number}  [opts.limit=50]
 * @param {object}  [opts.sort={ createdAt: -1 }]
 * @param {object}  [opts.populate] - Mongoose populate spec (single or array)
 * @param {string}  [opts.select] - Field selection
 * @param {boolean} [opts.lean=false]
 * @returns {{ items: any[], pagination: { total, page, limit, pages } }}
 */
async function paginateQuery(Model, filter, opts = {}) {
  const page = Math.max(1, parseInt(opts.page) || 1);
  const limit = Math.max(1, parseInt(opts.limit) || 50);
  const skip = (page - 1) * limit;
  const sort = opts.sort || { createdAt: -1 };

  let query = Model.find(filter).sort(sort).skip(skip).limit(limit);

  if (opts.populate) {
    const populates = Array.isArray(opts.populate) ? opts.populate : [opts.populate];
    populates.forEach(p => { query = query.populate(p); });
  }
  if (opts.select) query = query.select(opts.select);
  if (opts.lean) query = query.lean();

  const [items, total] = await Promise.all([
    query,
    Model.countDocuments(filter)
  ]);

  return {
    items,
    pagination: {
      total,
      page,
      limit,
      pages: Math.ceil(total / limit)
    }
  };
}

/**
 * Build a Mongoose date-range filter for a given field.
 * Returns an empty object if neither bound is provided.
 *
 * @param {string|Date} [startDate]
 * @param {string|Date} [endDate]
 * @param {string}      [field='createdAt']
 * @returns {object} e.g. { createdAt: { $gte: Date, $lte: Date } } or {}
 */
function buildDateRangeFilter(startDate, endDate, field = 'createdAt') {
  if (!startDate && !endDate) return {};
  const range = {};
  if (startDate) range.$gte = new Date(startDate);
  if (endDate) range.$lte = new Date(endDate);
  return { [field]: range };
}

/**
 * Validate that every ID in `ids` corresponds to an active (non-deleted) Permission.
 * Throws an APIError if any are missing.
 *
 * @param {string[]} ids - Array of Permission ObjectId strings
 * @returns {Promise<import('mongoose').Document[]>} validated permissions
 */
async function validatePermissionIds(ids) {
  // Lazy-require to avoid circular dependency
  const Permission = require('../models/Permission');

  const valid = await Permission.find({
    _id: { $in: ids },
    deletedAt: null
  });

  if (valid.length !== ids.length) {
    throw APIError.validation('One or more permissions not found or inactive');
  }

  return valid;
}

module.exports = { paginateQuery, buildDateRangeFilter, validatePermissionIds };
