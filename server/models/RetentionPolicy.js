// server/models/RetentionPolicy.js — how long each kind of record is kept
// Defines per-entity-type retention periods for regulatory compliance.
// Records are NEVER auto-deleted — only flagged for human review.

const mongoose = require('mongoose');
const softDelete = require('./plugins/softDeletePlugin');

const retentionPolicySchema = new mongoose.Schema({
  // Human-readable name for this entity type (e.g. "Audit Logs", "Quality Records")
  entityType: {
    type: String,
    required: [true, 'Entity type is required'],
    unique: true,
    trim: true,
    maxlength: 100
  },

  // Mongoose model name for querying record counts (e.g. 'AuditLog', 'Issue')
  modelName: {
    type: String,
    required: [true, 'Model name is required'],
    trim: true,
    maxlength: 100
  },

  // Minimum retention period in years
  retentionYears: {
    type: Number,
    required: [true, 'Retention period is required'],
    min: [1, 'Retention must be at least 1 year'],
    max: [99, 'Retention cannot exceed 99 years']
  },

  // The standard the plant names for this retention, if any (the plant's own words)
  regulatoryBasis: {
    type: String,
    trim: true,
    maxlength: 200
  },

  // Description of what records this covers
  description: {
    type: String,
    trim: true,
    maxlength: 500
  },

  // Which date field on the target model to check for age (default: createdAt)
  dateField: {
    type: String,
    default: 'createdAt',
    trim: true,
    maxlength: 50
  },

  // Whether this policy is actively enforced (renamed from isActive to avoid softDelete plugin conflict)
  isEnabled: {
    type: Boolean,
    default: true
  },

  // Last time this policy was formally reviewed (auditors ask for this)
  lastReviewedAt: {
    type: Date,
    default: null
  },

  // Who reviewed it
  reviewedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    default: null
  },

  // Who created/modified
  createdBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  },
  updatedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  }
}, {
  timestamps: true
});

// Indexes (entityType unique index already created by `unique: true` on the field)
retentionPolicySchema.index({ isEnabled: 1 });
retentionPolicySchema.index({ modelName: 1 });

// Apply soft delete plugin (never hard-deleted)
retentionPolicySchema.plugin(softDelete);

module.exports = mongoose.model('RetentionPolicy', retentionPolicySchema);
