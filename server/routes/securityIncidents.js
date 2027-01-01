// routes/securityIncidents.js — Security Incident Escalation & Response
const express = require('express');
const router = express.Router();
const { auth } = require('../middleware/auth');
const { readOperationsLimiter, writeOperationsLimiter } = require('../utils/rateLimitUtils');
const responsePatterns = require('../utils/responseHelper');
const { APIError, catchAsync } = require('../utils/APIError');
const { query, param, body } = require('express-validator');
const { auditLog } = require('../utils/auditLogger');
const { validateRequest } = require('../middleware/validateRequest');
const SecurityIncident = require('../models/SecurityIncident');
const User = require('../models/User');
const { SECURITY_INCIDENT_STATUS, SECURITY_INCIDENT_PRIORITY } = require('../constants/statusEnums');
const { DEFAULT_PAGE, DEFAULT_PAGE_SIZE_LARGE } = require('../constants/pagination');

const USER_POPULATE = 'name email';

// GET / — Paginated, filterable incident list
router.get('/', [
  readOperationsLimiter,
  auth(['VIEW_SECURITY_INCIDENTS']),
  query('page').optional().isInt({ min: 1 }).toInt(),
  query('limit').optional().isInt({ min: 1, max: 200 }).toInt(),
  query('status').optional().isIn(SECURITY_INCIDENT_STATUS.values),
  query('priority').optional().isIn(SECURITY_INCIDENT_PRIORITY.values),
  query('assignedTo').optional().isMongoId(),
  query('escalated').optional().isBoolean().toBoolean(),
  query('ackSlaBreached').optional().isBoolean().toBoolean(),
  query('startDate').optional().isISO8601(),
  query('endDate').optional().isISO8601(),
  validateRequest
], catchAsync(async (req, res) => {
  const {
    page = DEFAULT_PAGE,
    limit = DEFAULT_PAGE_SIZE_LARGE,
    status,
    priority,
    assignedTo,
    escalated,
    ackSlaBreached,
    startDate,
    endDate
  } = req.query;

  const filter = { deletedAt: null };
  if (status) filter.status = status;
  if (priority) filter.priority = priority;
  if (assignedTo) filter.assignedTo = assignedTo;
  if (escalated !== undefined) filter.escalated = escalated;
  if (ackSlaBreached !== undefined) filter.ackSlaBreached = ackSlaBreached;
  if (startDate || endDate) {
    filter.createdAt = {};
    if (startDate) filter.createdAt.$gte = new Date(startDate);
    if (endDate) filter.createdAt.$lte = new Date(endDate);
  }

  const total = await SecurityIncident.countDocuments(filter);
  const incidents = await SecurityIncident.find(filter)
    .populate('assignedTo', USER_POPULATE)
    .populate('acknowledgedBy', USER_POPULATE)
    .populate('resolvedBy', USER_POPULATE)
    .populate('closedBy', USER_POPULATE)
    .sort({ createdAt: -1 })
    .skip((page - 1) * limit)
    .limit(limit)
    .lean({ virtuals: true });

  responsePatterns.success(res, {
    incidents,
    pagination: { page, limit, total, pages: Math.ceil(total / limit) }
  }, 'Security incidents retrieved');
}));

// GET /summary — Dashboard aggregates
router.get('/summary', [
  readOperationsLimiter,
  auth(['VIEW_SECURITY_INCIDENTS'])
], catchAsync(async (req, res) => {
  const filter = { deletedAt: null };

  const [byStatus, byPriority, slaBreached, escalatedCount, totalOpen] = await Promise.all([
    SecurityIncident.aggregate([
      { $match: filter },
      { $group: { _id: '$status', count: { $sum: 1 } } }
    ]),
    SecurityIncident.aggregate([
      { $match: filter },
      { $group: { _id: '$priority', count: { $sum: 1 } } }
    ]),
    SecurityIncident.countDocuments({
      ...filter,
      $or: [{ ackSlaBreached: true }, { resolveSlaBreached: true }],
      status: { $nin: ['resolved', 'closed'] }
    }),
    SecurityIncident.countDocuments({ ...filter, escalated: true, status: { $nin: ['resolved', 'closed'] } }),
    SecurityIncident.countDocuments({ ...filter, status: { $in: ['open', 'acknowledged', 'investigating'] } })
  ]);

  const statusCounts = {};
  for (const s of SECURITY_INCIDENT_STATUS.values) {
    statusCounts[s] = byStatus.find(e => e._id === s)?.count || 0;
  }

  const priorityCounts = {};
  for (const p of SECURITY_INCIDENT_PRIORITY.values) {
    priorityCounts[p] = byPriority.find(e => e._id === p)?.count || 0;
  }

  responsePatterns.success(res, {
    byStatus: statusCounts,
    byPriority: priorityCounts,
    slaBreached,
    escalated: escalatedCount,
    totalOpen,
    total: Object.values(statusCounts).reduce((a, b) => a + b, 0)
  }, 'Security incident summary retrieved');
}));

