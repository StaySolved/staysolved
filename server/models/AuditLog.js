// server/models/AuditLog.js
// Append-only audit trail: the app never updates a record, and deletes one only when it is
// older than the plant keeps them (the rule auditLogYears, dropOlderThan below; the hooks at
// the end refuse every other update and delete), and createdAt is immutable. Someone with direct access to the database
// still can; this is not tamper-proof storage, and the app claims no standard for it.

const mongoose = require('mongoose');
const { AUDIT_ACTION, AUDIT_CATEGORY } = require('../constants/statusEnums');
const { isDemoMode } = require('../config/demoMode');

const AUDIT_ACTIONS = AUDIT_ACTION.values;
const AUDIT_CATEGORIES = AUDIT_CATEGORY.values;

const AuditLogSchema = new mongoose.Schema({
  action: {
    type: String,
    required: true,
    enum: AUDIT_ACTIONS,
    index: true
  },
  category: {
    type: String,
    required: true,
    enum: AUDIT_CATEGORIES,
    index: true
  },
  entityType: {
    type: String,
    required: true,
    trim: true
  },
  entityId: {
    type: mongoose.Schema.Types.ObjectId,
    default: null
  },
  entityName: {
    type: String,
    trim: true,
    default: null
  },

  // Who performed the action (denormalized for immutability)
  performedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    // (the app itself, as when old entries go: utils/auditLogger.js auditLogSystem)
    required() { return this.performedByRole !== 'system'; }
  },
  performedByName: {
    type: String,
    required: true,
    trim: true
  },
  performedByRole: {
    type: String,
    default: null,
    trim: true
  },
  isSuperAdmin: {
    type: Boolean,
    default: false
  },

  // Before/after snapshots
  before: {
    type: mongoose.Schema.Types.Mixed,
    default: null
  },
  after: {
    type: mongoose.Schema.Types.Mixed,
    default: null
  },

  // Request metadata
  metadata: {
    ip: { type: String, default: null },
    userAgent: { type: String, default: null },
    reason: { type: String, default: null, trim: true },
    sessionId: { type: String, default: null }
  },

  createdAt: {
    type: Date,
    default: Date.now,
    immutable: true
  }
}, {
  // No updatedAt — records are immutable
  timestamps: false,
  // Prevent any updates via save()
  versionKey: false
});

// ──────────────────────────── Indexes ────────────────────────────
AuditLogSchema.index({ entityType: 1, entityId: 1, createdAt: -1 });
AuditLogSchema.index({ performedBy: 1, createdAt: -1 });
AuditLogSchema.index({ action: 1, createdAt: -1 });
AuditLogSchema.index({ category: 1, createdAt: -1 });
AuditLogSchema.index({ createdAt: -1 }); // For compliance exports
AuditLogSchema.index({ isSuperAdmin: 1, createdAt: -1 });

// ──────────────────────────── Statics ────────────────────────────

/**
 * Convenience method for creating an audit log entry.
 * Fire-and-forget — errors are logged but never thrown.
 */
AuditLogSchema.statics.log = async function (data) {
  try {
    return await this.create(data);
  } catch (err) {
    // Use console.error as fallback since logger might not be available
    console.error('Failed to write audit log:', err.message, data);
    return null;
  }
};

/**
 * Query audit logs with pagination and filtering.
 */
AuditLogSchema.statics.query = function ({
  action, category, entityType, entityId,
  performedBy, isSuperAdmin,
  startDate, endDate,
  page = 1, limit = 50
} = {}) {
  const filter = {};
  if (action) filter.action = action;
  if (category) filter.category = category;
  if (entityType) filter.entityType = entityType;
  if (entityId) filter.entityId = entityId;
  if (performedBy) filter.performedBy = performedBy;
  if (isSuperAdmin !== undefined) filter.isSuperAdmin = isSuperAdmin;
  if (startDate || endDate) {
    filter.createdAt = {};
    if (startDate) filter.createdAt.$gte = new Date(startDate);
    if (endDate) filter.createdAt.$lte = new Date(endDate);
  }

  return this.find(filter)
    .sort({ createdAt: -1 })
    .skip((page - 1) * limit)
    .limit(limit)
    .lean();
};

/**
 * The one way the app removes entries: those made before `cutoff`, as the plant's rule
 * auditLogYears says (services/auditRetentionService.js). Straight to the collection, past
 * the hooks below. Returns how many went.
 */
AuditLogSchema.statics.dropOlderThan = async function (cutoff) {
  if (!(cutoff instanceof Date) || Number.isNaN(cutoff.getTime())) throw new Error('dropOlderThan needs a date');
  const { deletedCount } = await this.collection.deleteMany({ createdAt: { $lt: cutoff } });
  return deletedCount;
};

// On the public demo any visitor can sign in as the administrator and read the trail, so an
// entry keeps nothing there about the visitor who made it
AuditLogSchema.pre('validate', function () {
  if (!isDemoMode()) return;
  this.metadata.ip = null;
  this.metadata.userAgent = null;
});

// Prevent updates and deletes at the model level
AuditLogSchema.pre('findOneAndUpdate', function () {
  throw new Error('AuditLog records are immutable and cannot be updated');
});
AuditLogSchema.pre('updateOne', function () {
  throw new Error('AuditLog records are immutable and cannot be updated');
});
AuditLogSchema.pre('updateMany', function () {
  throw new Error('AuditLog records are immutable and cannot be updated');
});
AuditLogSchema.pre('findOneAndDelete', function () {
  throw new Error('AuditLog records are immutable and cannot be deleted');
});
AuditLogSchema.pre('deleteOne', function () {
  throw new Error('AuditLog records are immutable and cannot be deleted');
});
AuditLogSchema.pre('deleteMany', function () {
  throw new Error('AuditLog records are immutable and cannot be deleted');
});

module.exports = mongoose.model('AuditLog', AuditLogSchema);
module.exports.AUDIT_ACTIONS = AUDIT_ACTIONS;
module.exports.AUDIT_CATEGORIES = AUDIT_CATEGORIES;
