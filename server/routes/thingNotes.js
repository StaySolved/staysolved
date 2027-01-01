// routes/thingNotes.js
// Notes on a line or anything in the tree, with no call (services/thingNoteService.js).
const express = require('express');
const router = express.Router();
const { auth } = require('../middleware/auth');
const { readOperationsLimiter, writeOperationsLimiter } = require('../utils/rateLimitUtils');
const responsePatterns = require('../utils/responseHelper');
const { APIError, catchAsync } = require('../utils/APIError');
const { validateIsText, validateSafeText } = require('../utils/validationRules');
const thingNoteService = require('../services/thingNoteService');

// ?thing=<id> or ?line=<id>
router.get('/', [readOperationsLimiter, auth(['VIEW_LINES'])], catchAsync(async (req, res) => {
  responsePatterns.success(res, { notes: await thingNoteService.list({ thing: req.query.thing, line: req.query.line, limit: req.query.limit }) }, 'Notes');
}));

// { thing, words }
router.post('/', [writeOperationsLimiter, auth(['VIEW_LINES'])], catchAsync(async (req, res) => {
  // (free text: a list or an object is refused, and so is anything that is not safe to show)
  try {
    validateIsText(req.body?.words);
    validateSafeText(req.body?.words);
  } catch (error) {
    throw APIError.validation(error.message);
  }
  responsePatterns.created(res, await thingNoteService.add(req.body, req.user), 'Note added');
}));

module.exports = router;
