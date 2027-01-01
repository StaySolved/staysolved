// routes/quality.js - the quality page: holds to answer, product on hold, dispositions and
// the analytics. A hold is its own record (models/Hold.js); services/holdService.js reads
// and writes it. A row is an issue with its hold at `qualityHold`, or a hold with no issue.

const express = require('express');
const router = express.Router();
const mongoose = require('mongoose');
const { validationResult, body, param, query } = require('express-validator');

const { auth } = require('../middleware/auth');
const { readOperationsLimiter, writeOperationsLimiter } = require('../utils/rateLimitUtils');
const responsePatterns = require('../utils/responseHelper');
const { APIError, catchAsync } = require('../utils/APIError');
const { logger } = require('../utils/errorHandler');
const { emitRealTimeUpdate } = require('../utils/realTimeUpdates');
const { auditLog } = require('../utils/auditLogger');

const Hold = require('../models/Hold');
const holdService = require('../services/holdService');
const { requireElectronicSignature } = require('../middleware/electronicSignature');
require('../models/Tooling'); // registered for the tooling look-ups below
const { DEFAULT_PAGE_SIZE } = require('../constants/pagination');
const { ISSUE_STATUS } = require('../constants/statusEnums');

// ==================== HELPER FUNCTIONS ====================

// Only to the Quality Overview's room, which only people who may see holds join: the
// default room reaches every signed-in screen, and only the Quality Overview reads these
const emitUpdate = (req, eventType, data) => {
  const io = req.app.locals.io;
  if (io) emitRealTimeUpdate(io, eventType, data, 'quality_dashboard');
};

const { getFacilityTimezone } = require('../config/timezone.config');

// A disposition is one of the plant's (the list "dispositions", config/lists.js): the ones
// that are offered are taken; what each counts as is what the numbers below add up
const listService = require('../services/listService');
const isDisposition = async (value) => {
  if (!(await listService.entries('dispositions')).some(entry => entry.key === value)) throw new Error('Invalid disposition status');
  return true;
};
/** The keys of the plant's dispositions that count as one meaning (switched-off ones too) */
async function dispositionKeys() {
  const all = await listService.entries('dispositions', { all: true });
  const keysOf = means => all.filter(entry => entry.means === means).map(entry => entry.key);
  return { all, scrapped: keysOf('scrapped'), reworked: keysOf('reworked'), released: keysOf('released') };
}

// ==================== QUALITY DASHBOARD ENDPOINTS ====================

/**
 * GET /api/quality/dashboard
 * Get quality dashboard summary statistics
 */
router.get('/dashboard', [
  auth(['VIEW_QUALITY_DASHBOARD']),
  readOperationsLimiter
], catchAsync(async (req, res) => {
  const startTime = Date.now();
  
  // With the calls for quality that wait now (a kind of call the plant says quality answers)
  const [summary, calls] = await Promise.all([holdService.summary(), require('../services/callKindService').openForQuality()]);
  summary.calls = calls.length;

  logger.info('Quality dashboard summary retrieved', {
    userId: req.user.id,
    ...summary,
    queryTime: Date.now() - startTime
  });

  responsePatterns.success(res, {
    summary,
    calls,
    retrievedAt: new Date()
  }, 'Quality dashboard summary retrieved successfully');
}));

/**
 * GET /api/quality/issues/needs-followup
 * Get quality issues that need follow-up (hold info not completed)
 */
router.get('/issues/needs-followup', [
  auth(['VIEW_QUALITY_DASHBOARD']),
  readOperationsLimiter,
  query('lineId').optional().isMongoId().withMessage('Invalid line ID')
], catchAsync(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw APIError.validation('Invalid query parameters', errors.array());
  }

  const startTime = Date.now();
  const { lineId } = req.query;
  const options = lineId ? { lineId } : {};
  
  const issues = await holdService.needingFollowUp(options);

  logger.info('Quality issues needing follow-up retrieved', {
    userId: req.user.id,
    count: issues.length,
    lineFilter: lineId || 'all',
    queryTime: Date.now() - startTime
  });

  responsePatterns.success(res, {
    issues,
    count: issues.length
  }, 'Quality issues needing follow-up retrieved successfully');
}));

