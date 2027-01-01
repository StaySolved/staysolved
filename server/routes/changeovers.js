// server/routes/changeovers.js
// Changeovers: scheduled, started, completed. A changeover's checklist is a check it asks
// for as it starts (services/checkService.js; routes/checks.js answers it). What a changeover does to the
// line is written in one place, services/changeoverService.js.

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
const { requireElectronicSignature } = require('../middleware/electronicSignature');
const { CHANGEOVER_STATUS, CHANGEOVER_KIND } = require('../constants/statusEnums');
const ChangeoverKind = require('../models/ChangeoverKind');
const { namedListRoutes } = require('../utils/namedListRoutes');
const { validateIsText } = require('../utils/validationRules');
const { nextChangeoverId } = require('../utils/changeoverId');
const { getChangeoverTimes } = require('../services/changeoverTimesService');
const ChangeoverExecution = require('../models/ChangeoverExecution');
const Line = require('../models/Line');
const changeoverService = require('../services/changeoverService');
const { installedInLine } = require('../services/whatRuns');
const { DEFAULT_PAGE_SIZE, ANALYTICS_TOP_N } = require('../constants/pagination');
const { CHANGEOVER_CONFLICT_WINDOW_MS } = require('../constants/time');

// Apply rate limiting
router.use(readOperationsLimiter);

// How long it should take, in minutes; left out or empty: no target of its own
const targetRule = body('targetMinutes').optional({ nullable: true })
  .isInt({ min: 1, max: ChangeoverKind.MAX_TARGET_MINUTES }).withMessage('A target time is a number of minutes, up to a day').toInt();

// What scheduling a changeover is given: the line, the toolings it goes to (themselves, not
// their names) and when. What it comes from is what is in the line.
const createChangeoverValidation = [
  body('lineId').isMongoId().withMessage('Invalid line ID'),
  // Nothing forces a tooling: a wash-down or a coil change names none. Names are not taken:
  // without this rule, a changeover sent the old way would be saved naming nothing.
  body(['toToolings', 'fromToolings', 'toTooling', 'fromTooling']).not().exists().withMessage('A changeover takes the toolings it goes to by id (toToolingIds)'),
  body('toToolingIds').optional().isArray({ max: 10 }).withMessage('toToolingIds is a list of up to 10 toolings'),
  body('toToolingIds.*').isMongoId().withMessage('Invalid tooling'),
  body('kindId').optional({ nullable: true }).isMongoId().withMessage('Invalid kind of changeover'),
  targetRule,
  // What the line makes after it, as a run is started: a number, products, or both
  body('next').optional({ nullable: true }).isObject().withMessage('next says what the line makes after it: { number, productIds, trial }'),
  body('next.number').optional({ nullable: true }).custom(validateIsText).trim().isLength({ max: 50 }).withMessage('A number is up to 50 characters'),
  body('next.productIds').optional().isArray({ max: 20 }).withMessage('next.productIds is a list of up to 20 products'),
  body('next.productIds.*').isMongoId().withMessage('Invalid product'),
  body('next.trial').optional().isBoolean().withMessage('next.trial is true or false'),
  body('scheduledStart').isISO8601().withMessage('Invalid scheduled start date'),
  body('notes').optional().trim().isLength({ max: 1000 }).withMessage('Notes too long (max 1000 chars)')
];

// Validation for updating changeover status
const updateStatusValidation = [
  body('notes').optional().trim().isLength({ max: 1000 }).withMessage('Notes too long')
];

