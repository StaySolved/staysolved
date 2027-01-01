// routes/compliance.js - Security and records reporting
const express = require('express');
const router = express.Router();
const { auth } = require('../middleware/auth');
const { genericLimiter, readOperationsLimiter, writeOperationsLimiter } = require('../utils/rateLimitUtils');
const responsePatterns = require('../utils/responseHelper');
const { APIError, catchAsync } = require('../utils/APIError');
const { query, param, body } = require('express-validator');
const { validationResult } = require('express-validator');
const { paginateQuery, buildDateRangeFilter } = require('../utils/queryHelpers');
const mongoose = require('mongoose');
const { auditLog } = require('../utils/auditLogger');
const { emitSecurityEvent } = require('../utils/securityEventEmitter');
const { verifyElectronicSignature } = require('../middleware/electronicSignature');

const AuditLog = require('../models/AuditLog');
const RetentionPolicy = require('../models/RetentionPolicy');
const User = require('../models/User');
const { DEFAULT_PAGE_SIZE_LARGE, MAX_PAGE_SIZE_LARGE } = require('../constants/pagination');
const { storageKind } = require('../utils/fileStorage');

router.use(genericLimiter);

// The audit log's reader is part of the core: routes/auditLog.js

// ============= USER ACCESS REPORT =============

// GET /compliance/user-access-report — Per-user: roles, permissions, last login, password/2FA status
router.get('/user-access-report', [
  auth(['VIEW_COMPLIANCE_REPORTS'])
], catchAsync(async (req, res) => {
  const users = await User.find({ deletedAt: null })
    .populate('dynamicRole', 'name key')
    .populate('additionalRoles', 'name key')
    .select('name email dynamicRole additionalRoles twoFactorEnabled lastLoginAt loginCount passwordExpiresAt mustChangePassword passwordChangedAt createdAt')
    .sort({ name: 1 })
    .lean();

  const report = users.map(user => ({
    id: user._id,
    name: user.name,
    email: user.email,
    primaryRole: user.dynamicRole ? { name: user.dynamicRole.name, key: user.dynamicRole.key } : null,
    additionalRoles: (user.additionalRoles || []).map(r => ({ name: r.name, key: r.key })),
    twoFactorEnabled: !!user.twoFactorEnabled,
    lastLoginAt: user.lastLoginAt || null,
    loginCount: user.loginCount || 0,
    passwordExpiresAt: user.passwordExpiresAt || null,
    mustChangePassword: !!user.mustChangePassword,
    passwordChangedAt: user.passwordChangedAt || null,
    accountCreated: user.createdAt
  }));

  responsePatterns.success(res, { users: report, count: report.length }, 'User access report generated');
}));

// ============= PASSWORD EXPIRY REPORT =============

// GET /compliance/password-expiry-report — Users with expiring or expired passwords
router.get('/password-expiry-report', [
  auth(['VIEW_COMPLIANCE_REPORTS'])
], catchAsync(async (req, res) => {
  const now = new Date();
  const warningThreshold = new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000); // 14 days

  const users = await User.find({
    deletedAt: null,
    $or: [
      { passwordExpiresAt: { $lte: warningThreshold } },
      { mustChangePassword: true },
      { passwordExpiresAt: null }
    ]
  })
    .populate('dynamicRole', 'name key')
    .select('name email dynamicRole passwordExpiresAt mustChangePassword passwordChangedAt lastLoginAt')
    .sort({ passwordExpiresAt: 1 })
    .lean();

  const report = users.map(user => {
    let status = 'ok';
    let daysRemaining = null;

    if (user.mustChangePassword) {
      status = 'must_change';
    } else if (!user.passwordExpiresAt) {
      status = 'no_expiry_set';
    } else if (user.passwordExpiresAt <= now) {
      status = 'expired';
      daysRemaining = 0;
    } else {
      daysRemaining = Math.ceil((user.passwordExpiresAt - now) / (24 * 60 * 60 * 1000));
      status = daysRemaining <= 7 ? 'expiring_soon' : 'expiring';
    }

    return {
      id: user._id,
      name: user.name,
      email: user.email,
      role: user.dynamicRole?.name || 'No Role',
      passwordExpiresAt: user.passwordExpiresAt || null,
      passwordChangedAt: user.passwordChangedAt || null,
      lastLoginAt: user.lastLoginAt || null,
      mustChangePassword: !!user.mustChangePassword,
      status,
      daysRemaining
    };
  });

  const summary = {
    expired: report.filter(r => r.status === 'expired').length,
    expiringSoon: report.filter(r => r.status === 'expiring_soon').length,
    expiring: report.filter(r => r.status === 'expiring').length,
    mustChange: report.filter(r => r.status === 'must_change').length,
    noExpirySet: report.filter(r => r.status === 'no_expiry_set').length
  };

  responsePatterns.success(res, { users: report, summary, count: report.length }, 'Password expiry report generated');
}));