/**
 * GET /api/quality/issues/not-on-hold
 * Get quality issues where product is NOT on hold (with reason)
 */
router.get('/issues/not-on-hold', [
  auth(['VIEW_QUALITY_DASHBOARD']),
  readOperationsLimiter,
  query('lineId').optional().isMongoId().withMessage('Invalid line ID')
], catchAsync(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw APIError.validation('Invalid query parameters', errors.array());
  }

  const startTime = Date.now();
  const { lineId } = req.query;
  const options = lineId ? { lineId } : {};
  
  const issues = await holdService.notOnHold(options);

  logger.info('Quality issues not on hold retrieved', {
    userId: req.user.id,
    count: issues.length,
    lineFilter: lineId || 'all',
    queryTime: Date.now() - startTime
  });

  responsePatterns.success(res, {
    issues,
    count: issues.length
  }, 'Quality issues not on hold retrieved successfully');
}));

/**
 * GET /api/quality/issues/pending-disposition
 * Get quality issues with product on hold pending disposition
 */
router.get('/issues/pending-disposition', [
  auth(['VIEW_QUALITY_DASHBOARD']),
  readOperationsLimiter,
  query('lineId').optional().isMongoId().withMessage('Invalid line ID')
], catchAsync(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw APIError.validation('Invalid query parameters', errors.array());
  }

  const startTime = Date.now();
  const { lineId } = req.query;
  const options = lineId ? { lineId } : {};
  
  const issues = await holdService.pendingDisposition(options);

  logger.info('Quality issues pending disposition retrieved', {
    userId: req.user.id,
    count: issues.length,
    lineFilter: lineId || 'all',
    queryTime: Date.now() - startTime
  });

  responsePatterns.success(res, {
    issues,
    count: issues.length
  }, 'Quality issues pending disposition retrieved successfully');
}));

/**
 * GET /api/quality/issues/to-check-again
 * Holds with product that was sorted or reworked and waits to be checked again.
 */
router.get('/issues/to-check-again', [auth(['VIEW_QUALITY_DASHBOARD']), readOperationsLimiter], catchAsync(async (req, res) => {
  const issues = await holdService.toCheckAgain();
  responsePatterns.success(res, { issues, count: issues.length }, 'Product to check again');
}));

/**
 * PUT /api/quality/holds/:holdId/rechecks/:stepId   { good, bad, badStatus? }
 * Product sorted or reworked, checked again: how much was good, and what happens to the rest.
 */
router.put('/holds/:holdId/rechecks/:stepId', [
  auth(['APPROVE_QUALITY_HOLD']),
  writeOperationsLimiter,
  param('holdId').isMongoId().withMessage('Invalid hold'),
  param('stepId').isMongoId().withMessage('Invalid step')
], catchAsync(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) throw APIError.validation('Invalid hold or step', errors.array());
  const hold = await holdService.found(req.params.holdId);
  if (!hold) throw APIError.notFound('Hold not found');
  await holdService.recheck(hold, req.params.stepId, req.body, req.user.id);
  auditLog(req, { action: 'UPDATE', category: 'quality', entityType: 'Hold', entityId: hold._id, entityName: hold.title || null, after: { recheck: req.params.stepId, good: req.body.good, bad: req.body.bad, badStatus: req.body.badStatus || null } });
  responsePatterns.success(res, await holdService.row(hold.issue || hold._id), 'Checked again');
}));

/**
 * GET /api/quality/issues/:issueId
 * Get detailed quality hold information for a specific issue
 */
