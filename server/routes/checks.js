// routes/checks.js
// Checks (services/checkService.js): the plans the plant writes, and each time one is done.
const express = require('express');
const router = express.Router();
const { auth } = require('../middleware/auth');
const { readOperationsLimiter, writeOperationsLimiter } = require('../utils/rateLimitUtils');
const responsePatterns = require('../utils/responseHelper');
const { APIError, catchAsync } = require('../utils/APIError');
const multer = require('multer');
const { createMulterConfig } = require('../utils/fileUtils');
const { MAX_IMAGE_SIZE } = require('../constants/fileLimits');
const { auditLog } = require('../utils/auditLogger');
const checkService = require('../services/checkService');

// A check's photos sit with the app's other files (the uploads folder, S3 or Cloudinary)
const upload = multer(createMulterConfig('staysolved-checks', 'check', { fileSize: MAX_IMAGE_SIZE, files: 1 }));

router.use(readOperationsLimiter);
const see = auth(['VIEW_CHECKS']);
const doIt = [writeOperationsLimiter, auth(['DO_CHECKS'])];
const manage = [writeOperationsLimiter, auth(['MANAGE_CHECKS'])];

// The plans: ?all=true for the switched-off ones too (the set-up page), ?kind=, ?place=
router.get('/plans', see, catchAsync(async (req, res) => {
  const all = req.query.all === 'true' && req.user.hasPermission('MANAGE_CHECKS');
  // forMe: the plan names no roles, or names the person's
  const roles = [req.user.dynamicRole, ...(req.user.additionalRoles || [])].filter(Boolean).map(role => String(role._id || role));
  const mine = plan => !(plan.roles || []).length || plan.roles.some(role => roles.includes(String(role)));
  const plans = (await checkService.plans({ all, kind: req.query.kind, place: req.query.place })).map(plan => ({ ...plan, forMe: mine(plan) }));
  responsePatterns.success(res, { plans, types: checkService.CHECK_TYPES }, 'Checks');
}));

// The plant's roles, for saying whose a check is (names only)
router.get('/roles', auth(['MANAGE_CHECKS']), catchAsync(async (req, res) => {
  const roles = await require('../models/Role').find({}).select('name').sort({ name: 1 }).lean();
  responsePatterns.success(res, { roles }, 'Roles');
}));

// A change to a changeover's checklist is signed, where the plant's rule says so
const signIfChecklist = async (req, kind) => {
  if (kind === 'changeover' && await require('../services/ruleService').get('signChecklistTemplates')) {
    await require('../middleware/electronicSignature').verifyElectronicSignature(req, 'changeover_checklist_change');
  }
};

router.post('/plans', manage, catchAsync(async (req, res) => {
  await signIfChecklist(req, req.body?.kind);
  const plan = await checkService.savePlan(null, req.body || {}, req.user);
  auditLog(req, { action: 'CREATE', category: 'system', entityType: 'CheckPlan', entityId: plan._id, entityName: plan.name, after: { kind: plan.kind, place: plan.place?.name, questions: plan.fields.length } });
  responsePatterns.created(res, plan, 'Check added');
}));

router.put('/plans/:id', manage, catchAsync(async (req, res) => {
  const was = /^[a-f0-9]{24}$/i.test(req.params.id) ? await require('../models/CheckPlan').findById(req.params.id).select('kind').lean() : null;
  await signIfChecklist(req, was?.kind === 'changeover' ? 'changeover' : req.body?.kind);
  const plan = await checkService.savePlan(req.params.id, req.body || {}, req.user);
  auditLog(req, { action: 'UPDATE', category: 'system', entityType: 'CheckPlan', entityId: plan._id, entityName: plan.name, after: { kind: plan.kind, place: plan.place?.name, questions: plan.fields.filter(field => !field.retired).length, isActive: plan.switchedOffAt == null } });
  responsePatterns.success(res, plan, 'Check saved');
}));

// Start one (or carry on the one that is open for this plan)
router.post('/plans/:id/start', doIt, catchAsync(async (req, res) => {
  responsePatterns.success(res, await checkService.start(req.params.id, req.user), 'Check started');
}));

