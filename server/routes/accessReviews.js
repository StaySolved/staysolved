// routes/accessReviews.js — Periodic Access Review Workflow
const express = require('express');
const router = express.Router();
const { auth } = require('../middleware/auth');
const { readOperationsLimiter, writeOperationsLimiter } = require('../utils/rateLimitUtils');
const responsePatterns = require('../utils/responseHelper');
const { APIError, catchAsync } = require('../utils/APIError');
const { query, param, body } = require('express-validator');
const { auditLog } = require('../utils/auditLogger');
const { verifyElectronicSignature } = require('../middleware/electronicSignature');
const { validateRequest } = require('../middleware/validateRequest');
const { DORMANT_ACCOUNT_THRESHOLD_DAYS, EXCESSIVE_PRIVILEGE_THRESHOLD } = require('../config/complianceConfig');
const { emitSecurityEvent } = require('../utils/securityEventEmitter');

const { DEFAULT_PAGE, DEFAULT_PAGE_SIZE_LARGE, MAX_PAGE_SIZE_LARGE } = require('../constants/pagination');

const { ACCESS_REVIEW_STATUS, ACCESS_REVIEW_DECISION } = require('../constants/statusEnums');
const AccessReview = require('../models/AccessReview');
const User = require('../models/User');

// POST /access-reviews/initiate — Create a new review cycle for all active users
router.post('/initiate', [
  writeOperationsLimiter,
  auth(['MANAGE_COMPLIANCE']),
  body('reviewPeriod').isString().isLength({ min: 1, max: 50 }).trim(),
  body('dueDate').isISO8601(),
  validateRequest
], catchAsync(async (req, res) => {
  const { reviewPeriod, dueDate } = req.body;
  // A row for each person, token and tablet (services/accessReviewService.js)
  const started = await require('../services/accessReviewService').start(reviewPeriod, new Date(dueDate));

  auditLog(req, {
    action: 'CREATE',
    category: 'compliance',
    entityType: 'AccessReview',
    entityName: reviewPeriod,
    after: { reviewPeriod, count: started.created, people: started.people, dueDate }
  });

  responsePatterns.success(res, { reviewPeriod, created: started.created, dueDate }, `Access review cycle initiated for ${started.created} people, tokens and tablets`);
}));

// GET /access-reviews — List reviews with filters
router.get('/', [
  readOperationsLimiter,
  auth(['VIEW_ACCESS_REVIEWS']),
  query('page').optional().isInt({ min: 1 }).toInt(),
  query('limit').optional().isInt({ min: 1, max: MAX_PAGE_SIZE_LARGE }).toInt(),
  query('reviewPeriod').optional().isString(),
  query('status').optional().isIn(['pending', 'in_progress', 'completed']),
  query('decision').optional().isIn(['approved', 'revoke', 'reduce', 'pending']),
  validateRequest
], catchAsync(async (req, res) => {
  const { page = DEFAULT_PAGE, limit = DEFAULT_PAGE_SIZE_LARGE, reviewPeriod, status, decision } = req.query;

  const filter = { deletedAt: null };
  if (reviewPeriod) filter.reviewPeriod = reviewPeriod;
  if (status) filter.status = status;
  if (decision) filter.decision = decision;

  const total = await AccessReview.countDocuments(filter);
  const reviews = await AccessReview.find(filter)
    .populate('reviewedUser', 'name email')
    .populate('reviewedBy', 'name email')
    .sort({ createdAt: -1 })
    .skip((page - 1) * limit)
    .limit(limit)
    .lean();

  responsePatterns.success(res, {
    reviews,
    pagination: { page, limit, total, pages: Math.ceil(total / limit) }
  }, 'Access reviews retrieved');
}));