// GET /:id — Single incident with linked events
router.get('/:id', [
  readOperationsLimiter,
  auth(['VIEW_SECURITY_INCIDENTS']),
  param('id').isMongoId(),
  validateRequest
], catchAsync(async (req, res) => {
  const incident = await SecurityIncident.findOne({ _id: req.params.id, deletedAt: null })
    .populate('securityEvents')
    .populate('assignedTo', USER_POPULATE)
    .populate('assignedBy', USER_POPULATE)
    .populate('acknowledgedBy', USER_POPULATE)
    .populate('resolvedBy', USER_POPULATE)
    .populate('closedBy', USER_POPULATE)
    .populate('lastUpdatedBy', USER_POPULATE);

  if (!incident) throw APIError.notFound('Security incident not found');

  responsePatterns.success(res, { incident }, 'Security incident retrieved');
}));

// PUT /:id/acknowledge — open → acknowledged
router.put('/:id/acknowledge', [
  writeOperationsLimiter,
  auth(['MANAGE_SECURITY_INCIDENTS']),
  param('id').isMongoId(),
  validateRequest
], catchAsync(async (req, res) => {
  const incident = await SecurityIncident.findOne({ _id: req.params.id, deletedAt: null });
  if (!incident) throw APIError.notFound('Security incident not found');

  if (incident.status !== SECURITY_INCIDENT_STATUS.OPEN) {
    throw APIError.validation(`Cannot acknowledge incident in "${incident.status}" status`);
  }

  const before = { status: incident.status, acknowledgedBy: null };

  incident.status = SECURITY_INCIDENT_STATUS.ACKNOWLEDGED;
  incident.acknowledgedBy = req.user.id;
  incident.acknowledgedAt = new Date();
  incident.lastUpdatedBy = req.user.id;
  await incident.save();

  auditLog(req, {
    action: 'UPDATE',
    category: 'compliance',
    entityType: 'SecurityIncident',
    entityId: incident._id,
    entityName: incident.incidentNumber,
    before,
    after: { status: incident.status, acknowledgedBy: req.user.id, acknowledgedAt: incident.acknowledgedAt }
  });

  responsePatterns.success(res, { incident }, 'Security incident acknowledged');
}));

// PUT /:id/assign — Assign to a user
router.put('/:id/assign', [
  writeOperationsLimiter,
  auth(['MANAGE_SECURITY_INCIDENTS']),
  param('id').isMongoId(),
  body('assignedTo').isMongoId().withMessage('Valid user ID is required'),
  validateRequest
], catchAsync(async (req, res) => {
  const incident = await SecurityIncident.findOne({ _id: req.params.id, deletedAt: null });
  if (!incident) throw APIError.notFound('Security incident not found');

  if (incident.status === SECURITY_INCIDENT_STATUS.CLOSED) {
    throw APIError.validation('Cannot assign a closed incident');
  }

  const assignee = await User.findById(req.body.assignedTo).select('name email');
  if (!assignee) throw APIError.notFound('Assignee user not found');

  const before = { assignedTo: incident.assignedTo, status: incident.status };

  incident.assignedTo = req.body.assignedTo;
  incident.assignedBy = req.user.id;
  incident.assignedAt = new Date();
  incident.lastUpdatedBy = req.user.id;

  // Auto-transition to investigating if currently acknowledged
  if (incident.status === SECURITY_INCIDENT_STATUS.ACKNOWLEDGED) {
    incident.status = SECURITY_INCIDENT_STATUS.INVESTIGATING;
  }

  await incident.save();

  auditLog(req, {
    action: 'UPDATE',
    category: 'compliance',
    entityType: 'SecurityIncident',
    entityId: incident._id,
    entityName: incident.incidentNumber,
    before,
    after: { assignedTo: assignee._id, assignedBy: req.user.id, status: incident.status }
  });

  responsePatterns.success(res, { incident }, `Incident assigned to ${assignee.name}`);
}));