router.get('/issues/:issueId', [
  auth(['VIEW_QUALITY_DASHBOARD']),
  readOperationsLimiter,
  param('issueId').isMongoId().withMessage('Invalid issue ID')
], catchAsync(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw APIError.validation('Invalid issue ID', errors.array());
  }

  const startTime = Date.now();
  const { issueId } = req.params;

  // (the id of the issue, or of a hold that has no issue)
  const issue = await holdService.row(issueId);

  if (!issue) {
    throw APIError.notFound('No hold was found for that');
  }

  logger.info('Quality issue details retrieved', {
    userId: req.user.id,
    issueId,
    queryTime: Date.now() - startTime
  });

  responsePatterns.success(res, { issue }, 'Quality issue details retrieved successfully');
}));

/**
 * POST /api/quality/holds
 * Place a hold that comes from no issue: stock, a supplier's material, a customer complaint.
 * { title, source, line?, productNames?, location, estimatedQuantity?, holdTagNumber?,
 *   cleanPointIdentified?, cleanPointDescription? }
 */
router.post('/holds', [
  auth(['QUALITY_HOLD_RESPONSIBLE']),
  writeOperationsLimiter
], catchAsync(async (req, res) => {
  const hold = await holdService.place(req.body || {}, req.user);
  auditLog(req, {
    action: 'CREATE', category: 'quality', entityType: 'Hold', entityId: hold._id, entityName: `Hold - ${hold.title}`,
    after: { source: hold.source, location: hold.holdDetails?.location, products: hold.affectedProductNames }
  });
  emitUpdate(req, 'QUALITY_HOLD_UPDATED', { lineId: hold.line, holdId: hold._id, updatedBy: { id: req.user.id, name: req.user.name }, priority: 'MEDIUM' });
  responsePatterns.created(res, await holdService.row(hold._id), 'Hold placed');
}));

// ==================== DISPOSITION ENDPOINTS ====================

/**
 * PUT /api/quality/issues/:issueId/disposition
 * Disposition a quality hold (scrap, rework, release, etc.)
 */