// GET /access-reviews/dashboard — Summary stats
router.get('/dashboard', [
  readOperationsLimiter,
  auth(['VIEW_COMPLIANCE_REPORTS'])
], catchAsync(async (req, res) => {
  const filter = { deletedAt: null };

  const [byStatus, byDecision, overdue] = await Promise.all([
    AccessReview.aggregate([
      { $match: filter },
      { $group: { _id: '$status', count: { $sum: 1 } } }
    ]),
    AccessReview.aggregate([
      { $match: { ...filter, status: ACCESS_REVIEW_STATUS.COMPLETED } },
      { $group: { _id: '$decision', count: { $sum: 1 } } }
    ]),
    AccessReview.countDocuments({ ...filter, status: { $ne: ACCESS_REVIEW_STATUS.COMPLETED }, dueDate: { $lt: new Date() } })
  ]);

  const statusCounts = { [ACCESS_REVIEW_STATUS.PENDING]: 0, [ACCESS_REVIEW_STATUS.IN_PROGRESS]: 0, [ACCESS_REVIEW_STATUS.COMPLETED]: 0 };
  for (const entry of byStatus) statusCounts[entry._id] = entry.count;

  const decisionCounts = { [ACCESS_REVIEW_DECISION.APPROVED]: 0, [ACCESS_REVIEW_DECISION.REVOKE]: 0, [ACCESS_REVIEW_DECISION.REDUCE]: 0 };
  for (const entry of byDecision) if (entry._id !== ACCESS_REVIEW_DECISION.PENDING) decisionCounts[entry._id] = entry.count;

  // Get distinct review periods
  const periods = await AccessReview.distinct('reviewPeriod', filter);

  responsePatterns.success(res, {
    byStatus: statusCounts,
    byDecision: decisionCounts,
    overdue,
    total: Object.values(statusCounts).reduce((a, b) => a + b, 0),
    periods
  }, 'Access review dashboard retrieved');
}));

// PUT /access-reviews/:id — Submit review decision
router.put('/:id', [
  writeOperationsLimiter,
  auth(['CONDUCT_ACCESS_REVIEWS']),
  param('id').isMongoId(),
  body('decision').isIn(['approved', 'revoke', 'reduce']),
  body('reviewerNotes').optional().isString().isLength({ max: 500 }),
  validateRequest
], catchAsync(async (req, res) => {
  const review = await AccessReview.findOne({ _id: req.params.id, deletedAt: null });
  if (!review) throw APIError.notFound('Access review not found');

  const before = { status: review.status, decision: review.decision };

  review.decision = req.body.decision;
  review.reviewerNotes = req.body.reviewerNotes || null;
  review.reviewedBy = req.user.id;
  review.reviewedByName = req.user.name;
  review.reviewedAt = new Date();
  review.status = ACCESS_REVIEW_STATUS.IN_PROGRESS;
  await review.save();

  auditLog(req, {
    action: 'UPDATE',
    category: 'compliance',
    entityType: 'AccessReview',
    entityId: review._id,
    entityName: `${review.reviewedUserName} - ${review.reviewPeriod}`,
    before,
    after: { decision: review.decision, reviewedBy: req.user.id, status: ACCESS_REVIEW_STATUS.IN_PROGRESS }
  });

  responsePatterns.success(res, { review }, 'Review decision submitted');
}));

// POST /access-reviews/:id/sign — Electronic signature on decision (completes review)
router.post('/:id/sign', [
  writeOperationsLimiter,
  auth(['CONDUCT_ACCESS_REVIEWS']),
  param('id').isMongoId(),
  validateRequest
], catchAsync(async (req, res) => {
  const review = await AccessReview.findOne({ _id: req.params.id, deletedAt: null });
  if (!review) throw APIError.notFound('Access review not found');

  if (review.decision === ACCESS_REVIEW_DECISION.PENDING) {
    throw APIError.validation('Cannot sign a review without a decision. Submit a decision first.');
  }

  await verifyElectronicSignature(req, `Access review sign-off: ${review.reviewedUserName} (${review.reviewPeriod})`);

  review.signature = {
    signedBy: req.user.id,
    signedByName: req.user.name,
    signedAt: new Date(),
    twoFactorVerified: req.electronicSignature?.twoFactorVerified || false
  };
  review.status = ACCESS_REVIEW_STATUS.COMPLETED;

  // Auto-revoke access when decision is "revoke"
  if (review.decision === ACCESS_REVIEW_DECISION.REVOKE) {
    // A person's roles, a token or a tablet (services/accessReviewService.js)
    const done = await require('../services/accessReviewService').revoke(review);
    if (done) {
      const { rolesRemoved, permissionCountRemoved } = done;
      review.revocationExecutedAt = new Date();
      review.revocationDetails = { rolesRemoved, permissionCountRemoved, executedBy: req.user.id };
      auditLog(req, {
        action: 'UPDATE',
        category: 'compliance',
        entityType: done.entityType,
        entityId: done.entityId,
        entityName: done.entityName,
        before: { roles: rolesRemoved },
        after: done.entityType === 'User' ? { dynamicRole: null, additionalRoles: [] } : { revoked: true }
      });
      emitSecurityEvent(req, {
        eventType: 'ACCESS_REVOCATION',
        severity: 'critical',
        description: `Access revoked for ${done.entityName} via access review (${review.reviewPeriod}).${rolesRemoved.length ? ` ${rolesRemoved.length} roles removed.` : ''}`,
        entityType: done.entityType,
        entityId: done.entityId,
        entityName: done.entityName,
        details: { rolesRemoved, reviewId: review._id, reviewPeriod: review.reviewPeriod }
      });
    }
  }

  await review.save();

  auditLog(req, {
    action: 'UPDATE',
    category: 'compliance',
    entityType: 'AccessReview',
    entityId: review._id,
    entityName: `${review.reviewedUserName} - ${review.reviewPeriod}`,
    before: { status: ACCESS_REVIEW_STATUS.IN_PROGRESS },
    after: { status: ACCESS_REVIEW_STATUS.COMPLETED, signature: review.signature, revocationExecuted: !!review.revocationExecutedAt }
  });

  responsePatterns.success(res, { review }, review.revocationExecutedAt
    ? 'Access review signed — access revoked'
    : 'Access review signed and completed');
}));

