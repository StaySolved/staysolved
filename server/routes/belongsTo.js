// routes/belongsTo.js
// What a problem can belong to (services/belongsToService.js): what the resolve and defer
// forms offer for an issue, and the plant's own list of choices that are not things.
const express = require('express');
const router = express.Router();
const { param, query } = require('express-validator');
const { auth } = require('../middleware/auth');
const { readOperationsLimiter } = require('../utils/rateLimitUtils');
const responsePatterns = require('../utils/responseHelper');
const { APIError, catchAsync } = require('../utils/APIError');
const { validateRequest } = require('../utils/assetCrudHelpers');
const { namedListRoutes } = require('../utils/namedListRoutes');
const Line = require('../models/Line');
const Issue = require('../models/Issue');
const BelongsToChoice = require('../models/BelongsToChoice');
const belongsToService = require('../services/belongsToService');
const { BELONGS_TO } = require('../constants/statusEnums');

router.use(readOperationsLimiter);

// The plant's own choices (the material). An issue keeps the name of what it belongs to,
// so one can be removed whatever used it.
namedListRoutes(router, {
  path: '/choices',
  Model: BelongsToChoice,
  what: 'choice',
  key: 'choices',
  countKey: 'issues',
  viewers: ['VIEW_LINES', 'MANAGE_RESOLUTION_OPTIONS'],
  managers: ['MANAGE_RESOLUTION_OPTIONS'],
  read: () => belongsToService.choices(),
  counts: async () => new Map((await Issue.aggregate([
    { $match: { 'belongsTo.kind': BELONGS_TO.OTHER } }, { $group: { _id: '$belongsTo.item', count: { $sum: 1 } } }
  ])).map(row => [String(row._id), row.count])),
  onRemove: async () => ({})
});

// What the form offers for an issue on a line (or, with no issue, for the line as it is)
router.get('/line/:lineId', [
  auth(['VIEW_LINES']),
  param('lineId').isMongoId().withMessage('Invalid line'),
  query('issueId').optional().isMongoId().withMessage('Invalid issue'),
  validateRequest
], catchAsync(async (req, res) => {
  const { lineId } = req.params;
  if (!(await Line.exists({ _id: lineId }))) throw APIError.lineNotFound('Line not found');
  const issue = req.query.issueId ? await Issue.findOne({ _id: req.query.issueId, line: lineId }).select('run').lean() : null;
  responsePatterns.success(res, await belongsToService.offered(lineId, issue), 'What it can belong to');
}));

module.exports = router;
