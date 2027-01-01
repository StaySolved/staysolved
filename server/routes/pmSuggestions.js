// routes/pmSuggestions.js
// PM tasks suggested from root causes that keep coming back on a line
// (services/pmSuggestionService.js). PM itself is a kind of check (services/checkService.js);
// a suggestion that is taken becomes a question on a PM check, and this remembers which.
const express = require('express');
const router = express.Router();
const { body, validationResult } = require('express-validator');
const { auth } = require('../middleware/auth');
const { readOperationsLimiter, writeOperationsLimiter } = require('../utils/rateLimitUtils');
const responsePatterns = require('../utils/responseHelper');
const { APIError, catchAsync } = require('../utils/APIError');
const pmSuggestionService = require('../services/pmSuggestionService');
const CheckPlan = require('../models/CheckPlan');

const suggestionRules = [
  body('lineId').isMongoId().withMessage('Invalid line'),
  body('rootCause').isString().trim().isLength({ min: 1, max: 80 }).withMessage('A root cause is needed')
];
const checked = (req) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) throw APIError.validation(errors.array()[0].msg, errors.array());
};
const manage = auth(['MANAGE_CHECKS']);

// The suggestions open now, and what became of the ones that were added
router.get('/suggestions', [manage, readOperationsLimiter], catchAsync(async (req, res) => {
  responsePatterns.success(res, await pmSuggestionService.getSuggestions(), 'Suggested PM tasks');
}));

// Not needed: remembered for that cause and line, so it is not suggested again
router.post('/suggestions/dismiss', [manage, writeOperationsLimiter, ...suggestionRules], catchAsync(async (req, res) => {
  checked(req);
  const { lineId, rootCause } = req.body;
  await pmSuggestionService.answer({ lineId, rootCause, status: 'dismissed', userId: req.user.id });
  responsePatterns.success(res, { dismissed: true }, 'Suggestion dismissed');
}));

// A question was added to a PM check from the suggestion. Kept with how often the cause
// came back before, so the row can say later whether it helped.
router.post('/suggestions/added', [manage, writeOperationsLimiter, ...suggestionRules, body('planId').isMongoId().withMessage('Invalid PM check')], catchAsync(async (req, res) => {
  checked(req);
  const { lineId, rootCause, planId } = req.body;
  if (!await CheckPlan.exists({ _id: planId, kind: 'pm' })) throw APIError.notFound('PM check not found');
  await pmSuggestionService.answer({ lineId, rootCause, status: 'added', planId, userId: req.user.id });
  responsePatterns.success(res, { added: true }, 'Suggestion noted as added');
}));

module.exports = router;
