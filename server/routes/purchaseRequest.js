// routes/purchaseRequest.js
// Purchase requests. Every change goes through
// services/purchaseService.js, which says who may do what.
//
//   GET  /                 ?view=mine|toApprove|toOrder|ordered|all, or ?issue=<id> (those asked on a wait)
//   GET  /:id
//   POST /                 ask: { kind, items | service, why?, urgency?, for?, issue?, bought? }
//   PUT  /:id/approve      PUT /:id/refuse { why }
//   PUT  /:id/order        { vendor?, number?, due? }
//   PUT  /:id/receive      { where?, note? }
//   PUT  /:id/cancel       { why? }

const express = require('express');
const router = express.Router();
const { auth, authAny } = require('../middleware/auth');
const { readOperationsLimiter, writeOperationsLimiter } = require('../utils/rateLimitUtils');
const responsePatterns = require('../utils/responseHelper');
const { catchAsync } = require('../utils/APIError');
const purchases = require('../services/purchaseService');

const SEES = ['CREATE_PURCHASE_REQUEST', 'MANAGE_PURCHASE_REQUESTS', 'APPROVE_PURCHASE_REQUESTS'];

router.get('/', [readOperationsLimiter, authAny([...SEES, 'VIEW_LINES'])], catchAsync(async (req, res) => {
  // (someone who only sees the lines reads the requests on an issue's wait, and no more)
  if (!req.query.issue && !SEES.some(key => req.user.hasPermission(key))) {
    return responsePatterns.success(res, { requests: [] }, 'No requests');
  }
  const requests = await purchases.list({ view: req.query.view, issue: req.query.issue, limit: req.query.limit }, req.user);
  return responsePatterns.success(res, { requests }, 'Purchase requests');
}));

router.get('/:id', [readOperationsLimiter, authAny([...SEES, 'VIEW_LINES'])], catchAsync(async (req, res) => {
  return responsePatterns.success(res, await purchases.one(req.params.id, req.user), 'Purchase request');
}));

router.post('/', [writeOperationsLimiter, auth(['CREATE_PURCHASE_REQUEST'])], catchAsync(async (req, res) => {
  return responsePatterns.created(res, await purchases.ask(req.body || {}, req.user), 'Asked for');
}));

router.put('/:id/approve', [writeOperationsLimiter, auth(['APPROVE_PURCHASE_REQUESTS'])], catchAsync(async (req, res) => {
  return responsePatterns.success(res, await purchases.approve(req.params.id, req.user), 'Approved');
}));

router.put('/:id/refuse', [writeOperationsLimiter, auth(['APPROVE_PURCHASE_REQUESTS'])], catchAsync(async (req, res) => {
  return responsePatterns.success(res, await purchases.refuse(req.params.id, req.body?.why, req.user), 'Refused');
}));

router.put('/:id/order', [writeOperationsLimiter, auth(['MANAGE_PURCHASE_REQUESTS'])], catchAsync(async (req, res) => {
  return responsePatterns.success(res, await purchases.order(req.params.id, req.body || {}, req.user), 'Ordered');
}));

router.put('/:id/receive', [writeOperationsLimiter, auth(['MANAGE_PURCHASE_REQUESTS'])], catchAsync(async (req, res) => {
  return responsePatterns.success(res, await purchases.receive(req.params.id, req.body || {}, req.user), 'Received');
}));

router.put('/:id/cancel', [writeOperationsLimiter, authAny(['CREATE_PURCHASE_REQUEST', 'MANAGE_PURCHASE_REQUESTS'])], catchAsync(async (req, res) => {
  return responsePatterns.success(res, await purchases.cancel(req.params.id, req.body?.why, req.user), 'Called off');
}));

module.exports = router;
