// routes/securityEvents.js — Security Event Monitoring
const express = require('express');
const router = express.Router();
const { auth } = require('../middleware/auth');
const { readOperationsLimiter, writeOperationsLimiter } = require('../utils/rateLimitUtils');
const responsePatterns = require('../utils/responseHelper');
const { APIError, catchAsync } = require('../utils/APIError');
const { query, param, body } = require('express-validator');
const { auditLog } = require('../utils/auditLogger');
const { emitSecurityEvent } = require('../utils/securityEventEmitter');
const { csvText } = require('../utils/csvText');
const { validateRequest } = require('../middleware/validateRequest');
const SecurityEvent = require('../models/SecurityEvent');
const { DEFAULT_PAGE, DEFAULT_PAGE_SIZE_LARGE, MAX_COMPLIANCE_QUERY } = require('../constants/pagination');

// GET /security-events — Paginated, filterable security event list
router.get('/', [
  readOperationsLimiter,
  auth(['VIEW_COMPLIANCE_REPORTS']),
  query('page').optional().isInt({ min: 1 }).toInt(),
  query('limit').optional().isInt({ min: 1, max: 200 }).toInt(),
  query('eventType').optional().isIn(SecurityEvent.SECURITY_EVENT_TYPES),
  query('severity').optional().isIn(SecurityEvent.SECURITY_SEVERITIES),
  query('acknowledged').optional().isBoolean().toBoolean(),
  query('userId').optional().isMongoId(),
  query('startDate').optional().isISO8601(),
  query('endDate').optional().isISO8601(),
  validateRequest
], catchAsync(async (req, res) => {
  const {
    page = DEFAULT_PAGE,
    limit = DEFAULT_PAGE_SIZE_LARGE,
    eventType,
    severity,
    acknowledged,
    userId,
    startDate,
    endDate
  } = req.query;

  const filter = { deletedAt: null };
  if (eventType) filter.eventType = eventType;
  if (severity) filter.severity = severity;
  if (acknowledged !== undefined) filter.acknowledged = acknowledged;
  if (userId) filter.userId = userId;
  if (startDate || endDate) {
    filter.createdAt = {};
    if (startDate) filter.createdAt.$gte = new Date(startDate);
    if (endDate) filter.createdAt.$lte = new Date(endDate);
  }

  const total = await SecurityEvent.countDocuments(filter);
  const events = await SecurityEvent.find(filter)
    .populate('userId', 'name email')
    .populate('acknowledgedBy', 'name email')
    .sort({ createdAt: -1 })
    .skip((page - 1) * limit)
    .limit(limit)
    .lean();

  responsePatterns.success(res, {
    events,
    pagination: { page, limit, total, pages: Math.ceil(total / limit) }
  }, 'Security events retrieved');
}));

// GET /security-events/summary — Aggregate counts for dashboard cards
router.get('/summary', [
  readOperationsLimiter,
  auth(['VIEW_COMPLIANCE_REPORTS'])
], catchAsync(async (req, res) => {
  const filter = { deletedAt: null };

  const [bySeverity, byType, unacknowledged, last24h] = await Promise.all([
    SecurityEvent.aggregate([
      { $match: filter },
      { $group: { _id: '$severity', count: { $sum: 1 } } }
    ]),
    SecurityEvent.aggregate([
      { $match: filter },
      { $group: { _id: '$eventType', count: { $sum: 1 } } }
    ]),
    SecurityEvent.countDocuments({ ...filter, acknowledged: false }),
    SecurityEvent.countDocuments({ ...filter, createdAt: { $gte: new Date(Date.now() - 24 * 60 * 60 * 1000) } })
  ]);

  const severityCounts = {};
  for (const s of SecurityEvent.SECURITY_SEVERITIES) {
    severityCounts[s] = bySeverity.find(e => e._id === s)?.count || 0;
  }

  const typeCounts = {};
  for (const entry of byType) {
    typeCounts[entry._id] = entry.count;
  }

  responsePatterns.success(res, {
    bySeverity: severityCounts,
    byType: typeCounts,
    unacknowledged,
    last24h,
    total: Object.values(severityCounts).reduce((a, b) => a + b, 0)
  }, 'Security event summary retrieved');
}));

