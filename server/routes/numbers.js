// routes/numbers.js
// The plant's numbers (services/numberService.js), each with the target the plant sets.
const express = require('express');
const router = express.Router();
const { auth } = require('../middleware/auth');
const { readOperationsLimiter, writeOperationsLimiter } = require('../utils/rateLimitUtils');
const responsePatterns = require('../utils/responseHelper');
const { catchAsync } = require('../utils/APIError');
const { auditLog } = require('../utils/auditLogger');
const numberService = require('../services/numberService');

router.use(readOperationsLimiter);

// ?days=7|28|90
router.get('/', auth(['VIEW_ANALYTICS']), catchAsync(async (req, res) => {
  responsePatterns.success(res, await numberService.numbers({ days: req.query.days }), 'The plant\'s numbers');
}));

// { targets: { [key]: a number, or null for none } }
router.put('/targets', [writeOperationsLimiter, auth(['MANAGE_PLANT_SETTINGS'])], catchAsync(async (req, res) => {
  await numberService.setTargets(req.body?.targets, req.user.id);
  auditLog(req, { action: 'UPDATE', category: 'system', entityType: 'PlantSettings', entityName: 'targets', after: req.body?.targets });
  responsePatterns.success(res, await numberService.numbers({ days: req.query.days }), 'Targets saved');
}));

module.exports = router;
