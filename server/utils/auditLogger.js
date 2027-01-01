// server/utils/auditLogger.js
// Convenience wrapper for AuditLog.log() that extracts context from Express req.
// auditLog is fire-and-forget: it never blocks the request and never throws, so an everyday
// action (a report, a fix) still happens when its entry can't be written. A signature is
// different: auditLogOrRefuse writes the entry first and refuses the action when it can't,
// so nothing signed happens without its record.

const AuditLog = require('../models/AuditLog');
const { APIError } = require('./APIError');

/**
 * Log an audit event. Extracts performer info and request metadata from req.
 *
 * @param {Object} req - Express request (must have req.user set by auth middleware)
 * @param {Object} opts
 * @param {string} opts.action - One of AUDIT_ACTIONS enum
 * @param {string} opts.category - One of AUDIT_CATEGORIES enum
 * @param {string} opts.entityType - e.g. 'User', 'Role', 'Permission'
 * @param {ObjectId|string} [opts.entityId] - ID of the affected document
 * @param {string} [opts.entityName] - Human-readable name (denormalized)
 * @param {Object} [opts.before] - State before the change
 * @param {Object} [opts.after] - State after the change
 * @param {string} [opts.reason] - Reason / justification for the action
 */
/** The entry for a request: who did it, from where, and what changed */
function entryFor(req, {
  action,
  category,
  entityType,
  entityId = null,
  entityName = null,
  before = null,
  after = null,
  reason = null
}) {
  const user = req?.user;
  const permissions = user?.permissions || [];
  return {
    action,
    category,
    entityType,
    entityId,
    entityName,
    performedBy: user?.id || user?._id || null,
    performedByName: user?.name || 'system',
    performedByRole: user?.role || null,
    isSuperAdmin: permissions.includes('SUPER_ADMIN'),
    before,
    after,
    metadata: {
      ip: req?.ip || req?.connection?.remoteAddress || null,
      userAgent: req?.get?.('user-agent') || null,
      reason,
      sessionId: req?.cookies?.accessTokenCookie ? 'active' : null
    }
  };
}

function auditLog(req, opts) {
  AuditLog.log(entryFor(req, opts));
}

/**
 * Writes the entry before the action and refuses the action when it can't (503): for what
 * is signed, which must never happen without its record. Same options as auditLog.
 */
async function auditLogOrRefuse(req, opts) {
  try {
    await AuditLog.create(entryFor(req, opts));
  } catch (error) {
    console.error('Failed to write audit log, action refused:', error.message);
    throw new APIError('This needs its record in the audit log, and the log could not be written just now. Nothing was changed: try again in a moment, and tell your administrator if it keeps happening.', 503, 'AUDIT_LOG_UNAVAILABLE');
  }
}

/**
 * Log an audit event without an Express request context.
 * Useful for system-level events (migrations, scheduled tasks).
 */
function auditLogSystem({
  action,
  category = 'system',
  entityType,
  entityId = null,
  entityName = null,
  before = null,
  after = null,
  reason = null,
  performedBy,
  performedByName = 'system'
}) {
  AuditLog.log({
    action,
    category,
    entityType,
    entityId,
    entityName,
    performedBy,
    performedByName,
    performedByRole: 'system',
    isSuperAdmin: false,
    before,
    after,
    metadata: { reason }
  });
}

module.exports = { auditLog, auditLogOrRefuse, auditLogSystem };
