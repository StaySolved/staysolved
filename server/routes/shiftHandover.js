// routes/shiftHandover.js
// The handover note of a shift.
//   GET /api/shift-handover?date=YYYY-MM-DD&shift=first   { handover: the whole plant's note or null, notes: every note }
//   PUT /api/shift-handover  { date, shift, note, about? } write or replace one (about: { kind, item }; the whole plant's without)
//   POST /api/shift-handover/:id/read                      the person has read it
//   GET /api/shift-handover/choices                        the areas, lines and trades a note can be for

const express = require('express');
const router = express.Router();
const { body, query, validationResult } = require('express-validator');
const { auth } = require('../middleware/auth');
const { readOperationsLimiter, writeOperationsLimiter } = require('../utils/rateLimitUtils');
const responsePatterns = require('../utils/responseHelper');
const { APIError, catchAsync } = require('../utils/APIError');
const { SHIFTS, isShiftKey } = require('../config/timezone.config');
const handoverService = require('../services/handoverService');

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const check = (req) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) throw APIError.validation('Validation error', errors.array());
};

router.get('/choices', [auth(['VIEW_LINES']), readOperationsLimiter], catchAsync(async (req, res) => {
  responsePatterns.success(res, await handoverService.choices(), 'What a note can be for');
}));

router.post('/:id/read', [auth(['VIEW_LINES']), writeOperationsLimiter], catchAsync(async (req, res) => {
  responsePatterns.success(res, { handover: await handoverService.read(req.params.id, req.user) }, 'Read');
}));

router.get('/', [
  auth(['VIEW_LINES']),
  readOperationsLimiter,
  query('date').matches(DATE).withMessage('date must be YYYY-MM-DD'),
  // Any shift's key: a note written for a shift the plant has since removed can still be read
  query('shift').custom(isShiftKey).withMessage('Unknown shift')
], catchAsync(async (req, res) => {
  check(req);
  const notes = await handoverService.forShift(req.query.date, req.query.shift, req.user);
  responsePatterns.success(res, {
    // The whole plant's note, as before, and every note of the shift
    handover: notes.find(note => note.about.kind === 'plant') || null,
    notes
  }, 'Handover notes');
}));

router.put('/', [
  // Writing the note is its own permission; reading it comes with seeing the lines
  auth(['VIEW_LINES', 'WRITE_HANDOVER']),
  writeOperationsLimiter,
  body('date').matches(DATE).withMessage('date must be YYYY-MM-DD'),
  body('shift').custom(value => Boolean(SHIFTS[value])).withMessage('Unknown shift'),
  body('note').isString().isLength({ max: 2000 }).withMessage('A note can be up to 2,000 characters')
], catchAsync(async (req, res) => {
  check(req);
  const handover = await handoverService.write({ date: req.body.date, shift: req.body.shift, shiftName: SHIFTS[req.body.shift].name, about: req.body.about, note: req.body.note }, req.user);
  responsePatterns.success(res, { handover }, 'Saved');
}));

module.exports = router;
