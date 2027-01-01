// routes/tablets.js
// Shared tablets (services/tabletService.js): registered and taken back by whoever manages
// them; a registered tablet reads the names for its sign-in page with its own token.
const express = require('express');
const router = express.Router();
const { auth } = require('../middleware/auth');
const { readOperationsLimiter, writeOperationsLimiter } = require('../utils/rateLimitUtils');
const responsePatterns = require('../utils/responseHelper');
const { catchAsync } = require('../utils/APIError');
const { auditLog } = require('../utils/auditLogger');
const { notOnDemo } = require('../middleware/demoLock');
const tabletService = require('../services/tabletService');

const manage = [notOnDemo, auth(['MANAGE_TABLETS'])];
const forList = tablet => ({
  _id: tablet._id, name: tablet.name, place: tablet.place ? { _id: tablet.place._id, name: tablet.place.name, names: tablet.place.names } : null,
  createdBy: tablet.createdBy?.name || '', createdAt: tablet.createdAt, lastSeenAt: tablet.lastSeenAt, revokedAt: tablet.revokedAt
});

// The names for a registered tablet's sign-in page. No sign-in: the tablet's token, in a header.
router.get('/people', [readOperationsLimiter, notOnDemo], catchAsync(async (req, res) => {
  responsePatterns.success(res, await tabletService.people(req.get('X-Tablet-Token')), 'Who signs in here');
}));

// { tablets, places: the lines and areas a tablet can stand at }
router.get('/', [readOperationsLimiter, ...manage], catchAsync(async (req, res) => {
  const [tablets, places] = await Promise.all([
    tabletService.list(),
    require('../models/Asset').find({ role: { $in: ['area', 'line'] } }).inUse().select('name names role').sort({ name: 1 }).lean()
  ]);
  responsePatterns.success(res, { tablets: tablets.map(forList), places }, 'Shared tablets');
}));

// { name, place? }: the answer is the only time the tablet's token is shown
router.post('/', [writeOperationsLimiter, ...manage], catchAsync(async (req, res) => {
  const { token, record } = await tabletService.register(req.body, req.user);
  auditLog(req, { action: 'CREATE', category: 'system', entityType: 'Tablet', entityId: record._id, entityName: record.name, after: { place: record.place?.name || null } });
  responsePatterns.created(res, { token, record: forList(record) }, 'Tablet registered');
}));

router.delete('/:id', [writeOperationsLimiter, ...manage], catchAsync(async (req, res) => {
  const record = await tabletService.revoke(req.params.id, req.user);
  auditLog(req, { action: 'DELETE', category: 'system', entityType: 'Tablet', entityId: record._id, entityName: record.name, after: { revokedAt: record.revokedAt } });
  responsePatterns.success(res, null, 'Registration taken back');
}));

module.exports = router;