// The plant's kinds of changeover, each with what it means (between two runs, or inside one)
// and a target time. A changeover keeps its kind's name and meaning as they were, so a kind
// can be removed whatever used it.
namedListRoutes(router, {
  path: '/kinds',
  Model: ChangeoverKind,
  what: 'kind of changeover',
  key: 'kinds',
  countKey: 'changeovers',
  viewers: ['MANAGE_SMED', 'EXECUTE_SMED', 'VIEW_SMED'],
  managers: ['MANAGE_SMED'],
  read: userId => changeoverService.kinds(userId),
  counts: async () => new Map((await ChangeoverExecution.aggregate([
    { $match: { 'kind.item': { $ne: null }, deletedAt: null } }, { $group: { _id: '$kind.item', count: { $sum: 1 } } }
  ])).map(row => [String(row._id), row.count])),
  rules: [
    body('kind').isIn(CHANGEOVER_KIND.values).withMessage('A kind of changeover is between two runs, or inside one'),
    targetRule
  ],
  fields: ({ kind, targetMinutes }) => ({ kind, targetMinutes: targetMinutes || null }),
  onRemove: async () => ({})
});

// GET /api/changeovers - List changeovers with filtering
router.get('/', [
  auth(['EXECUTE_SMED']),
  query('page').optional().isInt({ min: 1 }).withMessage('Page must be positive integer'),
  query('limit').optional().isInt({ min: 1, max: 100 }).withMessage('Limit must be 1-100'),
  query('status').optional().isIn(['scheduled', 'in_progress', 'completed']).withMessage('Invalid status'),
  query('lineId').optional().isMongoId().withMessage('Invalid line ID'),

  query('dateFrom').optional().isISO8601().withMessage('Invalid from date'),
  query('dateTo').optional().isISO8601().withMessage('Invalid to date')
], catchAsync(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw APIError.validation('Validation error', errors.array());
  }

  const page = parseInt(req.query.page) || 1;
  const limit = parseInt(req.query.limit) || DEFAULT_PAGE_SIZE;
  const skip = (page - 1) * limit;

  // Build filter (exclude soft-deleted records)
  const filter = { deletedAt: null };
  if (req.query.status) filter.status = req.query.status;
  if (req.query.lineId) filter.lineId = req.query.lineId;

  
  // Date filtering
  if (req.query.dateFrom || req.query.dateTo) {
    filter.scheduledStart = {};
    if (req.query.dateFrom) filter.scheduledStart.$gte = new Date(req.query.dateFrom);
    if (req.query.dateTo) filter.scheduledStart.$lte = new Date(req.query.dateTo);
  }

  const [changeovers, totalCount] = await Promise.all([
    ChangeoverExecution.find(filter)
      .populate('lineId', 'name')
      .populate('scheduledBy', 'name email')
      .populate('startedBy', 'name email')
      .populate('completedBy', 'name email')
      // Newest first, unless the caller asks for the day in order (sortOrder=asc)
      .sort({ scheduledStart: req.query.sortOrder === 'asc' ? 1 : -1 })
      .skip(skip)
      .limit(limit),
    ChangeoverExecution.countDocuments(filter)
  ]);
  
  // Each with where its checks stand
  const changeoversWithProgress = await changeoverService.withChecks(changeovers);

  responsePatterns.success(res, {
    changeovers: changeoversWithProgress,
    pagination: {
      currentPage: page,
      totalPages: Math.ceil(totalCount / limit),
      totalCount,
      limit
    }
  });
}));