// ============= LOGIN HISTORY =============

// GET /compliance/login-history — Login/logout/failure events from audit log
router.get('/login-history', [
  auth(['VIEW_COMPLIANCE_REPORTS']),
  query('page').optional().isInt({ min: 1 }).toInt(),
  query('limit').optional().isInt({ min: 1, max: MAX_PAGE_SIZE_LARGE }).toInt(),
  query('startDate').optional().isISO8601(),
  query('endDate').optional().isISO8601(),
  query('userId').optional().isMongoId()
], catchAsync(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw APIError.validation('Invalid query parameters', errors.array());
  }

  const { page = 1, limit = DEFAULT_PAGE_SIZE_LARGE, startDate, endDate, userId } = req.query;

  const filter = {
    action: { $in: ['LOGIN', 'LOGOUT', 'LOGIN_FAILED', 'ACCOUNT_LOCK', 'ACCOUNT_UNLOCK', 'PASSWORD_EXPIRED'] },
    category: 'auth'
  };

  if (userId) filter.performedBy = userId;

  Object.assign(filter, buildDateRangeFilter(startDate, endDate));

  const { items: logs, pagination } = await paginateQuery(AuditLog, filter, {
    page, limit, sort: { createdAt: -1 }, lean: true
  });

  responsePatterns.success(res, { logs, pagination }, 'Login history retrieved');
}));

// ============= RETENTION POLICIES =============

// GET /compliance/retention-policies — List all retention policies
router.get('/retention-policies', [
  auth(['VIEW_COMPLIANCE_REPORTS']),
  readOperationsLimiter
], catchAsync(async (req, res) => {
  const policies = await RetentionPolicy.find({ deletedAt: null })
    .populate('reviewedBy', 'name email')
    .populate('createdBy', 'name email')
    .populate('updatedBy', 'name email')
    .sort({ entityType: 1 });

  responsePatterns.success(res, { policies });
}));

// The kinds of record a retention policy can cover: the app's own records that grow with
// use. (No policy removes audit log entries: config RETENTION_IMMUTABLE_MODELS. How long
// they are kept is the plant's rule auditLogYears.)
const RETENTION_RECORD_TYPES = [
  { modelName: 'Issue', label: 'Issues and their fixes' },
  { modelName: 'ChangeoverExecution', label: 'Changeovers' },
  { modelName: 'Check', label: 'Checks (PM among them)' },
  { modelName: 'SafetyIncident', label: 'Safety incidents' },
  { modelName: 'TrainingAttempt', label: 'Training quiz attempts' },
  { modelName: 'SecurityEvent', label: 'Security events' },
  { modelName: 'SignalHistory', label: 'PLC signal history' },
  { modelName: 'UserActivitySession', label: 'Activity sessions' },
  { modelName: 'AuditLog', label: 'Audit log (kept as long as Plant Settings > Rules says)' }
];

// GET /compliance/retention-policies/record-types — what a new policy can cover
router.get('/retention-policies/record-types', [
  auth(['VIEW_COMPLIANCE_REPORTS']),
  readOperationsLimiter
], catchAsync(async (req, res) => {
  const taken = new Set((await RetentionPolicy.find({ deletedAt: null }).select('modelName').lean()).map(p => p.modelName));
  responsePatterns.success(res, { recordTypes: RETENTION_RECORD_TYPES.filter(type => !taken.has(type.modelName)) });
}));