// PUT /security-events/:id/acknowledge — Acknowledge a security event
router.put('/:id/acknowledge', [
  writeOperationsLimiter,
  auth(['MANAGE_COMPLIANCE']),
  param('id').isMongoId(),
  body('resolution').optional().isString().isLength({ max: 500 }),
  validateRequest
], catchAsync(async (req, res) => {
  const event = await SecurityEvent.findOne({ _id: req.params.id, deletedAt: null });
  if (!event) throw APIError.notFound('Security event not found');

  const before = { acknowledged: event.acknowledged, resolution: event.resolution };

  event.acknowledged = true;
  event.acknowledgedBy = req.user.id;
  event.acknowledgedByName = req.user.name;
  event.acknowledgedAt = new Date();
  event.resolution = req.body.resolution || null;
  await event.save();

  auditLog(req, {
    action: 'UPDATE',
    category: 'compliance',
    entityType: 'SecurityEvent',
    entityId: event._id,
    entityName: event.eventType,
    before,
    after: { acknowledged: true, resolution: event.resolution, acknowledgedBy: req.user.id }
  });

  responsePatterns.success(res, { event }, 'Security event acknowledged');
}));

// GET /security-events/export — CSV/JSON export
router.get('/export', [
  readOperationsLimiter,
  auth(['EXPORT_COMPLIANCE_DATA']),
  query('format').optional().isIn(['json', 'csv']).default('csv'),
  query('startDate').optional().isISO8601(),
  query('endDate').optional().isISO8601(),
  query('severity').optional().isIn(SecurityEvent.SECURITY_SEVERITIES),
  validateRequest
], catchAsync(async (req, res) => {
  const { format = 'csv', startDate, endDate, severity } = req.query;

  const filter = { deletedAt: null };
  if (severity) filter.severity = severity;
  if (startDate || endDate) {
    filter.createdAt = {};
    if (startDate) filter.createdAt.$gte = new Date(startDate);
    if (endDate) filter.createdAt.$lte = new Date(endDate);
  }

  const events = await SecurityEvent.find(filter)
    .sort({ createdAt: -1 })
    .limit(MAX_COMPLIANCE_QUERY)
    .lean();

  auditLog(req, {
    action: 'EXPORT_GENERATED',
    category: 'compliance',
    entityType: 'SecurityEvent',
    after: { format, count: events.length, startDate, endDate }
  });

  emitSecurityEvent(req, {
    eventType: 'DATA_EXPORT',
    severity: 'info',
    description: `Security events exported (${format}, ${events.length} records)`,
    details: { format, recordCount: events.length, startDate, endDate }
  });

  if (format === 'json') {
    return responsePatterns.success(res, { events, count: events.length }, 'Security events exported');
  }

  // CSV export
  const columns = ['Timestamp', 'Event Type', 'Severity', 'Description', 'User', 'Role', 'IP', 'Path', 'Acknowledged', 'Resolution'];
  const rows = events.map(e => ({
    Timestamp: e.createdAt?.toISOString(),
    'Event Type': e.eventType,
    Severity: e.severity,
    Description: e.description,
    User: e.userName,
    Role: e.userRole,
    IP: e.ip,
    Path: e.requestPath,
    Acknowledged: e.acknowledged ? 'Yes' : 'No',
    Resolution: e.resolution
  }));

  res.setHeader('Content-Type', 'text/csv');
  res.setHeader('Content-Disposition', `attachment; filename=security-events-${new Date().toISOString().split('T')[0]}.csv`);
  res.send(csvText(columns, rows));
}));

module.exports = router;
