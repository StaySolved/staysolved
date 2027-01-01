// routes/runs.js
// What a line is making (models/Run.js, services/runService.js): now and next, its past
// runs, start, end, note a lot, plan the next, correct one afterwards. Anyone who sees the
// lines sees what they make; starting and ending is its own permission.
const express = require('express');
const router = express.Router();
const { body, param, query } = require('express-validator');
const { auth } = require('../middleware/auth');
const { readOperationsLimiter, writeOperationsLimiter } = require('../utils/rateLimitUtils');
const responsePatterns = require('../utils/responseHelper');
const { APIError, catchAsync } = require('../utils/APIError');
const { auditLog } = require('../utils/auditLogger');
const { validateRequest } = require('../utils/assetCrudHelpers');
const { validateIsText } = require('../utils/validationRules');
const { emitRealTimeUpdate } = require('../utils/realTimeUpdates');
const { RUN_STATE, CHANGEOVER_STATUS } = require('../constants/statusEnums');
const ChangeoverExecution = require('../models/ChangeoverExecution');
const { isModuleOn } = require('../services/plantSettingsService');

const Run = require('../models/Run');
const Line = require('../models/Line');
const runService = require('../services/runService');

router.use(readOperationsLimiter);

const PAST_RUNS = 10;
const MAX_PAST_RUNS = 100;

// What a run is given: a number, products, or both
const whatItMakes = [
  body('number').optional({ nullable: true }).custom(validateIsText).trim().isLength({ max: 50 }).withMessage('A number is up to 50 characters'),
  body('productIds').optional().isArray({ max: 20 }).withMessage('productIds is a list of up to 20 products'),
  body('productIds.*').isMongoId().withMessage('Invalid product'),
  body('trial').optional().isBoolean().withMessage('trial is true or false')
];
const yes = value => value === true || value === 'true';
const idRule = param('runId').isMongoId().withMessage('Invalid run ID');
const findRun = async (id) => {
  const run = await Run.findById(id);
  if (!run) throw APIError.notFound('Run not found');
  return run;
};
const forAudit = run => ({ state: run.state, number: run.number, products: run.products.map(p => p.name), trial: run.trial, startedAt: run.startedAt, endedAt: run.endedAt, ...(run.beforeFirstPiece && { beforeFirstPiece: run.beforeFirstPiece.reason }) });
// Why a run starts before its line's first piece is accepted, where the plant's rule asks
const firstPieceRule = body('firstPieceReason').optional().isString().withMessage('Say why in words').isLength({ max: 300 }).withMessage('At most 300 characters');

/** The board and the line's window show what a line is making: tell them it changed */
function tellTheBoard(req, run) {
  const io = req.app.locals.io;
  if (io) emitRealTimeUpdate(io, 'LINE_UPDATED', { line: { _id: run.line, updatedAt: new Date() }, updatedBy: { id: req.user.id, name: req.user.name } });
}

// What a line is making now, what is next, and its last runs
router.get('/line/:lineId', [
  auth(['VIEW_LINES']),
  param('lineId').isMongoId().withMessage('Invalid line'),
  query('past').optional().isInt({ min: 0, max: MAX_PAST_RUNS }).withMessage(`past is a number up to ${MAX_PAST_RUNS}`),
  validateRequest
], catchAsync(async (req, res) => {
  const { lineId } = req.params;
  if (!(await Line.exists({ _id: lineId }))) throw APIError.lineNotFound('Line not found');
  const [now, past, introducing, changeover, firstPiece] = await Promise.all([
    Run.find({ line: lineId, state: { $in: [RUN_STATE.OPEN, RUN_STATE.HELD, RUN_STATE.NEXT] } })
      .populate('startedBy', 'name').populate('lots.by', 'name').lean(),
    Run.find({ line: lineId, state: RUN_STATE.ENDED }).sort({ startedAt: -1 }).limit(Number(req.query.past ?? PAST_RUNS))
      .populate('startedBy', 'name').populate('endedBy', 'name').populate('corrections.by', 'name').lean(),
    runService.introducingIn(lineId),
    // The changeover in progress on the line, while the plant has changeovers switched on:
    // during one to the next run the line makes nothing, and this says why
    isModuleOn('changeovers').then(on => (on
      ? ChangeoverExecution.findOne({ lineId, status: CHANGEOVER_STATUS.IN_PROGRESS }).select('changeoverId kind toToolings nextRun actualStart').lean()
      : null)),
    // The first piece that waits on the line, where the plant's rule asks why a run starts before it
    runService.firstPieceWaiting(lineId)
  ]);
  responsePatterns.success(res, {
    run: now.find(run => run.state === RUN_STATE.OPEN) || null,
    held: now.find(run => run.state === RUN_STATE.HELD) || null,
    next: now.find(run => run.state === RUN_STATE.NEXT) || null,
    past,
    // The toolings in the line that are still being introduced: what runs with one is a trial run
    introducing: introducing.map(({ _id, name, names }) => ({ _id, name, names })),
    changeover: changeover || null,
    firstPiece
  }, 'Runs retrieved successfully');
}));