// POST /compliance/retention-policies — Add a retention policy (one per kind of record).
// There was no way to create one: the screen pointed at a seed script that doesn't exist.
router.post('/retention-policies', [
  auth(['MANAGE_COMPLIANCE']),
  writeOperationsLimiter,
  body('modelName').isIn(RETENTION_RECORD_TYPES.map(type => type.modelName)).withMessage('Pick a kind of record from the list'),
  body('retentionYears').isInt({ min: 1, max: 99 }).withMessage('Retention must be 1-99 years'),
  body('regulatoryBasis').optional().trim().isLength({ max: 200 }),
  body('description').optional().trim().isLength({ max: 500 }),
  body('signature_password').isString().withMessage('Electronic signature required for retention policy changes')
], catchAsync(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw APIError.validation('Validation error', errors.array());
  }

  await verifyElectronicSignature(req, 'Retention policy creation');

  const { modelName, retentionYears, regulatoryBasis, description } = req.body;
  if (await RetentionPolicy.findOne({ modelName, deletedAt: null })) {
    throw APIError.conflict('There is already a retention policy for this kind of record');
  }
  const policy = await RetentionPolicy.create({
    entityType: RETENTION_RECORD_TYPES.find(type => type.modelName === modelName).label,
    modelName,
    retentionYears,
    regulatoryBasis,
    description,
    createdBy: req.user.id,
    updatedBy: req.user.id
  });

  auditLog(req, {
    action: 'CREATE',
    category: 'compliance',
    entityType: 'RetentionPolicy',
    entityId: policy._id,
    entityName: policy.entityType,
    before: null,
    after: policy.toObject()
  });

  responsePatterns.created(res, { policy }, 'Retention policy created');
}));

// PUT /compliance/retention-policies/:id — Update a retention policy
// Requires electronic signature (retention policy changes affect data lifecycle)
router.put('/retention-policies/:id', [
  auth(['MANAGE_COMPLIANCE']),
  writeOperationsLimiter,
  param('id').isMongoId().withMessage('Invalid policy ID'),
  body('retentionYears').optional().isInt({ min: 1, max: 99 }).withMessage('Retention must be 1-99 years'),
  body('regulatoryBasis').optional().trim().isLength({ max: 200 }),
  body('description').optional().trim().isLength({ max: 500 }),
  body('isEnabled').optional().isBoolean(),
  body('signature_password').isString().withMessage('Electronic signature required for retention policy changes')
], catchAsync(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw APIError.validation('Validation error', errors.array());
  }

  // Verify electronic signature before making changes
  await verifyElectronicSignature(req, 'Retention policy update');

  const policy = await RetentionPolicy.findOne({ _id: req.params.id, deletedAt: null });
  if (!policy) throw APIError.notFound('Retention policy not found');

  const beforeSnapshot = policy.toObject();

  const { retentionYears, regulatoryBasis, description, isEnabled } = req.body;
  if (retentionYears !== undefined) policy.retentionYears = retentionYears;
  if (regulatoryBasis !== undefined) policy.regulatoryBasis = regulatoryBasis;
  if (description !== undefined) policy.description = description;
  if (isEnabled !== undefined) policy.isEnabled = isEnabled;
  policy.updatedBy = req.user.id;

  await policy.save();

  auditLog(req, {
    action: 'UPDATE',
    category: 'compliance',
    entityType: 'RetentionPolicy',
    entityId: policy._id,
    entityName: policy.entityType,
    before: beforeSnapshot,
    after: policy.toObject()
  });

  emitSecurityEvent(req, {
    eventType: 'configuration_change',
    severity: 'warning',
    description: `Retention policy updated: ${policy.entityType}`,
    entityType: 'RetentionPolicy',
    entityId: policy._id,
    entityName: policy.entityType,
    details: { before: beforeSnapshot, after: policy.toObject() }
  });

  responsePatterns.success(res, { policy }, 'Retention policy updated');
}));

// POST /compliance/retention-policies/:id/review — Mark a retention policy as reviewed
router.post('/retention-policies/:id/review', [
  auth(['MANAGE_COMPLIANCE']),
  writeOperationsLimiter,
  param('id').isMongoId().withMessage('Invalid policy ID')
], catchAsync(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw APIError.validation('Validation error', errors.array());
  }

  const policy = await RetentionPolicy.findOne({ _id: req.params.id, deletedAt: null });
  if (!policy) throw APIError.notFound('Retention policy not found');

  const beforeSnapshot = { lastReviewedAt: policy.lastReviewedAt, reviewedBy: policy.reviewedBy };

  policy.lastReviewedAt = new Date();
  policy.reviewedBy = req.user.id;
  await policy.save();

  auditLog(req, {
    action: 'UPDATE',
    category: 'compliance',
    entityType: 'RetentionPolicy',
    entityId: policy._id,
    entityName: policy.entityType,
    before: beforeSnapshot,
    after: { lastReviewedAt: policy.lastReviewedAt, reviewedBy: policy.reviewedBy },
    reason: 'Retention policy review completed'
  });

  responsePatterns.success(res, { policy }, 'Policy marked as reviewed');
}));