// Nobody did it in the period before this one: { reason }
router.post('/plans/:id/missed', doIt, catchAsync(async (req, res) => {
  const check = await checkService.missed(req.params.id, req.body || {}, req.user);
  auditLog(req, { action: 'CREATE', category: 'system', entityType: 'Check', entityId: check._id, entityName: check.name, after: { state: 'missed', period: check.period?.key, reason: check.missedReason } });
  responsePatterns.created(res, check, 'Kept');
}));

// How a kind of check went, week by week and plan by plan: ?kind=pm&weeks=12
router.get('/trends', see, catchAsync(async (req, res) => {
  responsePatterns.success(res, await checkService.trends({ kind: req.query.kind, weeks: req.query.weeks }), 'Trends');
}));

// How the scored checks of a kind went (audits), plan by plan and heading by heading: ?kind=audit
router.get('/scores', see, catchAsync(async (req, res) => {
  responsePatterns.success(res, await checkService.scores({ kind: req.query.kind, weeks: req.query.weeks }), 'Scores');
}));

// The checks done and open: ?state=open|done, ?kind=, ?place=, ?plan=
router.get('/', see, catchAsync(async (req, res) => {
  responsePatterns.success(res, { checks: await checkService.list(req.query) }, 'Checks');
}));

// The gauges: things that have a calibration check, with whether each is overdue
router.get('/gauges', see, catchAsync(async (req, res) => {
  responsePatterns.success(res, { gauges: await checkService.gauges() }, 'Gauges');
}));

router.get('/:id', see, catchAsync(async (req, res) => {
  responsePatterns.success(res, await checkService.found(req.params.id), 'Check');
}));

// A photo for one of its questions: the file is kept with the app's other files, and what
// comes back ({ path }) is the answer to give for that question
router.post('/:id/photos', [...doIt, upload.single('photo')], catchAsync(async (req, res) => {
  if (!req.file) throw APIError.validation('Send a photo');
  await checkService.found(req.params.id);
  responsePatterns.success(res, { path: req.file.path }, 'Photo kept');
}));

// A wrong answer on a check that is done: { field, value, reason }; the original is kept
router.post('/:id/corrections', doIt, catchAsync(async (req, res) => {
  const check = await checkService.correct(req.params.id, req.body, req.user);
  auditLog(req, { action: 'UPDATE', category: 'system', entityType: 'Check', entityId: check._id, entityName: check.name, after: { corrected: req.body?.field, reason: req.body?.reason } });
  responsePatterns.success(res, check, 'Answer corrected');
}));

// Say which gauge an open check used: { gauge: a thing's id, or null }
router.put('/:id/gauge', doIt, catchAsync(async (req, res) => {
  responsePatterns.success(res, await checkService.useGauge(req.params.id, req.body?.gauge || null, req.user), 'Gauge kept');
}));

// Answer some of its questions: { answers: { [field key]: value }, notes?: { [field key]: words } }
router.put('/:id/answers', doIt, catchAsync(async (req, res) => {
  responsePatterns.success(res, await checkService.answer(req.params.id, req.body?.answers, req.user, { notes: req.body?.notes }), 'Answers kept');
}));

// Someone starts a step of a checklist (its time runs from here)
router.post('/:id/steps/:key/start', doIt, catchAsync(async (req, res) => {
  responsePatterns.success(res, await checkService.startStep(req.params.id, req.params.key, req.user), 'Step started');
}));

router.post('/:id/confirm', doIt, catchAsync(async (req, res) => {
  responsePatterns.success(res, await checkService.confirm(req.params.id, req.user), 'Check confirmed');
}));

// { answers?: the last ones, lateReason?: why, where it is finished after its period }
router.post('/:id/finish', doIt, catchAsync(async (req, res) => {
  const check = await checkService.finish(req.params.id, req.body?.answers, req.user, { lateReason: req.body?.lateReason, notes: req.body?.notes, clientKey: require('../utils/clientKey').clientKeyOf(req) });
  auditLog(req, { action: 'UPDATE', category: 'system', entityType: 'Check', entityId: check._id, entityName: check.name, after: { state: 'done', place: check.place?.name, result: check.result } });
  responsePatterns.success(res, check, 'Check done');
}));

module.exports = router;
