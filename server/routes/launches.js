// routes/launches.js
// Launches. Every change goes through services/launchService.js.
//
//   GET  /                        ?state=: every launch with its stage, dates, open points, owner
//   GET  /:id
//   POST /                        open: { kind, title, products?, toolings?, lines?, plantDate?, customerDate? }
//   PUT  /:id                     change it (whoever manages launches)
//   PUT  /:id/stages/:stage/lines(/:line)   a readiness line: { done?, link?, says? }
//   POST /:id/stages/:stage/sign  { function, openPoints? }
//   POST /:id/stages/:stage/again run the stage again
//   POST /:id/comments            { says }
//   POST /:id/learned             { run, says }

const express = require('express');
const router = express.Router();
const { auth, authAny } = require('../middleware/auth');
const { readOperationsLimiter, writeOperationsLimiter } = require('../utils/rateLimitUtils');
const responsePatterns = require('../utils/responseHelper');
const { catchAsync } = require('../utils/APIError');
const launches = require('../services/launchService');

const WORK = ['MANAGE_LAUNCHES', 'SIGN_LAUNCH_STAGES'];

router.get('/', [readOperationsLimiter, auth(['VIEW_LAUNCHES'])], catchAsync(async (req, res) => {
  return responsePatterns.success(res, { launches: await launches.list({ state: req.query.state }) }, 'Launches');
}));

router.get('/:id', [readOperationsLimiter, auth(['VIEW_LAUNCHES'])], catchAsync(async (req, res) => {
  return responsePatterns.success(res, await launches.one(req.params.id), 'Launch');
}));

router.post('/', [writeOperationsLimiter, auth(['MANAGE_LAUNCHES'])], catchAsync(async (req, res) => {
  return responsePatterns.created(res, await launches.open(req.body || {}, req.user), 'Opened');
}));

router.put('/:id', [writeOperationsLimiter, auth(['MANAGE_LAUNCHES'])], catchAsync(async (req, res) => {
  return responsePatterns.success(res, await launches.change(req.params.id, req.body || {}, req.user), 'Saved');
}));

router.put('/:id/stages/:stage/lines/:line?', [writeOperationsLimiter, authAny(WORK)], catchAsync(async (req, res) => {
  return responsePatterns.success(res, await launches.line(req.params.id, req.params.stage, req.params.line, req.body || {}, req.user), 'Saved');
}));

router.post('/:id/stages/:stage/sign', [writeOperationsLimiter, auth(['SIGN_LAUNCH_STAGES'])], catchAsync(async (req, res) => {
  return responsePatterns.success(res, await launches.sign(req.params.id, req.params.stage, req.body || {}, req.user), 'Signed');
}));

router.post('/:id/stages/:stage/again', [writeOperationsLimiter, auth(['MANAGE_LAUNCHES'])], catchAsync(async (req, res) => {
  return responsePatterns.success(res, await launches.runAgain(req.params.id, req.params.stage, req.user), 'Run again');
}));

router.post('/:id/comments', [writeOperationsLimiter, auth(['VIEW_LAUNCHES'])], catchAsync(async (req, res) => {
  return responsePatterns.success(res, await launches.comment(req.params.id, req.body?.says, req.user), 'Said');
}));

router.post('/:id/learned', [writeOperationsLimiter, auth(['VIEW_LAUNCHES'])], catchAsync(async (req, res) => {
  return responsePatterns.success(res, await launches.learned(req.params.id, req.body?.run, req.body?.says, req.user), 'Kept');
}));

module.exports = router;
