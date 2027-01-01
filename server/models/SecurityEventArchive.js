// server/models/SecurityEventArchive.js
// Immutable archive for SecurityEvents past retention.
// Records are copied here before soft-deletion from the live collection.
// Like AuditLog, this collection is append-only (no update/delete).

const mongoose = require('mongoose');
const { SECURITY_EVENT_TYPE, SECURITY_EVENT_SEVERITY } = require('../constants/statusEnums');

const SecurityEventArchiveSchema = new mongoose.Schema({
  // ── Original event fields (mirrored from SecurityEvent) ──
  eventType: {
    type: String,
    required: true,
    enum: SECURITY_EVENT_TYPE.values,
    index: true
  },
  severity: {
    type: String,
    required: true,
    enum: SECURITY_EVENT_SEVERITY.values,
    index: true
  },
  description: {
    type: String,
    required: true,
    trim: true,
    maxlength: 500
  },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  userName: { type: String, trim: true },
  userRole: { type: String, trim: true },
  entityType: { type: String, trim: true },
  entityId: { type: mongoose.Schema.Types.ObjectId, default: null },
  entityName: { type: String, trim: true },
  ip: { type: String },
  userAgent: { type: String },
  requestPath: { type: String },
  requestMethod: { type: String },
  details: { type: mongoose.Schema.Types.Mixed, default: {} },
  acknowledged: { type: Boolean, default: false },
  acknowledgedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  acknowledgedByName: { type: String, trim: true, default: null },
  acknowledgedAt: { type: Date, default: null },
  resolution: { type: String, trim: true, maxlength: 500, default: null },

  // Original timestamps
  originalCreatedAt: { type: Date, required: true },
  originalUpdatedAt: { type: Date },

  // ── Archival metadata ──
  originalId: {
    type: mongoose.Schema.Types.ObjectId,
    required: true,
    index: true
  },
  archivedAt: {
    type: Date,
    default: Date.now,
    immutable: true,
    index: true
  },
  archivedBy: {
    type: String,
    default: 'system'
  },
  retentionPolicyId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'RetentionPolicy'
  },
  retentionYearsAtArchival: {
    type: Number
  }
}, {
  timestamps: false,
  versionKey: false
});

// ── Indexes ──
SecurityEventArchiveSchema.index({ eventType: 1, archivedAt: -1 });
SecurityEventArchiveSchema.index({ severity: 1, archivedAt: -1 });
SecurityEventArchiveSchema.index({ originalCreatedAt: -1 });

// ── Immutability guards (same pattern as AuditLog) ──
SecurityEventArchiveSchema.pre('findOneAndUpdate', function () {
  throw new Error('SecurityEventArchive records are immutable and cannot be updated');
});
SecurityEventArchiveSchema.pre('updateOne', function () {
  throw new Error('SecurityEventArchive records are immutable and cannot be updated');
});
SecurityEventArchiveSchema.pre('updateMany', function () {
  throw new Error('SecurityEventArchive records are immutable and cannot be updated');
});
SecurityEventArchiveSchema.pre('findOneAndDelete', function () {
  throw new Error('SecurityEventArchive records are immutable and cannot be deleted');
});
SecurityEventArchiveSchema.pre('deleteOne', function () {
  throw new Error('SecurityEventArchive records are immutable and cannot be deleted');
});
SecurityEventArchiveSchema.pre('deleteMany', function () {
  throw new Error('SecurityEventArchive records are immutable and cannot be deleted');
});

module.exports = mongoose.model('SecurityEventArchive', SecurityEventArchiveSchema);