// GET /access-reviews/dormant-accounts — Users with no login in N days
router.get('/dormant-accounts', [
  readOperationsLimiter,
  auth(['VIEW_COMPLIANCE_REPORTS'])
], catchAsync(async (req, res) => {
  const thresholdDays = DORMANT_ACCOUNT_THRESHOLD_DAYS;
  const cutoff = new Date(Date.now() - thresholdDays * 24 * 60 * 60 * 1000);

  const dormant = await User.find({
    deletedAt: null,
    $or: [
      { lastLoginAt: { $lt: cutoff } },
      { lastLoginAt: null }
    ]
  })
    .populate('dynamicRole', 'name key')
    .select('name email dynamicRole lastLoginAt createdAt twoFactorEnabled')
    .sort({ lastLoginAt: 1 })
    .lean();

  responsePatterns.success(res, {
    accounts: dormant,
    count: dormant.length,
    thresholdDays
  }, `${dormant.length} dormant accounts found (no login in ${thresholdDays}+ days)`);
}));

// GET /access-reviews/excessive-privileges — Users with too many permissions
router.get('/excessive-privileges', [
  readOperationsLimiter,
  auth(['VIEW_COMPLIANCE_REPORTS'])
], catchAsync(async (req, res) => {
  const threshold = EXCESSIVE_PRIVILEGE_THRESHOLD;

  const users = await User.find({ deletedAt: null })
    .populate({
      path: 'dynamicRole',
      select: 'name key permissions',
      populate: { path: 'permissions', select: 'key' }
    })
    .populate({
      path: 'additionalRoles',
      select: 'name key permissions',
      populate: { path: 'permissions', select: 'key' }
    })
    .select('name email dynamicRole additionalRoles')
    .lean();

  const flagged = [];
  for (const user of users) {
    const permissions = User._extractPermissions ? User._extractPermissions(user) : [];
    const isSuperAdmin = permissions.includes('SUPER_ADMIN');
    if (permissions.length >= threshold || isSuperAdmin) {
      flagged.push({
        _id: user._id,
        name: user.name,
        email: user.email,
        primaryRole: user.dynamicRole?.name || 'No Role',
        additionalRoleCount: (user.additionalRoles || []).length,
        permissionCount: permissions.length,
        isSuperAdmin
      });
    }
  }

  flagged.sort((a, b) => b.permissionCount - a.permissionCount);

  responsePatterns.success(res, {
    accounts: flagged,
    count: flagged.length,
    threshold
  }, `${flagged.length} accounts with excessive privileges (${threshold}+ permissions or SUPER_ADMIN)`);
}));

// POST /access-reviews/trigger-cycle — Manually trigger a scheduled access review cycle
router.post('/trigger-cycle', [
  writeOperationsLimiter,
  auth(['MANAGE_COMPLIANCE']),
], catchAsync(async (req, res) => {
  const scheduler = req.app.locals.services?.scheduler;
  if (!scheduler) throw APIError.internal('Scheduler service not available');

  const result = await scheduler.triggerAccessReviewCycle();
  responsePatterns.success(res, result, 'Access review cycle triggered');
}));

module.exports = router;
