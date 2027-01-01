// routes/callKinds.js
// The plant's kinds of call (models/CallKind.js): the list kept beside the problem list,
// and each kind switched off or on again. Anyone who sees the lines reads it (the report
// form offers the kinds); the people who keep the problem list change it.
const express = require('express');
const router = express.Router();
const { body, param } = require('express-validator');
const { auth } = require('../middleware/auth');
const { readOperationsLimiter, writeOperationsLimiter } = require('../utils/rateLimitUtils');
const responsePatterns = require('../utils/responseHelper');
const { APIError, catchAsync } = require('../utils/APIError');
const { validateRequest } = require('../utils/assetCrudHelpers');
const { auditLog } = require('../utils/auditLogger');
const { namedListRoutes } = require('../utils/namedListRoutes');
const { setActive } = require('../services/optionLists');
const CallKind = require('../models/CallKind');
const Issue = require('../models/Issue');
const callKindService = require('../services/callKindService');

router.use(readOperationsLimiter);

// What a kind holds beside its name. The plant's problem kind is the code's: it always asks
// for the fix and is never counted only, so only its icon is taken. (isBuiltIn is set by the
// rule below from the kind as it is saved, never taken from the request.)
const defined = values => Object.fromEntries(Object.entries(values).filter(([, value]) => value !== undefined));
const rulesOf = source => defined(source.isBuiltIn
  ? { icon: source.icon }
  : { icon: source.icon, asksFix: source.asksFix === true && source.countedOnly !== true, countedOnly: source.countedOnly === true,
    // Left as it is when the request does not say (a call for quality, on the Quality Overview)
    forQuality: source.forQuality === undefined ? undefined : source.forQuality === true });

// Switch a kind off (no longer offered on the report form; its calls keep it) or on again
router.put('/:itemId/active', [
  writeOperationsLimiter, auth(['MANAGE_PROBLEMS']),
  param('itemId').isMongoId().withMessage('Invalid kind of call'),
  body('isActive').isBoolean().withMessage('isActive is true or false'),
  validateRequest
], catchAsync(async (req, res) => {
  const kind = await CallKind.findById(req.params.itemId);
  if (!kind) throw APIError.notFound('Kind of call not found');
  const active = req.body.isActive === true || req.body.isActive === 'true';
  if (kind.builtIn && !active) throw APIError.conflict('Problems are always offered. This kind can be renamed, not switched off.', { reason: 'BUILT_IN_KIND' });
  setActive(kind, active, req.user.id);
  await kind.save();
  auditLog(req, { action: 'UPDATE', category: 'issue', entityType: 'CallKind', entityId: kind._id, entityName: kind.name, after: { isActive: active } });
  responsePatterns.success(res, kind, active ? 'Kind of call offered again' : 'Kind of call no longer offered');
}));

namedListRoutes(router, {
  path: '',
  Model: CallKind,
  what: 'kind of call',
  key: 'kinds',
  countKey: 'calls',
  viewers: ['VIEW_LINES', 'MANAGE_PROBLEMS'],
  managers: ['MANAGE_PROBLEMS'],
  read: userId => callKindService.kinds(userId),
  counts: async () => {
    const counts = new Map((await Issue.aggregate([
      { $match: { isProblem: false, 'kind.id': { $ne: null } } }, { $group: { _id: '$kind.id', count: { $sum: 1 } } }
    ])).map(row => [String(row._id), row.count]));
    // Every problem counts as one, also the ones reported before a plant had kinds
    const problem = await CallKind.findOne({ builtIn: 'problem' }).select('_id').lean();
    if (problem) counts.set(String(problem._id), await Issue.countDocuments({ isProblem: { $ne: false } }));
    return counts;
  },
  rules: [
    body('icon').optional().isIn(CallKind.ICONS).withMessage('Pick an icon from the list'),
    body('asksFix').optional().isBoolean().withMessage('asksFix is true or false'),
    body('countedOnly').optional().isBoolean().withMessage('countedOnly is true or false'),
    body('forQuality').optional().isBoolean().withMessage('forQuality is true or false'),
    // The code's own kind keeps its rules
    body('name').custom(async (_, { req }) => {
      const before = req.params.itemId ? await CallKind.findById(req.params.itemId).select('builtIn').lean() : null;
      req.body.isBuiltIn = Boolean(before?.builtIn);
      return true;
    })
  ],
  fields: rulesOf,
  // A kind that calls were sent as is switched off, not removed: its calls name it
  onRemove: async (kind) => {
    if (kind.builtIn) throw APIError.conflict('Problems are always offered. This kind can be renamed, not removed.', { reason: 'BUILT_IN_KIND' });
    const used = await Issue.countDocuments({ 'kind.id': kind._id });
    if (used) throw APIError.conflict(`${used} call${used === 1 ? ' was' : 's were'} sent as this kind. Switch it off instead: it then leaves the report form and its calls keep it.`, { reason: 'KIND_IN_USE', count: used });
    return {};
  }
});

module.exports = router;