router.put('/issues/:issueId/disposition', [
  auth(['APPROVE_QUALITY_HOLD']),
  writeOperationsLimiter,
  // Signed, where the plant's rule says a disposition is (Plant Settings > Rules)
  requireElectronicSignature('quality_disposition', { rule: 'signDispositions' }),
  param('issueId').isMongoId().withMessage('Invalid issue ID'),
  // Legacy validation - status required only if not using productDispositions
  body('status')
    .optional()
    .custom(isDisposition)
    .withMessage('Invalid disposition status'),
  body('quantityDispositioned')
    .optional()
    .trim()
    .isLength({ max: 100 }).withMessage('Quantity cannot exceed 100 characters'),
  body('notes')
    .optional()
    .trim()
    .isLength({ max: 1000 }).withMessage('Notes cannot exceed 1000 characters'),
  // New product-level disposition validation
  body('productDispositions')
    .optional()
    .isArray().withMessage('productDispositions must be an array'),
  body('productDispositions.*.productName')
    .optional()
    .trim()
    .notEmpty().withMessage('Product number is required'),
  body('productDispositions.*.dispositions')
    .optional()
    .isArray({ min: 1 }).withMessage('Each product must have at least one disposition'),
  body('productDispositions.*.dispositions.*.status')
    .optional()
    .custom(isDisposition)
    .withMessage('Invalid disposition status'),
  body('productDispositions.*.dispositions.*.quantity')
    .optional()
    .isInt({ min: 1 }).withMessage('Quantity must be a positive integer')
], catchAsync(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw APIError.validationWithGuidance(
      'Please fix the disposition details',
      errors.array(),
      ['Select a valid disposition status', 'Check field lengths']
    );
  }

  const startTime = Date.now();
  const { issueId } = req.params;
  const { status, quantityDispositioned, notes, productDispositions } = req.body;

  // Validate: either status (legacy) or productDispositions (new) must be provided
  if (!status && (!productDispositions || productDispositions.length === 0)) {
    throw APIError.validationWithGuidance(
      'Disposition data is required',
      [{ field: 'disposition', message: 'Either status or productDispositions must be provided' }],
      ['Provide either a single disposition status or per-product dispositions']
    );
  }

  // (the id of the issue, or of a hold that has no issue)
  const hold = await holdService.found(issueId);
  if (!hold) {
    throw APIError.validationWithGuidance(
      'This issue is not a quality-related issue',
      [{ field: 'issueId', message: 'Cannot disposition non-quality issue' }],
      ['Select a quality-related issue']
    );
  }
  const beforeSnapshot = { qualityHoldDisposition: hold.disposition?.status ? hold.toObject().disposition : null };

  // What happens to the product; it releases the hold (the service refuses one not on hold)
  await holdService.disposition(hold, { status, quantityDispositioned, notes, productDispositions }, req.user.id);
  const issue = await holdService.row(hold._id);

  // Determine disposition type for logging/events
  const isProductLevel = productDispositions && productDispositions.length > 0;
  const finalStatus = hold.disposition.status;

  // Audit log
  auditLog(req, {
    action: 'UPDATE',
    category: 'quality',
    entityType: 'Hold',
    entityId: hold._id,
    entityName: `Quality Disposition - ${issue.description || String(hold._id)}`,
    before: beforeSnapshot,
    after: {
      dispositionStatus: finalStatus,
      isProductLevel,
      productCount: isProductLevel ? productDispositions.length : 0,
      quantityDispositioned,
      notes
    }
  });

  // Emit real-time update
  emitUpdate(req, 'QUALITY_DISPOSITION_COMPLETED', {
    lineId: issue.line?._id,
    lineName: issue.line?.name,
    issueId,
    disposition: {
      status: finalStatus,
      isProductLevel,
      productCount: isProductLevel ? productDispositions.length : 0,
      quantityDispositioned,
      notes
    },
    dispositionedBy: {
      id: req.user.id,
      name: req.user.name
    },
    priority: 'MEDIUM'
  });

  logger.info('Quality hold dispositioned', {
    userId: req.user.id,
    issueId,
    dispositionStatus: finalStatus,
    isProductLevel,
    productCount: isProductLevel ? productDispositions.length : 0,
    queryTime: Date.now() - startTime
  });

  const populatedIssue = issue;

  responsePatterns.success(res, populatedIssue, 'Quality hold dispositioned successfully');
}));

// ==================== QUALITY ANALYTICS ENDPOINTS ====================

/**
 * GET /api/quality/analytics
 * Get comprehensive quality analytics data with date range filtering
 */
