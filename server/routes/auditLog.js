// routes/auditLog.js
// The trail: who changed what, when and why. The app writes it whatever is switched on
// (utils/auditLogger.js); this is its reader, part of the core. Records are never changed
// or deleted here.
//
//   GET /api/audit-log           VIEW_AUDIT_LOG     the log, newest first, filtered
//   GET /api/audit-log/choices   VIEW_AUDIT_LOG     the actions and categories a filter offers
//   GET /api/audit-log/export    EXPORT_AUDIT_LOG   a date range as a spreadsheet (or JSON)

const express = require('express');
const router = express.Router();
const { query, validationResult } = require('express-validator');
const { auth } = require('../middleware/auth');
const { readOperationsLimiter } = require('../utils/rateLimitUtils');
const responsePatterns = require('../utils/responseHelper');
const { APIError, catchAsync } = require('../utils/APIError');
const { paginateQuery, buildDateRangeFilter } = require('../utils/queryHelpers');
const { emitSecurityEvent } = require('../utils/securityEventEmitter');
const { searchRegex } = require('../utils/textSearch');
const { csvText } = require('../utils/csvText');
const { AUDIT_ACTION, AUDIT_CATEGORY } = require('../constants/statusEnums');
const { DEFAULT_PAGE_SIZE_LARGE, MAX_PAGE_SIZE_LARGE, MAX_COMPLIANCE_QUERY } = require('../constants/pagination');
const AuditLog = require('../models/AuditLog');

router.use(readOperationsLimiter);

const refuseBadInput = (req, message) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) throw APIError.validation(message, errors.array());
};

router.get('/', [
  auth(['VIEW_AUDIT_LOG']),
  query('page').optional().isInt({ min: 1 }).toInt(),
  query('limit').optional().isInt({ min: 1, max: MAX_PAGE_SIZE_LARGE }).toInt(),
  query('action').optional().isIn(AUDIT_ACTION.values),
  query('category').optional().isIn(AUDIT_CATEGORY.values),
  query('entityType').optional().isString(),
  query('performedBy').optional().isMongoId(),
  query('startDate').optional().isISO8601(),
  query('endDate').optional().isISO8601(),
  query('search').optional().isString()
], catchAsync(async (req, res) => {
  refuseBadInput(req, 'Invalid query parameters');
  const { page = 1, limit = DEFAULT_PAGE_SIZE_LARGE, action, category, entityType, performedBy, startDate, endDate, search } = req.query;

  const filter = { ...buildDateRangeFilter(startDate, endDate) };
  if (action) filter.action = action;
  if (category) filter.category = category;
  if (entityType) filter.entityType = entityType;
  if (performedBy) filter.performedBy = performedBy;
  if (search) {
    filter.$or = [
      { entityName: searchRegex(search) },
      { performedByName: searchRegex(search) },
      { 'metadata.reason': searchRegex(search) }
    ];
  }

  const { items: logs, pagination } = await paginateQuery(AuditLog, filter, {
    page, limit, sort: { createdAt: -1 }, lean: true
  });

  responsePatterns.success(res, { logs, pagination }, 'Audit log retrieved successfully');
}));

// What the filters offer: every action and category the app records (constants/statusEnums.js)
router.get('/choices', auth(['VIEW_AUDIT_LOG']), (req, res) => {
  responsePatterns.success(res, { actions: AUDIT_ACTION.values, categories: AUDIT_CATEGORY.values });
});

const CSV_COLUMNS = ['Timestamp', 'Action', 'Category', 'Entity Type', 'Entity Name', 'Performed By', 'Role', 'Is Super Admin', 'Reason', 'IP Address'];

router.get('/export', [
  auth(['EXPORT_AUDIT_LOG']),
  query('startDate').isISO8601().withMessage('Start date is required (ISO 8601)'),
  query('endDate').isISO8601().withMessage('End date is required (ISO 8601)'),
  query('format').optional().isIn(['json', 'csv']).withMessage('Format must be json or csv'),
  query('action').optional().isIn(AUDIT_ACTION.values),
  query('category').optional().isIn(AUDIT_CATEGORY.values)
], catchAsync(async (req, res) => {
  refuseBadInput(req, 'Invalid export parameters');
  const { startDate, endDate, format = 'json', action, category } = req.query;

  const filter = { createdAt: { $gte: new Date(startDate), $lte: new Date(endDate) } };
  if (action) filter.action = action;
  if (category) filter.category = category;

  const logs = await AuditLog.find(filter).sort({ createdAt: -1 }).limit(MAX_COMPLIANCE_QUERY).lean();

  // Taking the trail out of the app is itself recorded
  emitSecurityEvent(req, {
    eventType: 'data_export',
    severity: 'info',
    description: `Audit log exported (${format}, ${logs.length} records, ${startDate} to ${endDate})`,
    details: { format, recordCount: logs.length, startDate, endDate }
  });

  if (format === 'csv') {
    const rows = logs.map(log => ({
      Timestamp: new Date(log.createdAt).toISOString(), Action: log.action, Category: log.category,
      'Entity Type': log.entityType, 'Entity Name': log.entityName,
      'Performed By': log.performedByName, Role: log.performedByRole, 'Is Super Admin': log.isSuperAdmin,
      Reason: log.metadata?.reason, 'IP Address': log.metadata?.ip
    }));
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename="audit-log-${startDate}-to-${endDate}.csv"`);
    return res.send(csvText(CSV_COLUMNS, rows));
  }

  return responsePatterns.success(res, { logs, count: logs.length, dateRange: { startDate, endDate } }, 'Audit log exported successfully');
}));

module.exports = router;
