// routes/signOffs.js
// Who is signed off on what (services/signOffService.js).
const express = require('express');
const router = express.Router();
const { auth } = require('../middleware/auth');
const { readOperationsLimiter, writeOperationsLimiter } = require('../utils/rateLimitUtils');
const responsePatterns = require('../utils/responseHelper');
const { catchAsync } = require('../utils/APIError');
const { auditLog } = require('../utils/auditLogger');
const signOffService = require('../services/signOffService');

// Who can run what: { shift, rows }
router.get('/cover', [readOperationsLimiter, auth(['SIGN_OFF_PEOPLE', 'VIEW_TRAINING_REPORTS'])], catchAsync(async (req, res) => {
  responsePatterns.success(res, await signOffService.cover(), 'Who can run what');
}));

// { person, kind: 'line' | 'skill', item | key, until? }
router.post('/', [writeOperationsLimiter, auth(['SIGN_OFF_PEOPLE'])], catchAsync(async (req, res) => {
  const made = await signOffService.give(req.body, req.user);
  auditLog(req, { action: 'CREATE', category: 'user', entityType: 'SignOff', entityId: made._id, entityName: made.on.name, after: { person: String(made.person), on: made.on.name, until: made.until } });
  responsePatterns.created(res, made, 'Signed off');
}));

// { why }
router.put('/:id/take-back', [writeOperationsLimiter, auth(['SIGN_OFF_PEOPLE'])], catchAsync(async (req, res) => {
  const record = await signOffService.takeBack(req.params.id, req.body?.why, req.user);
  auditLog(req, { action: 'UPDATE', category: 'user', entityType: 'SignOff', entityId: record._id, entityName: record.on.name, after: { takenBack: record.takenBack.why } });
  responsePatterns.success(res, record, 'Taken back');
}));

module.exports = router;
