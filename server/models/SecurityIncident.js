// server/models/SecurityIncident.js
// Security incident model for escalation and response tracking.
// Auto-created from critical SecurityEvents via post-save hook.

const mongoose = require('mongoose');
const softDeletePlugin = require('./plugins/softDeletePlugin');
const { SECURITY_INCIDENT_STATUS, SECURITY_INCIDENT_PRIORITY } = require('../constants/statusEnums');

const SecurityIncidentSchema = new mongoose.Schema({
  // Auto-generated: SEC-INC-0001
  incidentNumber: { type: String, unique: true, sparse: true },

  title: { type: String, required: true, trim: true, maxlength: 200 },
  description: { type: String, trim: true, maxlength: 2000 },

  // Status workflow: open → acknowledged → investigating → resolved → closed
  status: {
    type: String,
    enum: SECURITY_INCIDENT_STATUS.values,
    default: SECURITY_INCIDENT_STATUS.OPEN,
    index: true
  },

  priority: {
    type: String,
    enum: SECURITY_INCIDENT_PRIORITY.values,
    default: SECURITY_INCIDENT_PRIORITY.MEDIUM,
    index: true
  },

  // Source severity from triggering event (for SLA lookup)
  sourceSeverity: {
    type: String,
    enum: ['info', 'warning', 'critical'],
    default: 'warning'
  },

  // Linked SecurityEvents (one incident may correlate multiple events)
  securityEvents: [{
    type: mongoose.Schema.Types.ObjectId,
    ref: 'SecurityEvent'
  }],

  // Assignment
  assignedTo: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  assignedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  assignedAt: { type: Date, default: null },

  // SLA tracking
  ackSlaDeadline: { type: Date, default: null },
  resolveSlaDeadline: { type: Date, default: null },
  ackSlaBreached: { type: Boolean, default: false, index: true },
  resolveSlaBreached: { type: Boolean, default: false, index: true },
  escalated: { type: Boolean, default: false, index: true },
  escalatedAt: { type: Date, default: null },

  // Acknowledgment
  acknowledgedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  acknowledgedAt: { type: Date, default: null },

  // Resolution
  rootCause: { type: String, trim: true, maxlength: 1000 },
  remediationSteps: [{ type: String, trim: true, maxlength: 500 }],
  preventiveMeasures: { type: String, trim: true, maxlength: 1000 },
  resolvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  resolvedAt: { type: Date, default: null },

  // Closure
  closedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  closedAt: { type: Date, default: null },
  closureNotes: { type: String, trim: true, maxlength: 500 },

  // Metadata
  autoCreated: { type: Boolean, default: false },
  lastUpdatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null }
}, {
  timestamps: true,
  toJSON: { virtuals: true },
  toObject: { virtuals: true }
});

SecurityIncidentSchema.plugin(softDeletePlugin);

// Indexes
SecurityIncidentSchema.index({ createdAt: -1 });
SecurityIncidentSchema.index({ status: 1, priority: 1, createdAt: -1 });
SecurityIncidentSchema.index({ ackSlaBreached: 1, status: 1 });
SecurityIncidentSchema.index({ assignedTo: 1, status: 1 });

// Virtual: days open
SecurityIncidentSchema.virtual('daysOpen').get(function () {
  const end = this.closedAt || new Date();
  return Math.ceil((end - this.createdAt) / (1000 * 60 * 60 * 24));
});

// Pre-save: auto-generate incidentNumber
SecurityIncidentSchema.pre('save', async function() {
  if (!this.incidentNumber) {
    const count = await mongoose.model('SecurityIncident').countDocuments();
    this.incidentNumber = `SEC-INC-${String(count + 1).padStart(4, '0')}`;
  }
});

module.exports = mongoose.model('SecurityIncident', SecurityIncidentSchema);
