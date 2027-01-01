// routes/absences.js
// Who is absent on a shift (services/absenceService.js): read with that shift's report,
// and set by whoever may mark people absent. One tick, for a shift or from a time in it.
const express = require('express');
const router = express.Router();
const { body, query } = require('express-validator');
const { auth } = require('../middleware/auth');
const { readOperationsLimiter, writeOperationsLimiter } = require('../utils/rateLimitUtils');
const responsePatterns = require('../utils/responseHelper');
const { catchAsync } = require('../utils/APIError');
const { auditLog } = require('../utils/auditLogger');
const { validateRequest } = require('../utils/assetCrudHelpers');
const absenceService = require('../services/absenceService');
const { isShiftKey } = require('../config/timezone.config');

const DAY = /^\d{4}-\d{2}-\d{2}$/;

router.use(readOperationsLimiter);

// A shift's people, each with whether they are ticked absent, and the ones who are
// The kind of an absence (HR) is seen only by whoever may see absences
const seenBy = (user, said) => (user.hasPermission('SEE_ABSENCES') ? said : {
  ...said,
  absent: said.absent.map(({ kind, ...rest }) => rest),
  people: said.people.map(person => (person.absent ? { ...person, absent: { from: person.absent.from } } : person))
});

router.get('/', [
  auth(['VIEW_SHIFT_REPORTS']),
  query('date').matches(DAY).withMessage('date must be YYYY-MM-DD'),
  query('shift').custom(isShiftKey).withMessage('Unknown shift'),
  validateRequest
], catchAsync(async (req, res) => {
  responsePatterns.success(res, seenBy(req.user, await absenceService.forShift(req.query.date, req.query.shift)), 'Who is absent');
}));

// Set the tick, or take it back
router.put('/', [
  writeOperationsLimiter,
  auth(['VIEW_SHIFT_REPORTS', 'MARK_ABSENT']),
  body('date').matches(DAY).withMessage('date must be YYYY-MM-DD'),
  body('shift').custom(isShiftKey).withMessage('Unknown shift'),
  body('person').isMongoId().withMessage('Pick a person'),
  body('absent').isBoolean().withMessage('absent is true or false'),
  body('from').optional({ values: 'falsy' }).matches(/^([01]\d|2[0-3]):[0-5]\d$/).withMessage('from is a time, HH:MM'),
  validateRequest
], catchAsync(async (req, res) => {
  const { date: day, shift: shiftKey, person: personId, from } = req.body;
  const absent = req.body.absent === true || req.body.absent === 'true';
  if (absent) {
    const set = await absenceService.mark({ day, shiftKey, personId, from, byUserId: req.user.id, kind: req.body.kind, user: req.user });
    // The trail says that a tick was set, by whom and for which shift; it is no record of a person's absences
    auditLog(req, { action: 'UPDATE', category: 'user', entityType: 'Absence', entityId: set.person._id, entityName: set.person.name, after: { absent: true, date: day, shift: shiftKey, from: set.from } });
  } else if (await absenceService.unmark({ day, shiftKey, personId })) {
    auditLog(req, { action: 'UPDATE', category: 'user', entityType: 'Absence', entityId: personId, after: { absent: false, date: day, shift: shiftKey } });
  }
  responsePatterns.success(res, seenBy(req.user, await absenceService.forShift(day, shiftKey)), absent ? 'Marked absent' : 'No longer marked absent');
}));

module.exports = router;
