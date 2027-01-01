// server/models/SecurityEvent.js
// Dedicated security event model for monitoring and incident response.
// Separate from AuditLog (which is immutable/append-only). SecurityEvent supports
// acknowledgment workflows and severity-based triage.

const mongoose = require('mongoose');
const softDeletePlugin = require('./plugins/softDeletePlugin');
const { SECURITY_EVENT_TYPE, SECURITY_EVENT_SEVERITY } = require('../constants/statusEnums');

const SECURITY_EVENT_TYPES = SECURITY_EVENT_TYPE.values;
const SECURITY_SEVERITIES = SECURITY_EVENT_SEVERITY.values;

const SecurityEventSchema = new mongoose.Schema({
  eventType: {
    type: String,
    required: true,
    enum: SECURITY_EVENT_TYPES,
    index: true
  },
  severity: {
    type: String,
    required: true,
    enum: SECURITY_SEVERITIES,
    default: 'warning',
    index: true
  },
  description: {
    type: String,
    required: true,
    trim: true,
    maxlength: 500
  },

  // Who triggered the event
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    default: null,
    index: true
  },
  userName: { type: String, trim: true },
  userRole: { type: String, trim: true },

  // What entity was involved
  entityType: { type: String, trim: true },
  entityId: { type: mongoose.Schema.Types.ObjectId, default: null },
  entityName: { type: String, trim: true },

  // Request context
  ip: { type: String },
  userAgent: { type: String },
  requestPath: { type: String },
  requestMethod: { type: String },

  // Flexible details
  details: { type: mongoose.Schema.Types.Mixed, default: {} },

  // Resolution tracking
  acknowledged: { type: Boolean, default: false, index: true },
  acknowledgedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  acknowledgedByName: { type: String, trim: true, default: null },
  acknowledgedAt: { type: Date, default: null },
  resolution: { type: String, trim: true, maxlength: 500, default: null }
}, {
  timestamps: true
});

SecurityEventSchema.plugin(softDeletePlugin);

// Compound indexes for common compliance queries
SecurityEventSchema.index({ createdAt: -1 });
SecurityEventSchema.index({ severity: 1, acknowledged: 1, createdAt: -1 });
SecurityEventSchema.index({ eventType: 1, userId: 1, createdAt: -1 });

// Statics
SecurityEventSchema.statics.SECURITY_EVENT_TYPES = SECURITY_EVENT_TYPES;
SecurityEventSchema.statics.SECURITY_SEVERITIES = SECURITY_SEVERITIES;

module.exports = mongoose.model('SecurityEvent', SecurityEventSchema);