// GET /api/changeovers/dashboard - Dashboard statistics
router.get('/dashboard', [
  auth(['EXECUTE_SMED'])
], catchAsync(async (req, res) => {
  const startTime = Date.now();
  
  const stats = await ChangeoverExecution.getDashboardStats();
  const now = new Date();
  
  // Get recent completed changeovers for trend
  const recentCompleted = await ChangeoverExecution.find({
    status: CHANGEOVER_STATUS.COMPLETED,
    deletedAt: null,
    actualCompletion: { $gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) } // Last 7 days
  })
  .populate('lineId', 'name')
  .select('changeoverId lineId fromToolings toToolings actualStart actualCompletion actualDuration notes')
  .sort({ actualCompletion: -1 })
  .limit(ANALYTICS_TOP_N);

  // Get ALL scheduled changeovers (both upcoming and overdue) plus in-progress
  const upcomingChangeovers = await ChangeoverExecution.find({
    status: { $in: [CHANGEOVER_STATUS.SCHEDULED, CHANGEOVER_STATUS.IN_PROGRESS] },
    deletedAt: null
  })
  .populate('lineId', 'name')
  .sort({ status: -1, scheduledStart: 1 }) // in_progress first, then by scheduled date
  .limit(ANALYTICS_TOP_N);
  
  // Process changeovers and add isOverdue flag
  const changeoversWithProgress = (await changeoverService.withChecks(upcomingChangeovers)).map((changeoverObj, index) => {
    const changeover = upcomingChangeovers[index];
    // Mark as overdue if scheduled in the past and still in 'scheduled' status
    if (changeover.status === CHANGEOVER_STATUS.SCHEDULED && new Date(changeover.scheduledStart) < now) {
      changeoverObj.isOverdue = true;
    }
    return changeoverObj;
  });
  
  // Count overdue changeovers for alert banner
  const overdueCount = await ChangeoverExecution.countDocuments({
    status: CHANGEOVER_STATUS.SCHEDULED,
    deletedAt: null,
    scheduledStart: { $lt: now }
  });

  const queryTime = Date.now() - startTime;

  logger.info('SMED Dashboard data retrieved', {
    userId: req.user.id,
    upcomingCount: changeoversWithProgress.length,
    recentCompletedCount: recentCompleted.length,
    overdueCount,
    queryTime
  });

  responsePatterns.success(res, {
    stats,
    recentCompleted,
    upcomingChangeovers: changeoversWithProgress,
    overdueCount,
    metadata: {
      queryTime,
      timestamp: new Date().toISOString()
    }
  });
}));


router.get('/line/:lineId/active', [
  auth(['EXECUTE_SMED']),
  param('lineId').isMongoId().withMessage('Invalid line ID')
], catchAsync(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw APIError.validation('Validation error', errors.array());
  }

  const activeChangeovers = await ChangeoverExecution.findActiveForLine(req.params.lineId);

  responsePatterns.success(res, {
    changeovers: activeChangeovers,
    lineId: req.params.lineId
  });
}));

router.get('/:changeoverId', [
  auth(['EXECUTE_SMED']),
  param('changeoverId').notEmpty().withMessage('Changeover ID is required')
], catchAsync(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw APIError.validation('Validation error', errors.array());
  }

  const changeover = await ChangeoverExecution.findOne({ 
    changeoverId: req.params.changeoverId 
  })
    .populate('lineId', 'name')

    .populate('scheduledBy', 'name email')
    .populate('startedBy', 'name email')
    .populate('completedBy', 'name email');

  if (!changeover) {
    throw APIError.notFound('Changeover not found');
  }

  const [withItsChecks] = await changeoverService.withChecks([changeover]);
  responsePatterns.success(res, { changeover: withItsChecks });
}));

