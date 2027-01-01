// server/routes/analytics.js
// Issue analytics: where problems come from and how fast they get fixed.
// The numbers are worked out in services/issueAnalyticsService.js, which Merlin uses too.
//
// GET /api/analytics/issues   VIEW_ANALYTICS
//   ?startDate&endDate   ISO dates (default: the last 28 days, at most 366 days)
//   &lineId&stationId&shift   optional filters (shift: first | second | third)
//
// GET /api/analytics/issues/knowledge   VIEW_KNOWLEDGE_REPORT
// GET /api/analytics/line-year?lineId=   VIEW_ANALYTICS (twelve months of one line)
// GET /api/analytics/issues/list   VIEW_ANALYTICS
//   the same filters plus &problem=<name> or &rootCause=<key>: the issues behind one bar

const express = require('express');
const router = express.Router();
const { query, validationResult } = require('express-validator');
const { auth } = require('../middleware/auth');
const { readOperationsLimiter } = require('../utils/rateLimitUtils');
const responsePatterns = require('../utils/responseHelper');
const { APIError, catchAsync } = require('../utils/APIError');
const { isShiftKey } = require('../config/timezone.config');
const { getIssueAnalytics, getIssueList, getKnowledgeReport } = require('../services/issueAnalyticsService');

const issueAnalyticsValidators = [
  query('startDate').optional().isISO8601().withMessage('Invalid start date'),
  query('endDate').optional().isISO8601().withMessage('Invalid end date'),
  query('lineId').optional().isMongoId().withMessage('Invalid line ID'),
  query('stationId').optional().isMongoId().withMessage('Invalid station ID'),
  query('shift').optional().custom(isShiftKey).withMessage('Invalid shift'),
  // The issues of trial runs are counted apart: runs=trial asks for those only
  query('runs').optional().isIn(['trial']).withMessage('runs is "trial" or left out')
];

router.get('/issues', [
  auth(['VIEW_ANALYTICS']),
  readOperationsLimiter,
  ...issueAnalyticsValidators
], catchAsync(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw APIError.badRequest(errors.array()[0].msg);
  }

  const { startDate, endDate, lineId, stationId, shift, runs } = req.query;
  let analytics;
  try {
    analytics = await getIssueAnalytics({ startDate, endDate, lineId, stationId, shift, runs });
  } catch (err) {
    if (err instanceof RangeError) throw APIError.badRequest(err.message);
    throw err;
  }

  return responsePatterns.success(res, analytics, 'Issue analytics retrieved');
}));

// GET /api/analytics/line-year?lineId=   VIEW_ANALYTICS
// Twelve months of one line, month by month, with the year's totals (services/lineYearService.js)
router.get('/line-year', [auth(['VIEW_ANALYTICS']), readOperationsLimiter], catchAsync(async (req, res) => {
  return responsePatterns.success(res, await require('../services/lineYearService').year(req.query.lineId), 'A line over twelve months');
}));

// GET /api/analytics/issues/knowledge   VIEW_KNOWLEDGE_REPORT
// "Who can fix what": the lines and problems fixed several times in the period with the people
// who fixed them, the ones resting on one person first. It names people, so it has its own
// permission and does not come with the analytics.
router.get('/issues/knowledge', [
  auth(['VIEW_KNOWLEDGE_REPORT']),
  readOperationsLimiter,
  ...issueAnalyticsValidators
], catchAsync(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw APIError.badRequest(errors.array()[0].msg);
  }
  const { startDate, endDate, lineId, stationId, shift, runs } = req.query;
  let report;
  try {
    report = await getKnowledgeReport({ startDate, endDate, lineId, stationId, shift, runs });
  } catch (err) {
    if (err instanceof RangeError) throw APIError.badRequest(err.message);
    throw err;
  }
  return responsePatterns.success(res, report, 'Who can fix what');
}));

router.get('/issues/list', [
  auth(['VIEW_ANALYTICS']),
  readOperationsLimiter,
  ...issueAnalyticsValidators,
  query('problem').optional().isString().isLength({ max: 200 }).withMessage('Invalid problem'),
  query('problemId').optional().isString().isLength({ max: 260 }).withMessage('Invalid problem'),
  query('rootCause').optional().isString().isLength({ max: 100 }).withMessage('Invalid root cause')
], catchAsync(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw APIError.badRequest(errors.array()[0].msg);
  }

  const { startDate, endDate, lineId, stationId, shift, runs, problem, problemId, rootCause } = req.query;
  if ([problem, problemId, rootCause].filter(v => v !== undefined).length !== 1) {
    throw APIError.badRequest('Give either a problem or a root cause');
  }
  let list;
  try {
    list = await getIssueList({ startDate, endDate, lineId, stationId, shift, runs, problem, problemId, rootCause });
  } catch (err) {
    if (err instanceof RangeError) throw APIError.badRequest(err.message);
    throw err;
  }

  return responsePatterns.success(res, list, 'Issues retrieved');
}));

module.exports = router;