// PUT /:id/resolve — Root cause + remediation → resolved
router.put('/:id/resolve', [
  writeOperationsLimiter,
  auth(['MANAGE_SECURITY_INCIDENTS']),
  param('id').isMongoId(),
  body('rootCause').trim().notEmpty().withMessage('Root cause is required').isLength({ max: 1000 }),
  body('remediationSteps').optional().isArray(),
  body('remediationSteps.*').optional().isString().isLength({ max: 500 }),
  body('preventiveMeasures').optional().trim().isLength({ max: 1000 }),
  validateRequest
], catchAsync(async (req, res) => {
  const incident = await SecurityIncident.findOne({ _id: req.params.id, deletedAt: null });
  if (!incident) throw APIError.notFound('Security incident not found');

  const allowedStatuses = [SECURITY_INCIDENT_STATUS.ACKNOWLEDGED, SECURITY_INCIDENT_STATUS.INVESTIGATING];
  if (!allowedStatuses.includes(incident.status)) {
    throw APIError.validation(`Cannot resolve incident in "${incident.status}" status. Must be acknowledged or investigating.`);
  }

  const before = { status: incident.status };

  incident.status = SECURITY_INCIDENT_STATUS.RESOLVED;
  incident.rootCause = req.body.rootCause;
  incident.remediationSteps = req.body.remediationSteps || [];
  incident.preventiveMeasures = req.body.preventiveMeasures || null;
  incident.resolvedBy = req.user.id;
  incident.resolvedAt = new Date();
  incident.lastUpdatedBy = req.user.id;
  await incident.save();

  auditLog(req, {
    action: 'UPDATE',
    category: 'compliance',
    entityType: 'SecurityIncident',
    entityId: incident._id,
    entityName: incident.incidentNumber,
    before,
    after: { status: 'resolved', rootCause: incident.rootCause, resolvedBy: req.user.id }
  });

  responsePatterns.success(res, { incident }, 'Security incident resolved');
}));

// PUT /:id/close — Closure notes → closed
router.put('/:id/close', [
  writeOperationsLimiter,
  auth(['MANAGE_SECURITY_INCIDENTS']),
  param('id').isMongoId(),
  body('closureNotes').optional().trim().isLength({ max: 500 }),
  validateRequest
], catchAsync(async (req, res) => {
  const incident = await SecurityIncident.findOne({ _id: req.params.id, deletedAt: null });
  if (!incident) throw APIError.notFound('Security incident not found');

  if (incident.status !== SECURITY_INCIDENT_STATUS.RESOLVED) {
    throw APIError.validation(`Cannot close incident in "${incident.status}" status. Must be resolved first.`);
  }

  const before = { status: incident.status };

  incident.status = SECURITY_INCIDENT_STATUS.CLOSED;
  incident.closedBy = req.user.id;
  incident.closedAt = new Date();
  incident.closureNotes = req.body.closureNotes || null;
  incident.lastUpdatedBy = req.user.id;
  await incident.save();

  auditLog(req, {
    action: 'UPDATE',
    category: 'compliance',
    entityType: 'SecurityIncident',
    entityId: incident._id,
    entityName: incident.incidentNumber,
    before,
    after: { status: 'closed', closedBy: req.user.id, closedAt: incident.closedAt }
  });

  responsePatterns.success(res, { incident }, 'Security incident closed');
}));

// POST /check-escalations — SLA breach check (cron-callable)
router.post('/check-escalations', [
  writeOperationsLimiter,
  auth(['MANAGE_SECURITY_INCIDENTS'])
], catchAsync(async (req, res) => {
  const now = new Date();

  // Check acknowledgment SLA breaches on open incidents
  const ackBreached = await SecurityIncident.updateMany(
    {
      deletedAt: null,
      status: SECURITY_INCIDENT_STATUS.OPEN,
      ackSlaBreached: false,
      ackSlaDeadline: { $lt: now }
    },
    {
      $set: { ackSlaBreached: true, escalated: true, escalatedAt: now }
    }
  );

  // Check resolution SLA breaches on non-resolved/closed incidents
  const resolveBreached = await SecurityIncident.updateMany(
    {
      deletedAt: null,
      status: { $in: ['open', 'acknowledged', 'investigating'] },
      resolveSlaBreached: false,
      resolveSlaDeadline: { $lt: now }
    },
    {
      $set: { resolveSlaBreached: true, escalated: true, escalatedAt: now }
    }
  );

  const totalEscalated = (ackBreached.modifiedCount || 0) + (resolveBreached.modifiedCount || 0);

  if (totalEscalated > 0) {
    auditLog(req, {
      action: 'SLA_ESCALATION',
      category: 'compliance',
      entityType: 'SecurityIncident',
      after: {
        ackBreached: ackBreached.modifiedCount || 0,
        resolveBreached: resolveBreached.modifiedCount || 0
      }
    });

    // Emit real-time update
    if (req.app?.locals?.io) {
      const { emitRealTimeUpdate } = require('../utils/realTimeUpdates');
      emitRealTimeUpdate(req.app.locals.io, 'SECURITY_INCIDENT_ESCALATED', {
        ackBreached: ackBreached.modifiedCount || 0,
        resolveBreached: resolveBreached.modifiedCount || 0,
        totalEscalated
      }, 'dashboard');
    }
  }

  responsePatterns.success(res, {
    ackBreached: ackBreached.modifiedCount || 0,
    resolveBreached: resolveBreached.modifiedCount || 0,
    totalEscalated
  }, totalEscalated > 0
    ? `${totalEscalated} incident(s) escalated due to SLA breach`
    : 'No SLA breaches detected'
  );
}));

module.exports = router;