// GET /compliance/retention-status — Dashboard: per-policy record counts, ages, compliance score
router.get('/retention-status', [
  auth(['VIEW_COMPLIANCE_REPORTS']),
  readOperationsLimiter
], catchAsync(async (req, res) => {
  const policies = await RetentionPolicy.find({ isEnabled: true, deletedAt: null }).lean();
  const now = new Date();
  const results = [];

  for (const policy of policies) {
    try {
      const Model = mongoose.model(policy.modelName);
      const retentionCutoff = new Date(now);
      retentionCutoff.setFullYear(retentionCutoff.getFullYear() - policy.retentionYears);

      const approachingCutoff = new Date(now);
      approachingCutoff.setFullYear(approachingCutoff.getFullYear() - policy.retentionYears);
      approachingCutoff.setMonth(approachingCutoff.getMonth() + 6); // 6 months before expiry

      const dateField = policy.dateField || 'createdAt';

      const [totalCount, oldestRecord, pastRetentionCount, approachingCount] = await Promise.all([
        Model.countDocuments({}),
        Model.findOne({}).sort({ [dateField]: 1 }).select(dateField).lean(),
        Model.countDocuments({ [dateField]: { $lt: retentionCutoff } }),
        Model.countDocuments({
          [dateField]: { $gte: retentionCutoff, $lt: approachingCutoff }
        })
      ]);

      let status = 'healthy';
      if (pastRetentionCount > 0) status = 'past_retention';
      else if (approachingCount > 0) status = 'approaching_expiry';

      results.push({
        policyId: policy._id,
        entityType: policy.entityType,
        modelName: policy.modelName,
        retentionYears: policy.retentionYears,
        regulatoryBasis: policy.regulatoryBasis,
        totalRecords: totalCount,
        oldestRecordDate: oldestRecord ? oldestRecord[dateField] : null,
        pastRetentionCount,
        approachingExpiryCount: approachingCount,
        status,
        lastReviewedAt: policy.lastReviewedAt,
        reviewedBy: policy.reviewedBy
      });
    } catch (err) {
      // Model not registered (not loaded yet) — skip gracefully
      results.push({
        policyId: policy._id,
        entityType: policy.entityType,
        modelName: policy.modelName,
        retentionYears: policy.retentionYears,
        regulatoryBasis: policy.regulatoryBasis,
        totalRecords: 0,
        oldestRecordDate: null,
        pastRetentionCount: 0,
        approachingExpiryCount: 0,
        status: 'unknown',
        error: 'Model not available',
        lastReviewedAt: policy.lastReviewedAt,
        reviewedBy: policy.reviewedBy
      });
    }
  }

  // Compute overall score
  const totalPolicies = results.length;
  const healthyCount = results.filter(r => r.status === 'healthy').length;
  const approachingCount = results.filter(r => r.status === 'approaching_expiry').length;
  const pastCount = results.filter(r => r.status === 'past_retention').length;
  const unknownCount = results.filter(r => r.status === 'unknown').length;

  responsePatterns.success(res, {
    policies: results,
    summary: {
      total: totalPolicies,
      healthy: healthyCount,
      approaching: approachingCount,
      pastRetention: pastCount,
      unknown: unknownCount,
      complianceScore: totalPolicies > 0
        ? Math.round((healthyCount / (totalPolicies - unknownCount)) * 100) || 0
        : 100
    }
  });
}));

// ============= RETENTION ENFORCEMENT =============

const retentionEnforcementService = require('../services/retentionEnforcementService');
const SecurityEventArchive = require('../models/SecurityEventArchive');

