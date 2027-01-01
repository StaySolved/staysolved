// server/hooks/securityIncidentHook.js
// Auto-create SecurityIncident from critical SecurityEvents.
// Registers a Mongoose post-save hook on SecurityEvent. Require once at startup for side-effect.

const SecurityEvent = require('../models/SecurityEvent');
const SecurityIncident = require('../models/SecurityIncident');
const complianceConfig = require('../config/complianceConfig');
const { logger } = require('../utils/errorHandler');

// io setter — called from server.js after Socket.IO is created
let _io = null;
function setIO(io) { _io = io; }

SecurityEvent.schema.post('save', function (doc) {
  // Only auto-create for critical (always) or warning (if configured)
  const shouldCreate =
    doc.severity === 'critical' ||
    (doc.severity === 'warning' && complianceConfig.SECURITY_INCIDENT_AUTO_CREATE_FROM_WARNING);

  if (!shouldCreate) return;

  const priorityMap = { critical: 'critical', warning: 'high' };
  const priority = priorityMap[doc.severity] || 'medium';

  const now = new Date();
  const ackSlaMs = doc.severity === 'critical'
    ? complianceConfig.SECURITY_INCIDENT_ACK_SLA_CRITICAL_MS
    : complianceConfig.SECURITY_INCIDENT_ACK_SLA_WARNING_MS;
  const resolveSlaMs = doc.severity === 'critical'
    ? complianceConfig.SECURITY_INCIDENT_RESOLVE_SLA_CRITICAL_MS
    : complianceConfig.SECURITY_INCIDENT_RESOLVE_SLA_WARNING_MS;

  SecurityIncident.create({
    title: `[Auto] ${doc.eventType}: ${doc.description.substring(0, 150)}`,
    description: doc.description,
    priority,
    sourceSeverity: doc.severity,
    securityEvents: [doc._id],
    ackSlaDeadline: new Date(now.getTime() + ackSlaMs),
    resolveSlaDeadline: new Date(now.getTime() + resolveSlaMs),
    autoCreated: true
  }).then(incident => {
    logger.info('Auto-created security incident from event', {
      incidentId: incident._id,
      incidentNumber: incident.incidentNumber,
      eventId: doc._id,
      eventType: doc.eventType,
      severity: doc.severity
    });

    // Emit real-time update if io is available
    if (_io) {
      try {
        const { emitRealTimeUpdate } = require('../utils/realTimeUpdates');
        emitRealTimeUpdate(_io, 'SECURITY_INCIDENT_CREATED', {
          incident: {
            _id: incident._id,
            incidentNumber: incident.incidentNumber,
            title: incident.title,
            priority,
            status: 'open',
            sourceSeverity: doc.severity
          }
        }, 'dashboard');
      } catch (e) {
        // fire-and-forget
      }
    }
  }).catch(err => {
    logger.error('Failed to auto-create security incident', {
      eventId: doc._id,
      eventType: doc.eventType,
      error: err.message
    });
  });
});

module.exports = { setIO };