// POST /api/changeovers - Create new changeover
router.post('/', [
  auth(['MANAGE_SMED']), // Use existing SMED permissions - only managers can schedule
  writeOperationsLimiter,
  ...createChangeoverValidation
], catchAsync(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw APIError.validation('Validation error', errors.array());
  }

  // Validate line exists and get line name for ID generation
  const line = await Line.findById(req.body.lineId);
  if (!line) {
    throw APIError.notFound('Line not found');
  }

  const finalChangeoverId = await nextChangeoverId(
    // A cancelled changeover keeps its id: without it here, the next one scheduled that day
    // was given the same id and refused
    req.body.scheduledStart, line.name, id => ChangeoverExecution.exists({ changeoverId: id }).setOptions({ includeDeleted: true })
  );

  // Check for conflicting changeovers on same line
  const conflictingChangeover = await ChangeoverExecution.findOne({
    lineId: req.body.lineId,
    status: { $in: [CHANGEOVER_STATUS.SCHEDULED, CHANGEOVER_STATUS.IN_PROGRESS] },
    deletedAt: null,
    scheduledStart: {
      $gte: new Date(req.body.scheduledStart),
      $lt: new Date(new Date(req.body.scheduledStart).getTime() + CHANGEOVER_CONFLICT_WINDOW_MS)
    }
  });

  if (conflictingChangeover) {
    throw APIError.conflict('Another changeover is already scheduled for this line around the same time');
  }

  const changeover = await changeoverService.schedule({
    line,
    changeoverId: finalChangeoverId,
    toToolingIds: req.body.toToolingIds,
    kindId: req.body.kindId,
    targetMinutes: req.body.targetMinutes,
    next: req.body.next && { ...req.body.next, trial: req.body.next.trial === true || req.body.next.trial === 'true' },
    scheduledStart: req.body.scheduledStart,
    notes: req.body.notes,
    userId: req.user.id
  });

  // Populate response
  const populatedChangeover = await ChangeoverExecution.findById(changeover._id)
    .populate('lineId', 'name')
    .populate('scheduledBy', 'name email');

  auditLog(req, {
    action: 'CREATE',
    category: 'smed',
    entityType: 'ChangeoverExecution',
    entityId: changeover._id,
    entityName: changeover.changeoverId,
    after: populatedChangeover.toObject()
  });

  logger.info('Changeover scheduled', {
    userId: req.user.id,
    changeoverId: changeover.changeoverId,
    lineId: req.body.lineId,
    toToolings: ChangeoverExecution.toolingNames(changeover.toToolings)
  });

  // Emit real-time update for SMED dashboard
  emitRealTimeUpdate(req.app.locals.io, 'CHANGEOVER_CHANGED', {
    changeoverId: changeover.changeoverId,
    action: 'scheduled',
    userId: req.user.id
  }, 'smed_dashboard');

  responsePatterns.created(res, { changeover: populatedChangeover }, 'Changeover scheduled successfully');
}));

// POST /api/changeovers/:changeoverId/start - Start changeover execution
router.post('/:changeoverId/start', [
  auth(['EXECUTE_SMED']), // Use existing SMED permissions
  writeOperationsLimiter,
  param('changeoverId').notEmpty().withMessage('Changeover ID is required'),
  ...updateStatusValidation
], catchAsync(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw APIError.validation('Validation error', errors.array());
  }

  const changeover = await ChangeoverExecution.findOne({ 
    changeoverId: req.params.changeoverId 
  });
  
  if (!changeover) {
    throw APIError.notFound('Changeover not found');
  }


  await changeoverService.start(changeover, req.user.id, req.app.locals.io);
  if (req.body.notes) {
    changeover.notes = req.body.notes;
    await changeover.save();
  }

  logger.info('Changeover started by its Start button', {
    userId: req.user.id,
    changeoverId: changeover.changeoverId,
    startedBy: req.user.name
  });

  const populatedChangeover = await ChangeoverExecution.findById(changeover._id)
    .populate('lineId', 'name')
    .populate('startedBy', 'name email');

  responsePatterns.success(res, { changeover: populatedChangeover }, 'Changeover started successfully');
}));

// POST /api/changeovers/:changeoverId/complete - Complete changeover execution
router.post('/:changeoverId/complete', [
  auth(['EXECUTE_SMED']),
  writeOperationsLimiter,
  requireElectronicSignature('changeover_completion', { rule: 'signChangeovers' }),
  param('changeoverId').notEmpty().withMessage('Changeover ID is required'),
  ...updateStatusValidation
], catchAsync(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw APIError.validation('Validation error', errors.array());
  }

  const changeover = await ChangeoverExecution.findOne({ 
    changeoverId: req.params.changeoverId 
  });
  
  if (!changeover) {
    throw APIError.notFound('Changeover not found');
  }



  // Not while one of its checks is open (an administrator may complete it all the same)
  const open = (await require('../services/checkService').askedFor({ changeover: changeover._id })).filter(check => check.state === 'open');
  if (open.length) {
    if (!req.user.hasPermission('SUPER_ADMIN')) {
      throw APIError.conflict(`Finish its checklist first: ${open.map(check => check.name).join(', ')}`, { reason: 'CHECKS_OPEN', checks: open.map(check => ({ _id: check._id, name: check.name })) });
    }
    logger.info('An administrator completed a changeover with a check still open', { userId: req.user.id, changeoverId: changeover.changeoverId, checks: open.map(check => String(check._id)) });
  }

  // Update notes if provided
  if (req.body.notes) {
    changeover.notes = req.body.notes;
    await changeover.save();
  }

  // Complete changeover and update line state
  const isSuperAdmin = req.user.hasPermission('SUPER_ADMIN');
  await changeoverService.complete(changeover, req.user.id, req.app.locals.io, { allowFromScheduled: isSuperAdmin });

  auditLog(req, {
    action: 'UPDATE',
    category: 'smed',
    entityType: 'ChangeoverExecution',
    entityId: changeover._id,
    entityName: changeover.changeoverId,
    before: { status: CHANGEOVER_STATUS.IN_PROGRESS },
    after: { status: CHANGEOVER_STATUS.COMPLETED },
    reason: 'Changeover completed'
  });

  const populatedChangeover = await ChangeoverExecution.findById(changeover._id)
    .populate('lineId', 'name')
    .populate('completedBy', 'name email');

  responsePatterns.success(res, { changeover: populatedChangeover }, 'Changeover completed successfully');
}));