// Start a run on a line (the one that is open there ends at the same instant), or, with
// planned: true, say what the line makes next
router.post('/', [
  writeOperationsLimiter,
  auth(['MANAGE_RUNS']),
  body('lineId').isMongoId().withMessage('Invalid line'),
  ...whatItMakes,
  body('planned').optional().isBoolean().withMessage('planned is true or false'),
  firstPieceRule,
  validateRequest
], catchAsync(async (req, res) => {
  const { lineId, number, productIds, firstPieceReason } = req.body;
  const planned = yes(req.body.planned);
  const what = { lineId, number, productIds, trial: yes(req.body.trial), userId: req.user.id, firstPieceReason };
  const run = planned ? await runService.planNext(what) : await runService.start(what);
  auditLog(req, { action: 'CREATE', category: 'lines', entityType: 'Run', entityId: run._id, entityName: run.number || run.products.map(p => p.name).join(', '), after: forAudit(run) });
  tellTheBoard(req, run);
  responsePatterns.created(res, run, planned ? 'Next run planned' : 'Run started');
}));

// Start the run that was planned as next
router.post('/:runId/start', [writeOperationsLimiter, auth(['MANAGE_RUNS']), idRule, firstPieceRule, validateRequest], catchAsync(async (req, res) => {
  const run = await runService.startPlanned(await findRun(req.params.runId), req.user.id, new Date(), req.body.firstPieceReason);
  auditLog(req, { action: 'UPDATE', category: 'lines', entityType: 'Run', entityId: run._id, entityName: run.number || run.products.map(p => p.name).join(', '), before: { state: RUN_STATE.NEXT }, after: forAudit(run) });
  tellTheBoard(req, run);
  responsePatterns.success(res, run, 'Run started');
}));

router.post('/:runId/end', [writeOperationsLimiter, auth(['MANAGE_RUNS']), idRule, validateRequest], catchAsync(async (req, res) => {
  const run = await runService.end(await findRun(req.params.runId), req.user.id);
  auditLog(req, { action: 'UPDATE', category: 'lines', entityType: 'Run', entityId: run._id, entityName: run.number || run.products.map(p => p.name).join(', '), before: { state: RUN_STATE.OPEN }, after: forAudit(run) });
  tellTheBoard(req, run);
  responsePatterns.success(res, run, 'Run ended');
}));

// A new coil, a new material lot
router.post('/:runId/lots', [
  writeOperationsLimiter,
  auth(['MANAGE_RUNS']),
  idRule,
  body('note').custom(validateIsText).trim().isLength({ min: 1, max: 200 }).withMessage('A note of up to 200 characters says what changed'),
  validateRequest
], catchAsync(async (req, res) => {
  const run = await runService.noteLot(await findRun(req.params.runId), req.body.note, req.user.id);
  responsePatterns.success(res, run, 'Lot noted');
}));

// Correct a run afterwards, saying why. What it said before is kept.
router.put('/:runId', [
  writeOperationsLimiter,
  auth(['MANAGE_RUNS']),
  idRule,
  ...whatItMakes,
  body('startedAt').optional().isISO8601().withMessage('When it started is a date and time'),
  body('endedAt').optional().isISO8601().withMessage('When it ended is a date and time'),
  body('reason').custom(validateIsText).trim().isLength({ min: 1, max: 300 }).withMessage('Say why it is corrected, in up to 300 characters'),
  validateRequest
], catchAsync(async (req, res) => {
  const run = await findRun(req.params.runId);
  const before = forAudit(run);
  const { number, productIds, startedAt, endedAt, reason } = req.body;
  const trial = req.body.trial === undefined ? undefined : yes(req.body.trial);
  await runService.correct(run, { number, productIds, startedAt, endedAt, trial }, reason, req.user.id);
  auditLog(req, { action: 'UPDATE', category: 'lines', entityType: 'Run', entityId: run._id, entityName: run.number || run.products.map(p => p.name).join(', '), before, after: { ...forAudit(run), reason } });
  tellTheBoard(req, run);
  responsePatterns.success(res, run, 'Run corrected');
}));

// Drop the run that was planned as next. A run that started is ended or corrected, not removed.
router.delete('/:runId', [writeOperationsLimiter, auth(['MANAGE_RUNS']), idRule, validateRequest], catchAsync(async (req, res) => {
  const run = await findRun(req.params.runId);
  if (run.state !== RUN_STATE.NEXT) throw APIError.conflict('Only a run that is planned can be dropped', { reason: 'RUN_NOT_PLANNED' });
  await run.deleteOne();
  auditLog(req, { action: 'DELETE', category: 'lines', entityType: 'Run', entityId: run._id, entityName: run.number || run.products.map(p => p.name).join(', '), before: forAudit(run) });
  tellTheBoard(req, run);
  responsePatterns.success(res, null, 'Planned run dropped');
}));

module.exports = router;
