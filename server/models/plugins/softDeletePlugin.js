// server/models/plugins/softDeletePlugin.js
// Mongoose plugin that adds deletedAt/deletedBy soft-delete fields to any schema.
// Replaces the old isActive: Boolean pattern with timestamp-based soft deletes.
//
// Usage:
//   const softDeletePlugin = require('./plugins/softDeletePlugin');
//   MySchema.plugin(softDeletePlugin);
//
// Provides:
//   Fields:   deletedAt (Date|null), deletedBy (ObjectId|null)
//   Index:    { deletedAt: 1 }
//   Virtual:  isActive (getter, backward-compat: true when deletedAt is null)
//
// With { switchOff: true } (the option lists: root causes, actions taken, long-term
// reasons) a document can also be switched off: switchedOffAt and switchedOffBy. It is then
// still found and still named, only no longer offered, and isActive is false for it.
//   Methods:  softDelete(userId), restore()
//   Statics:  softDeleteById(id, userId), findActive(filter), findOneActive(filter), countActive(filter)

const mongoose = require('mongoose');

function softDeletePlugin(schema, options = {}) {
  // ──────────────────────────── Fields ────────────────────────────
  schema.add({
    deletedAt: {
      type: Date,
      default: null
    },
    deletedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    }
  });

  if (options.switchOff) {
    schema.add({
      switchedOffAt: {
        type: Date,
        default: null
      },
      switchedOffBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        default: null
      }
    });
  }

  // ──────────────────────────── Index ─────────────────────────────
  schema.index({ deletedAt: 1 });

  // ──────────────────────────── Query Middleware ─────────────────
  // Automatically exclude soft-deleted documents from all queries.
  // To include deleted docs, add { includeDeleted: true } to the query options
  // or explicitly query { deletedAt: { $ne: null } }.
  const queryMiddleware = function () {
    const filter = this.getFilter();
    // Skip if the caller explicitly references deletedAt (e.g. looking for deleted records)
    if (filter && filter.deletedAt !== undefined) return;
    // Skip if opts flag is set
    if (this.getOptions().includeDeleted) return;
    this.where({ deletedAt: null });
  };

  ['find', 'findOne', 'countDocuments', 'findOneAndUpdate', 'findOneAndDelete'].forEach(method => {
    schema.pre(method, queryMiddleware);
  });

  // Aggregate middleware — prepend a $match stage to exclude soft-deleted docs
  schema.pre('aggregate', function () {
    const pipeline = this.pipeline();
    // Skip if the first stage already filters on deletedAt
    const firstStage = pipeline[0];
    if (firstStage && firstStage.$match && firstStage.$match.deletedAt !== undefined) return;
    // Skip if pipeline starts with $vectorSearch — it must be the first stage
    // and handles its own filtering via the filter parameter
    if (firstStage && firstStage.$vectorSearch) return;
    // Skip if options flag is set
    if (this.options && this.options.includeDeleted) return;
    pipeline.unshift({ $match: { deletedAt: null } });
  });

  // ──────────────────────────── Virtual ───────────────────────────
  // Backward-compat: existing client code reading `item.isActive` keeps working
  schema.virtual('isActive').get(function () {
    return this.deletedAt == null && (!options.switchOff || this.switchedOffAt == null);
  });

  // Ensure virtuals are included when converting to JSON/Object
  // (only set if not already configured — avoids overwriting model-level settings)
  const toJSONOpts = schema.get('toJSON') || {};
  if (!toJSONOpts.virtuals) {
    schema.set('toJSON', { ...toJSONOpts, virtuals: true });
  }
  const toObjectOpts = schema.get('toObject') || {};
  if (!toObjectOpts.virtuals) {
    schema.set('toObject', { ...toObjectOpts, virtuals: true });
  }

  // ──────────────────────────── Instance Methods ──────────────────
  /**
   * Soft-delete this document by setting deletedAt and deletedBy.
   * @param {string|ObjectId} userId - The user performing the deletion
   * @returns {Promise<Document>} The saved document
   */
  schema.methods.softDelete = async function (userId) {
    this.deletedAt = new Date();
    this.deletedBy = userId;
    return this.save();
  };

  /**
   * Restore a soft-deleted document by clearing deletedAt and deletedBy.
   * @returns {Promise<Document>} The saved document
   */
  schema.methods.restore = async function () {
    this.deletedAt = null;
    this.deletedBy = null;
    return this.save();
  };

  // ──────────────────────────── Static Methods ───────────────────
  /**
   * Soft-delete a document by ID.
   * @param {string|ObjectId} id - Document ID
   * @param {string|ObjectId} userId - The user performing the deletion
   * @returns {Promise<Document|null>} The updated document
   */
  schema.statics.softDeleteById = function (id, userId) {
    return this.findByIdAndUpdate(
      id,
      { $set: { deletedAt: new Date(), deletedBy: userId } },
      { returnDocument: 'after' }
    );
  };

  /**
   * Find all non-deleted documents matching a filter.
   * @param {Object} filter - Mongoose query filter
   * @returns {Query}
   */
  schema.statics.findActive = function (filter = {}) {
    return this.find({ ...filter, deletedAt: null });
  };

  /**
   * Find one non-deleted document matching a filter.
   * @param {Object} filter - Mongoose query filter
   * @returns {Query}
   */
  schema.statics.findOneActive = function (filter = {}) {
    return this.findOne({ ...filter, deletedAt: null });
  };

  /**
   * Count non-deleted documents matching a filter.
   * @param {Object} filter - Mongoose query filter
   * @returns {Query}
   */
  schema.statics.countActive = function (filter = {}) {
    return this.countDocuments({ ...filter, deletedAt: null });
  };
}

module.exports = softDeletePlugin;