// POST /api/changeovers/:changeoverId/abandon - Give up a changeover that was started, saying why.
// Nothing changes on the line.
router.post('/:changeoverId/abandon', [
  auth(['EXECUTE_SMED']),
  writeOperationsLimiter,
  param('changeoverId').notEmpty().withMessage('Changeover ID is required'),
  body('reason').custom(validateIsText).trim().isLength({ min: 1, max: 300 }).withMessage('Say why it is abandoned, in up to 300 characters')
], catchAsync(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw APIError.validation('Validation error', errors.array());
  }
  const changeover = await ChangeoverExecution.findOne({ changeoverId: req.params.changeoverId });
  if (!changeover) {
    throw APIError.notFound('Changeover not found');
  }
  await changeoverService.abandon(changeover, req.body.reason, req.user.id, req.app.locals.io);
  auditLog(req, {
    action: 'UPDATE',
    category: 'smed',
    entityType: 'ChangeoverExecution',
    entityId: changeover._id,
    entityName: changeover.changeoverId,
    before: { status: CHANGEOVER_STATUS.IN_PROGRESS },
    after: { status: CHANGEOVER_STATUS.ABANDONED },
    reason: req.body.reason
  });
  responsePatterns.success(res, { changeover }, 'Changeover abandoned');
}));

// PUT /api/changeovers/:changeoverId - Update changeover (for schedulers only)
router.put('/:changeoverId', [
  auth(['MANAGE_SMED']), // Use existing SMED permissions - only managers can update
  writeOperationsLimiter,
  param('changeoverId').notEmpty().withMessage('Changeover ID is required'),
  body('scheduledStart').optional().isISO8601().withMessage('Invalid scheduled start date'),
  targetRule,
  body('notes').optional().trim().isLength({ max: 1000 }).withMessage('Notes too long')
], catchAsync(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw APIError.validation('Validation error', errors.array());
  }

  const changeover = await ChangeoverExecution.findOne({ 
    changeoverId: req.params.changeoverId 
  });
  
  if (!changeover) {
    throw APIError.notFound('Changeover not found');
  }

  // Can only update scheduled changeovers
  if (changeover.status !== CHANGEOVER_STATUS.SCHEDULED) {
    throw APIError.invalidOperation(`Cannot update changeover with status: ${changeover.status}`);
  }

  const beforeSnapshot = changeover.toObject();

  // Update allowed fields
  const updateFields = ['scheduledStart', 'targetMinutes', 'notes'];
  updateFields.forEach(field => {
    if (req.body[field] !== undefined) {
      changeover[field] = req.body[field];
    }
  });

  await changeover.save();

  auditLog(req, {
    action: 'UPDATE',
    category: 'smed',
    entityType: 'ChangeoverExecution',
    entityId: changeover._id,
    entityName: changeover.changeoverId,
    before: beforeSnapshot,
    after: changeover.toObject()
  });

  logger.info('Changeover updated', {
    userId: req.user.id,
    changeoverId: changeover.changeoverId,
    updatedFields: Object.keys(req.body)
  });

  // Emit real-time update for SMED dashboard
  emitRealTimeUpdate(req.app.locals.io, 'CHANGEOVER_CHANGED', {
    changeoverId: changeover.changeoverId,
    action: 'updated',
    userId: req.user.id
  }, 'smed_dashboard');

  const populatedChangeover = await ChangeoverExecution.findById(changeover._id)
    .populate('lineId', 'name')
;

  responsePatterns.success(res, { changeover: populatedChangeover }, 'Changeover updated successfully');
}));

