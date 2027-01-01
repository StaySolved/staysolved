// routes/problemSolving.js
// Problem-solving records. Every change goes through
// services/problemCaseService.js, which says who may do what.
//
//   GET  /                ?state=open|closed|all&mine=true
//   GET  /offer           ?problem=<id>&line=<id>: whether a record is offered for it
//   GET  /:id
//   POST /                open: { kind, title, source?, from?, problem?, line?, team?, answers? }
//   PUT  /:id             change what it says (its owner, its team, or whoever manages)
//   POST /:id/close       { note? }: someone other than its owner says the fix held

const express = require('express');
const router = express.Router();
const { auth, authAny } = require('../middleware/auth');
const { readOperationsLimiter, writeOperationsLimiter } = require('../utils/rateLimitUtils');
const responsePatterns = require('../utils/responseHelper');
const { catchAsync } = require('../utils/APIError');
const cases = require('../services/problemCaseService');

router.get('/', [readOperationsLimiter, auth(['VIEW_PROBLEM_SOLVING'])], catchAsync(async (req, res) => {
  const records = await cases.list({ state: req.query.state, mine: req.query.mine === 'true' }, req.user);
  return responsePatterns.success(res, { records }, 'Problem-solving records');
}));

router.get('/offer', [readOperationsLimiter, auth(['VIEW_PROBLEM_SOLVING'])], catchAsync(async (req, res) => {
  return responsePatterns.success(res, await cases.offer(req.query.problem, req.query.line), 'Offer');
}));

router.get('/:id', [readOperationsLimiter, auth(['VIEW_PROBLEM_SOLVING'])], catchAsync(async (req, res) => {
  return responsePatterns.success(res, await cases.one(req.params.id), 'Problem-solving record');
}));

router.post('/', [writeOperationsLimiter, authAny(['OPEN_PROBLEM_SOLVING', 'MANAGE_PROBLEM_SOLVING'])], catchAsync(async (req, res) => {
  return responsePatterns.created(res, await cases.open(req.body || {}, req.user), 'Opened');
}));

router.put('/:id', [writeOperationsLimiter, auth(['VIEW_PROBLEM_SOLVING'])], catchAsync(async (req, res) => {
  return responsePatterns.success(res, await cases.change(req.params.id, req.body || {}, req.user), 'Saved');
}));

router.post('/:id/close', [writeOperationsLimiter, authAny(['OPEN_PROBLEM_SOLVING', 'MANAGE_PROBLEM_SOLVING'])], catchAsync(async (req, res) => {
  return responsePatterns.success(res, await cases.close(req.params.id, req.body || {}, req.user), 'Closed');
}));

module.exports = router;