router.get('/analytics', [
  auth(['VIEW_QUALITY_DASHBOARD']),
  readOperationsLimiter,
  query('dateRange').optional().isIn(['7', '14', '30', '60', '90']).withMessage('Invalid date range'),
  query('lineId').optional().isMongoId().withMessage('Invalid line ID'),
  query('toolingId').optional().isMongoId().withMessage('Invalid tooling ID')
], catchAsync(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw APIError.validation('Invalid query parameters', errors.array());
  }

  const startTime = Date.now();
  const { dateRange = '30', lineId, toolingId } = req.query;
  const days = parseInt(dateRange);
  
  const endDate = new Date();
  const startDate = new Date();
  startDate.setDate(startDate.getDate() - days);

  // Base match for quality-related issues
  const baseMatch = {
    'qualityHold.isQualityRelated': true,
    createdAt: { $gte: startDate, $lte: endDate }
  };

  // Use 'new' keyword for ObjectId constructor (non-deprecated)
  if (lineId) {
    baseMatch.line = new mongoose.Types.ObjectId(lineId);
  }
  if (toolingId) {
    baseMatch['qualityHold.affectedTooling'] = new mongoose.Types.ObjectId(toolingId);
  }

  // What each of the plant's dispositions counts as
  const counted = await dispositionKeys();

  // Execute all analytics queries in parallel
  const [
    trendData,
    dispositionBreakdown,
    lineBreakdown,
    toolingBreakdown,
    productBreakdown,
    holdTimeMetrics,
    summaryStats
  ] = await Promise.all([
    // 1. Quality Issue Trends over time
    Hold.aggregate([
      ...holdService.asIssues(),
      { $match: baseMatch },
      {
        $group: {
          _id: {
            $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone: getFacilityTimezone() }
          },
          totalIssues: { $sum: 1 },
          holdCompleted: {
            $sum: { $cond: [{ $eq: ['$qualityHold.holdInfoCompleted', true] }, 1, 0] }
          },
          productOnHold: {
            $sum: { $cond: [{ $eq: ['$qualityHold.productOnHold', 'yes'] }, 1, 0] }
          },
          productNotOnHold: {
            $sum: { $cond: [{ $eq: ['$qualityHold.productOnHold', 'no'] }, 1, 0] }
          },
          dispositioned: {
            $sum: {
              $cond: [
                { $and: [
                  { $ne: ['$qualityHold.disposition.status', null] },
                  { $ne: ['$qualityHold.disposition.status', 'pending'] }
                ]},
                1,
                0
              ]
            }
          }
        }
      },
      { $sort: { '_id': 1 } }
    ]),

    // 2. Disposition Breakdown
    Hold.aggregate([
      ...holdService.asIssues(),
      { 
        $match: { 
          ...baseMatch,
          'qualityHold.disposition.status': { $exists: true, $ne: 'pending' }
        } 
      },
      {
        $group: {
          _id: '$qualityHold.disposition.status',
          count: { $sum: 1 }
        }
      },
      { $sort: { count: -1 } }
    ]),

    // 3. Issues by Line
    Hold.aggregate([
      ...holdService.asIssues(),
      { $match: baseMatch },
      {
        $lookup: {
          from: mongoose.model('Line').collection.name,
          localField: 'line',
          foreignField: '_id',
          as: 'lineInfo'
        }
      },
      { $unwind: '$lineInfo' },
      {
        $group: {
          _id: '$line',
          lineName: { $first: '$lineInfo.name' },
          totalIssues: { $sum: 1 },
          pendingFollowup: {
            $sum: { $cond: [{ $ne: ['$qualityHold.holdInfoCompleted', true] }, 1, 0] }
          },
          onHold: {
            $sum: { $cond: [{ $eq: ['$qualityHold.productOnHold', 'yes'] }, 1, 0] }
          },
          dispositioned: {
            $sum: {
              $cond: [
                { $and: [
                  { $ne: ['$qualityHold.disposition.status', null] },
                  { $ne: ['$qualityHold.disposition.status', 'pending'] }
                ]},
                1,
                0
              ]
            }
          }
        }
      },
      { $sort: { totalIssues: -1 } }
    ]),

    // 4. Issues by Tooling (Top 10)
    Hold.aggregate([
      ...holdService.asIssues(),
      { 
        $match: { 
          ...baseMatch,
          'qualityHold.affectedTooling': { $exists: true, $ne: null }
        } 
      },
      {
        $lookup: {
          // A tooling is a node of the tree: the same collection
          from: mongoose.model('Tooling').collection.name,
          localField: 'qualityHold.affectedTooling',
          foreignField: '_id',
          as: 'toolingInfo'
        }
      },
      { $unwind: '$toolingInfo' },
      {
        $group: {
          _id: '$qualityHold.affectedTooling',
          toolingName: { $first: '$toolingInfo.name' },
          totalIssues: { $sum: 1 },
          scrapped: {
            $sum: { $cond: [{ $in: ['$qualityHold.disposition.status', counted.scrapped] }, 1, 0] }
          },
          reworked: {
            $sum: { $cond: [{ $in: ['$qualityHold.disposition.status', counted.reworked] }, 1, 0] }
          },
          released: {
            $sum: { $cond: [{ $in: ['$qualityHold.disposition.status', counted.released] }, 1, 0] }
          }
        }
      },
      { $sort: { totalIssues: -1 } },
      { $limit: 10 }
    ]),

    // 5. Issues by Product Number (Top 10) - Handles both legacy and new product-level disposition data
    // Uses $facet to run two parallel pipelines and merge results
    Hold.aggregate([
      ...holdService.asIssues(),
      { 
        $match: { 
          ...baseMatch,
          'qualityHold.affectedProductNames': { $exists: true, $ne: [] }
        } 
      },
      {
        $facet: {
          // Pipeline 1: New product-level disposition data (has productDispositions)
          newFormat: [
            { $match: { 'qualityHold.productDispositions.0': { $exists: true } } },
            { $unwind: '$qualityHold.productDispositions' },
            { $unwind: '$qualityHold.productDispositions.dispositions' },
            {
              $group: {
                _id: '$qualityHold.productDispositions.productName',
                totalIssues: { $addToSet: '$_id' },
                scrappedQty: {
                  $sum: {
                    $cond: [
                      { $in: ['$qualityHold.productDispositions.dispositions.status', counted.scrapped] },
                      '$qualityHold.productDispositions.dispositions.quantity',
                      0
                    ]
                  }
                },
                reworkedQty: {
                  $sum: {
                    $cond: [
                      { $in: ['$qualityHold.productDispositions.dispositions.status', counted.reworked] },
                      '$qualityHold.productDispositions.dispositions.quantity',
                      0
                    ]
                  }
                },
                releasedQty: {
                  $sum: {
                    $cond: [
                      { $in: ['$qualityHold.productDispositions.dispositions.status', counted.released] },
                      '$qualityHold.productDispositions.dispositions.quantity',
                      0
                    ]
                  }
                },
                isNewFormat: { $first: true }
              }
            },
            {
              $project: {
                _id: 1,
                totalIssues: { $size: '$totalIssues' },
                scrappedQty: 1,
                reworkedQty: 1,
                releasedQty: 1,
                isNewFormat: 1
              }
            }
          ],
          // Pipeline 2: Legacy data (no productDispositions, uses issue-level disposition)
          legacyFormat: [
            { 
              $match: { 
                $or: [
                  { 'qualityHold.productDispositions': { $exists: false } },
                  { 'qualityHold.productDispositions': { $size: 0 } }
                ]
              } 
            },
            { $unwind: '$qualityHold.affectedProductNames' },
            {
              $group: {
                _id: '$qualityHold.affectedProductNames',
                totalIssues: { $sum: 1 },
                scrappedIssues: {
                  $sum: { $cond: [{ $in: ['$qualityHold.disposition.status', counted.scrapped] }, 1, 0] }
                },
                reworkedIssues: {
                  $sum: { $cond: [{ $in: ['$qualityHold.disposition.status', counted.reworked] }, 1, 0] }
                },
                releasedIssues: {
                  $sum: { $cond: [{ $in: ['$qualityHold.disposition.status', counted.released] }, 1, 0] }
                },
                isNewFormat: { $first: false }
              }
            }
          ]
        }
      },
      // Combine and reshape results
      {
        $project: {
          combined: { $concatArrays: ['$newFormat', '$legacyFormat'] }
        }
      },
      { $unwind: '$combined' },
      { $replaceRoot: { newRoot: '$combined' } },
      // Group by product number to merge any overlapping data
      {
        $group: {
          _id: '$_id',
          totalIssues: { $sum: '$totalIssues' },
          scrappedQty: { $sum: { $ifNull: ['$scrappedQty', 0] } },
          reworkedQty: { $sum: { $ifNull: ['$reworkedQty', 0] } },
          releasedQty: { $sum: { $ifNull: ['$releasedQty', 0] } },
          scrappedIssues: { $sum: { $ifNull: ['$scrappedIssues', 0] } },
          reworkedIssues: { $sum: { $ifNull: ['$reworkedIssues', 0] } },
          releasedIssues: { $sum: { $ifNull: ['$releasedIssues', 0] } },
          hasNewFormatData: { $max: '$isNewFormat' }
        }
      },
      { $sort: { totalIssues: -1 } },
      { $limit: 10 }
    ]),

    // 6. Hold Time Metrics (how long product stays on hold)
    Hold.aggregate([
      ...holdService.asIssues(),
      { 
        $match: { 
          ...baseMatch,
          'qualityHold.holdInfoCompleted': true,
          'qualityHold.productOnHold': 'yes',
          'qualityHold.disposition.dispositionedAt': { $exists: true }
        } 
      },
      {
        $project: {
          holdDuration: {
            $subtract: [
              '$qualityHold.disposition.dispositionedAt',
              '$qualityHold.holdInfoCompletedAt'
            ]
          },
          dispositionStatus: '$qualityHold.disposition.status'
        }
      },
      {
        $group: {
          _id: null,
          avgHoldTimeMs: { $avg: '$holdDuration' },
          minHoldTimeMs: { $min: '$holdDuration' },
          maxHoldTimeMs: { $max: '$holdDuration' },
          totalDispositioned: { $sum: 1 }
        }
      }
    ]),

    // 7. Summary Statistics
    Hold.aggregate([
      ...holdService.asIssues(),
      { $match: baseMatch },
      {
        $group: {
          _id: null,
          totalQualityIssues: { $sum: 1 },
          needsFollowup: {
            $sum: { $cond: [{ $ne: ['$qualityHold.holdInfoCompleted', true] }, 1, 0] }
          },
          productOnHold: {
            $sum: { $cond: [{ $eq: ['$qualityHold.productOnHold', 'yes'] }, 1, 0] }
          },
          productNotOnHold: {
            $sum: { $cond: [{ $eq: ['$qualityHold.productOnHold', 'no'] }, 1, 0] }
          },
          pendingDisposition: {
            $sum: {
              $cond: [
                { $and: [
                  { $eq: ['$qualityHold.productOnHold', 'yes'] },
                  { $or: [
                    { $eq: ['$qualityHold.disposition.status', null] },
                    { $eq: ['$qualityHold.disposition.status', 'pending'] }
                  ]}
                ]},
                1,
                0
              ]
            }
          },
          dispositioned: {
            $sum: {
              $cond: [
                { $and: [
                  { $ne: ['$qualityHold.disposition.status', null] },
                  { $ne: ['$qualityHold.disposition.status', 'pending'] }
                ]},
                1,
                0
              ]
            }
          },
          issuesResolved: {
            $sum: { $cond: [{ $eq: ['$status', ISSUE_STATUS.RESOLVED] }, 1, 0] }
          },
          cleanPointIdentified: {
            $sum: { $cond: [{ $eq: ['$qualityHold.cleanPointIdentified', 'yes'] }, 1, 0] }
          }
        }
      }
    ])
  ]);

  // Convert hold time from milliseconds to hours
  const holdTimeStats = holdTimeMetrics[0] || {};
  const avgHoldTimeHours = holdTimeStats.avgHoldTimeMs 
    ? (holdTimeStats.avgHoldTimeMs / (1000 * 60 * 60)).toFixed(1)
    : null;
  const minHoldTimeHours = holdTimeStats.minHoldTimeMs 
    ? (holdTimeStats.minHoldTimeMs / (1000 * 60 * 60)).toFixed(1)
    : null;
  const maxHoldTimeHours = holdTimeStats.maxHoldTimeMs 
    ? (holdTimeStats.maxHoldTimeMs / (1000 * 60 * 60)).toFixed(1)
    : null;

  // Build response
  const analyticsData = {
    dateRange: {
      start: startDate,
      end: endDate,
      days
    },
    summary: summaryStats[0] || {
      totalQualityIssues: 0,
      needsFollowup: 0,
      productOnHold: 0,
      productNotOnHold: 0,
      pendingDisposition: 0,
      dispositioned: 0,
      issuesResolved: 0,
      cleanPointIdentified: 0
    },
    trends: trendData.map(day => ({
      date: day._id,
      totalIssues: day.totalIssues,
      holdCompleted: day.holdCompleted,
      productOnHold: day.productOnHold,
      productNotOnHold: day.productNotOnHold,
      dispositioned: day.dispositioned
    })),
    dispositionBreakdown: dispositionBreakdown.map(d => ({
      status: d._id,
      count: d.count,
      label: d._id === 'mixed' ? 'Mixed' : counted.all.find(entry => entry.key === d._id)?.name || d._id,
      means: counted.all.find(entry => entry.key === d._id)?.means || null
    })),
    lineBreakdown: lineBreakdown.map(m => ({
      lineId: m._id,
      lineName: m.lineName,
      totalIssues: m.totalIssues,
      pendingFollowup: m.pendingFollowup,
      onHold: m.onHold,
      dispositioned: m.dispositioned
    })),
    toolingBreakdown: toolingBreakdown.map(m => ({
      toolingId: m._id,
      toolingName: m.toolingName,
      totalIssues: m.totalIssues,
      scrapped: m.scrapped,
      reworked: m.reworked,
      released: m.released
    })),
    productBreakdown: productBreakdown.map(p => ({
      productName: p._id,
      totalIssues: p.totalIssues,
      // New format: actual quantities
      scrappedQty: p.scrappedQty || 0,
      reworkedQty: p.reworkedQty || 0,
      releasedQty: p.releasedQty || 0,
      // Legacy format: issue counts (for backward compat display)
      scrappedIssues: p.scrappedIssues || 0,
      reworkedIssues: p.reworkedIssues || 0,
      releasedIssues: p.releasedIssues || 0,
      // Flag to indicate data type
      hasQuantityData: p.hasNewFormatData || false
    })),
    holdTimeMetrics: {
      avgHoldTimeHours,
      minHoldTimeHours,
      maxHoldTimeHours,
      totalDispositioned: holdTimeStats.totalDispositioned || 0
    }
  };

  logger.info('Quality analytics retrieved', {
    userId: req.user.id,
    dateRange,
    lineId: lineId || 'all',
    toolingId: toolingId || 'all',
    queryTime: Date.now() - startTime
  });

  responsePatterns.success(res, analyticsData, 'Quality analytics retrieved successfully');
}));