// DELETE /api/changeovers/:changeoverId - Cancel changeover (for schedulers only)
router.delete('/:changeoverId', [
  auth(['MANAGE_SMED']),
  writeOperationsLimiter,
  requireElectronicSignature('changeover_cancellation', { rule: 'signChangeovers' }),
  param('changeoverId').notEmpty().withMessage('Changeover ID is required')
], catchAsync(async (req, res) => {
  // The rules above were declared but never checked
  const inputErrors = validationResult(req);
  if (!inputErrors.isEmpty()) {
    throw APIError.validation('Validation error', inputErrors.array());
  }

  const changeover = await ChangeoverExecution.findOne({
    changeoverId: req.params.changeoverId,
    deletedAt: null
  });

  if (!changeover) {
    throw APIError.notFound('Changeover not found');
  }

  const beforeSnapshot = changeover.toObject();

  // Soft delete, so the record stays traceable
  await changeover.softDelete(req.user.id);

  auditLog(req, {
    action: 'DELETE',
    category: 'smed',
    entityType: 'ChangeoverExecution',
    entityId: changeover._id,
    entityName: changeover.changeoverId,
    before: beforeSnapshot,
    after: null,
    reason: req.body.reason || 'Changeover cancelled'
  });

  logger.info('Changeover cancelled', {
    userId: req.user.id,
    changeoverId: changeover.changeoverId,
    cancelledBy: req.user.name
  });

  // Emit real-time update for SMED dashboard
  emitRealTimeUpdate(req.app.locals.io, 'CHANGEOVER_CHANGED', {
    changeoverId: changeover.changeoverId,
    action: 'cancelled',
    userId: req.user.id
  }, 'smed_dashboard');

  responsePatterns.success(res, null, 'Changeover cancelled successfully');
}));

// GET /api/changeovers/analytics/times - Changeover time per week, by tooling change
// Used by the Changeover Dashboard chart. Groups completed changeovers by
// "from -> to" tooling (e.g. "PB Die -> Choc Chip Die") and plant-time week,
// with the median and count. Only the most frequent changeover types are returned.
router.get('/analytics/times', [
  auth(['EXECUTE_SMED']),
  readOperationsLimiter,
  query('days').optional().isInt({ min: 7, max: 366 }).withMessage('Days must be 7-366'),
  query('lineId').optional().isMongoId().withMessage('Invalid line ID')
], catchAsync(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) throw APIError.badRequest(errors.array()[0].msg);

  const days = parseInt(req.query.days, 10) || 90;
  const lineIds = req.query.lineId ? [new mongoose.Types.ObjectId(req.query.lineId)] : undefined;
  const times = await getChangeoverTimes({ days, lineIds });

  responsePatterns.success(res, times, 'Changeover times retrieved');
}));

// GET /api/changeovers/lines/:lineId/current-tooling - Get line's current toolings
router.get('/lines/:lineId/current-tooling', [
  auth(['EXECUTE_SMED']),
  param('lineId').isMongoId().withMessage('Invalid line ID')
], catchAsync(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw APIError.validation('Validation error', errors.array());
  }

  const line = await Line.findById(req.params.lineId).select('_id');
  
  if (!line) {
    throw APIError.notFound('Line not found');
  }
  
  // The toolings in the line now: the ones that sit under it in the tree
  responsePatterns.success(res, { currentToolings: await installedInLine(line._id) });
}));

module.exports = router;
