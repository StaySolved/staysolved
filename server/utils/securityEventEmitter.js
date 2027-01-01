// server/utils/securityEventEmitter.js
// Fire-and-forget security event emission.
// Similar pattern to auditLogger.js: never blocks the request, never throws.

const SecurityEvent = require('../models/SecurityEvent');
const { logger } = require('./errorHandler');
const { isDemoMode } = require('../config/demoMode');

// io setter — called from server.js after Socket.IO is created
let _io = null;
function setIO(io) { _io = io; }

/**
 * Emit a security event. Fire-and-forget — errors are logged but never thrown.
 *
 * @param {Object} req - Express request (may be null for system-level events)
 * @param {Object} opts
 * @param {string} opts.eventType - One of SECURITY_EVENT_TYPES
 * @param {string} opts.severity - 'info' | 'warning' | 'critical'
 * @param {string} opts.description - Human-readable description (max 500 chars)
 * @param {string} [opts.entityType] - e.g. 'Product', 'User'
 * @param {ObjectId|string} [opts.entityId]
 * @param {string} [opts.entityName]
 * @param {Object} [opts.details] - Flexible context data
 */
// At most this many events of one type from one address per minute, so a scan or a
// flood of refused requests can't fill the database
const PER_MINUTE = 10;
const recent = new Map();
function throttled(key) {
  const now = Date.now();
  const entry = recent.get(key);
  if (!entry || now - entry.start > 60000) {
    if (recent.size > 10000) recent.clear();
    recent.set(key, { start: now, count: 1 });
    return false;
  }
  entry.count += 1;
  return entry.count > PER_MINUTE;
}

function emitSecurityEvent(req, { eventType, severity = 'warning', description, entityType, entityId, entityName, details }) {
  // The public demo gets refused requests all day; they're logged, not stored
  if (isDemoMode()) {
    logger.warn('Security event (demo)', { eventType, ip: req?.ip, path: req?.originalUrl?.slice(0, 200) });
    return;
  }
  if (throttled(`${eventType}|${req?.ip || 'system'}`)) return;

  SecurityEvent.create({
    eventType,
    severity,
    description,
    userId: req?.user?.id || null,
    userName: req?.user?.name || 'unknown',
    userRole: req?.user?.role || null,
    entityType: entityType || null,
    entityId: entityId || null,
    entityName: entityName || null,
    ip: req?.ip || null,
    userAgent: req?.get?.('user-agent') || null,
    requestPath: req?.originalUrl || null,
    requestMethod: req?.method || null,
    details: details || {}
  }).then(doc => {
    // Push critical and warning events to WebSocket for real-time security alerts
    if (_io && (severity === 'critical' || severity === 'warning')) {
      try {
        const { emitRealTimeUpdate } = require('./realTimeUpdates');
        // Only to people who may see security events (the 'security' room), not every board
        emitRealTimeUpdate(_io, 'SECURITY_EVENT_ALERT', {
          event: {
            _id: doc._id,
            eventType,
            severity,
            description,
            userName: doc.userName,
            entityType: entityType || null,
            entityName: entityName || null,
            createdAt: doc.createdAt
          }
        }, 'security');
      } catch (e) {
        // fire-and-forget
      }
    }
  }).catch(err => {
    logger.error('Failed to emit security event', { eventType, error: err.message });
  });
}

module.exports = { emitSecurityEvent, setIO };