/**
 * GET /api/quality/analytics/recent-dispositions
 * Get recent disposition activity
 */
router.get('/analytics/recent-dispositions', [
  auth(['VIEW_QUALITY_DASHBOARD']),
  readOperationsLimiter,
  query('limit').optional({ checkFalsy: true }).isInt({ min: 1, max: 50 }).withMessage('Limit must be 1-50')
], catchAsync(async (req, res) => {
  // The rules above were declared but never checked
  const inputErrors = validationResult(req);
  if (!inputErrors.isEmpty()) {
    throw APIError.validation('Validation error', inputErrors.array());
  }

  const startTime = Date.now();
  const limit = parseInt(req.query.limit) || DEFAULT_PAGE_SIZE;

  const recentDispositions = await holdService.rows(
    { 'disposition.status': { $exists: true, $ne: 'pending' } },
    { sort: { 'disposition.dispositionedAt': -1 } }
  ).then(all => all.slice(0, limit));

  logger.info('Recent dispositions retrieved', {
    userId: req.user.id,
    count: recentDispositions.length,
    queryTime: Date.now() - startTime
  });

  responsePatterns.success(res, {
    dispositions: recentDispositions,
    count: recentDispositions.length
  }, 'Recent dispositions retrieved successfully');
}));

// ==================== END QUALITY ANALYTICS ENDPOINTS ====================

module.exports = router;
