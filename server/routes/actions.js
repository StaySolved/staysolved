// routes/actions.js
// Actions (services/actionService.js): something to be done, with an owner, a date or an
// occasion, and a state; hung on anything or standing alone. Anyone signed in works the
// actions that are theirs; VIEW_ACTIONS sees the plant's, MANAGE_ACTIONS adds them for
// others and changes anyone's (the service says who may do what to which).
const express = require('express');
const router = express.Router();
const { auth } = require('../middleware/auth');
const { readOperationsLimiter, writeOperationsLimiter } = require('../utils/rateLimitUtils');
const responsePatterns = require('../utils/responseHelper');
const { catchAsync } = require('../utils/APIError');
const { auditLog } = require('../utils/auditLogger');
const actionService = require('../services/actionService');

router.use(readOperationsLimiter);

// A list: ?list=mine|overdue|passed_up|all|parked|closed, and ?aboutKind=&aboutItem= for
// what hangs on one record
router.get('/', auth(), catchAsync(async (req, res) => {
  const { list = 'mine', aboutKind, aboutItem } = req.query;
  const actions = await actionService.list(list, req.user, { about: { kind: aboutKind, item: aboutItem } });
  responsePatterns.success(res, { list, actions }, 'Actions');
}));

// How many are mine, overdue and passed up
router.get('/counts', auth(), catchAsync(async (req, res) => {
  responsePatterns.success(res, await actionService.counts(req.user), 'Action counts');
}));

router.post('/', [writeOperationsLimiter, auth()], catchAsync(async (req, res) => {
  const action = await actionService.create(req.body || {}, req.user);
  auditLog(req, { action: 'CREATE', category: 'issue', entityType: 'Action', entityId: action._id, entityName: action.what.slice(0, 80), after: { owner: action.owner?.name, due: action.due, about: action.about?.name } });
  responsePatterns.created(res, action, 'Action added');
}));

// Opening it: the person it was passed up to is seen to have opened it
router.get('/:id', auth(), catchAsync(async (req, res) => {
  responsePatterns.success(res, await actionService.open(req.params.id, req.user), 'Action');
}));

// What it says, who owns it, when it is due: { what?, owner?, due?: { date | occasion }, reason? }
router.put('/:id', [writeOperationsLimiter, auth()], catchAsync(async (req, res) => {
  responsePatterns.success(res, await actionService.change(req.params.id, req.body || {}, req.user), 'Action changed');
}));

const step = (name, said) => router.post(`/:id/${name}`, [writeOperationsLimiter, auth()], catchAsync(async (req, res) => {
  responsePatterns.success(res, await actionService[said](req.params.id, req.body || {}, req.user), 'Action changed');
}));
step('notes', 'note');       // { text, photo? }
step('done', 'done');        // { note? }
step('park', 'park');        // { reason, lookAgainOn }
step('drop', 'drop');        // { reason }
step('pass-up', 'passUp');   // { to, note? }

router.post('/:id/reopen', [writeOperationsLimiter, auth()], catchAsync(async (req, res) => {
  responsePatterns.success(res, await actionService.reopen(req.params.id, req.user), 'Action reopened');
}));

module.exports = router;