// POST /compliance/retention-enforcement/run — Manually trigger retention enforcement
router.post('/retention-enforcement/run', [
  auth(['MANAGE_COMPLIANCE']),
  writeOperationsLimiter,
  body('dryRun').optional().isBoolean(),
  body('signature_password').isString().withMessage('Electronic signature required for retention enforcement')
], catchAsync(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) throw APIError.validation(errors.array().map(e => e.msg).join('; '));

  await verifyElectronicSignature(req, 'Retention enforcement run');

  const dryRun = req.body.dryRun !== undefined ? req.body.dryRun : undefined;
  const result = await retentionEnforcementService.runEnforcement({
    dryRun,
    triggeredBy: req.user.name
  });

  auditLog(req, {
    action: 'CREATE',
    category: 'compliance',
    entityType: 'RetentionEnforcement',
    entityName: 'Manual retention enforcement run',
    after: { dryRun: result.dryRun, totalArchived: result.totalArchived, totalSoftDeleted: result.totalSoftDeleted }
  });

  responsePatterns.success(res, result, result.dryRun
    ? 'Retention enforcement dry run complete'
    : `Retention enforcement complete: ${result.totalArchived} archived, ${result.totalSoftDeleted} soft-deleted`);
}));

// GET /compliance/retention-enforcement/status — Last enforcement run summary
router.get('/retention-enforcement/status', [
  auth(['VIEW_COMPLIANCE_REPORTS']),
  readOperationsLimiter
], catchAsync(async (req, res) => {
  const summary = retentionEnforcementService.getLastRunSummary();
  responsePatterns.success(res, { lastRun: summary }, summary ? 'Last enforcement run retrieved' : 'No enforcement runs yet');
}));

// GET /compliance/security-events/archive — Query archived security events
router.get('/security-events/archive', [
  auth(['VIEW_COMPLIANCE_REPORTS']),
  readOperationsLimiter,
  query('page').optional({ checkFalsy: true }).isInt({ min: 1 }).toInt(),
  query('limit').optional({ checkFalsy: true }).isInt({ min: 1, max: 100 }).toInt(),
  query('eventType').optional({ checkFalsy: true }).isString(),
  query('severity').optional({ checkFalsy: true }).isIn(['info', 'warning', 'critical']),
  query('startDate').optional({ checkFalsy: true }).isISO8601(),
  query('endDate').optional({ checkFalsy: true }).isISO8601()
], catchAsync(async (req, res) => {
  // The rules above were declared but never checked
  const inputErrors = validationResult(req);
  if (!inputErrors.isEmpty()) {
    throw APIError.validation('Validation error', inputErrors.array());
  }

  const { page = 1, limit = 50, eventType, severity, startDate, endDate } = req.query;

  const filter = {};
  if (eventType) filter.eventType = eventType;
  if (severity) filter.severity = severity;
  if (startDate || endDate) {
    filter.originalCreatedAt = {};
    if (startDate) filter.originalCreatedAt.$gte = new Date(startDate);
    if (endDate) filter.originalCreatedAt.$lte = new Date(endDate);
  }

  const [total, events] = await Promise.all([
    SecurityEventArchive.countDocuments(filter),
    SecurityEventArchive.find(filter)
      .sort({ originalCreatedAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean()
  ]);

  responsePatterns.success(res, {
    events,
    pagination: { page, limit, total, pages: Math.ceil(total / limit) }
  }, `${total} archived security events`);
}));

// ============= ENCRYPTION STATUS =============

// GET /compliance/encryption-status — what is encrypted, as far as this server can see.
// null: it can't see that from here. Whether a disk is encrypted is known where the disk is,
// and the TLS versions by the HTTPS proxy in front of the app, which itself serves plain http.
router.get('/encryption-status', [
  auth(['VIEW_COMPLIANCE_REPORTS']),
  readOperationsLimiter
], catchAsync(async (req, res) => {
  const encryption = {
    database: {
      encryptionAtRest: null,
      // As the connection in use was made: Atlas (mongodb+srv://) turns TLS on by itself
      tlsEnabled: mongoose.connection.getClient().options.tls === true
    },
    fileStorage: {
      encryptionAtRest: null,
      provider: storageKind() // 'disk', 's3' or 'cloudinary'
    },
    transport: {
      // How this very request came, from the browser or through a proxy the app trusts (app.js)
      httpsEnabled: req.secure,
      tlsVersion: null,
      // The header goes out with every answer; a browser follows it only over HTTPS
      hsts: req.secure && res.get('Strict-Transport-Security') !== undefined
    },
    application: {
      jwtSigned: true,
      passwordHashing: 'bcrypt',
      twoFactorAvailable: true
    }
  };

  responsePatterns.success(res, { encryption }, 'Encryption status retrieved');
}));

module.exports = router;
