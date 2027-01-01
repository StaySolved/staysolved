// routes/calendar.js
// The plant's calendar (models/CalendarEntry.js): its holidays and shutdowns, each for the
// whole plant or for some crews or areas. An administrator keeps it in Plant Settings;
// anyone who sees the lines can read it.
const express = require('express');
const router = express.Router();
const { body, param, query } = require('express-validator');
const { auth, authAny } = require('../middleware/auth');
const { readOperationsLimiter, writeOperationsLimiter } = require('../utils/rateLimitUtils');
const responsePatterns = require('../utils/responseHelper');
const { APIError, catchAsync } = require('../utils/APIError');
const { auditLog } = require('../utils/auditLogger');
const { namesRule } = require('../utils/namesRule');
const { validateRequest } = require('../utils/assetCrudHelpers');
const CalendarEntry = require('../models/CalendarEntry');
const calendarService = require('../services/calendarService');
const { plantToday } = require('../config/timezone.config');
const { ASSET_ROLE } = require('../constants/statusEnums');

const VIEWERS = ['VIEW_LINES', 'MANAGE_USERS', 'MANAGE_PLANT_SETTINGS'];
const MANAGERS = ['MANAGE_PLANT_SETTINGS'];
const dayRule = field => query(field).optional().custom(calendarService.isDay).withMessage(`${field} must be YYYY-MM-DD`);
const entryRules = [
  body('name').isString().trim().isLength({ min: 1, max: 80 }).withMessage('An entry needs a name of up to 80 characters'),
  body('note').optional({ values: 'null' }).isString().isLength({ max: 300 }).withMessage('A note can be up to 300 characters'),
  body('crews').optional().isArray({ max: 50 }).withMessage('crews must be a list'),
  body('areas').optional().isArray({ max: 50 }).withMessage('areas must be a list'),
  namesRule,
  validateRequest
];
const idRule = param('entryId').isMongoId().withMessage('Invalid entry ID');
const saved = entry => ({ name: entry.name, kind: entry.kind, from: entry.from, to: entry.to, everyYear: entry.everyYear, crews: entry.crews.map(String), areas: entry.areas.map(String) });

router.use(readOperationsLimiter);

// The calendar between two days (default: from today, a year ahead), in date order
router.get('/', [authAny(VIEWERS), dayRule('from'), dayRule('to'), validateRequest], catchAsync(async (req, res) => {
  const from = req.query.from || plantToday();
  const to = req.query.to || `${Number(from.slice(0, 4)) + 1}${from.slice(4)}`;
  if (to < from) throw APIError.validation('to cannot be before from');
  responsePatterns.success(res, { from, to, entries: await calendarService.between(from, to) }, 'Calendar');
}));

// Who an entry can be for: the plant's crews, and its areas with the names above them
router.get('/choices', auth(MANAGERS), catchAsync(async (req, res) => {
  const [crews, places] = await Promise.all([require('../services/crewService').list(), require('../services/treeService').placesForLines()]);
  responsePatterns.success(res, {
    crews: crews.map(crew => ({ _id: crew._id, name: crew.name, names: crew.names })),
    areas: places.filter(place => place.role === ASSET_ROLE.AREA)
  }, 'Who a calendar entry can be for');
}));

router.post('/', [writeOperationsLimiter, auth(MANAGERS), ...entryRules], catchAsync(async (req, res) => {
  const entry = new CalendarEntry({ name: req.body.name, ...(await calendarService.fieldsFrom(req.body)), addedBy: req.user.id });
  entry.setNames(req.body.names);
  await entry.save();
  auditLog(req, { action: 'CREATE', category: 'system', entityType: 'CalendarEntry', entityId: entry._id, entityName: entry.name, after: saved(entry) });
  responsePatterns.created(res, entry, 'Calendar entry created');
}));

router.put('/:entryId', [writeOperationsLimiter, auth(MANAGERS), idRule, ...entryRules], catchAsync(async (req, res) => {
  const entry = await CalendarEntry.findById(req.params.entryId);
  if (!entry) throw APIError.notFound('Calendar entry not found');
  const before = saved(entry);
  entry.name = req.body.name;
  Object.assign(entry, await calendarService.fieldsFrom(req.body));
  entry.setNames(req.body.names);
  await entry.save();
  auditLog(req, { action: 'UPDATE', category: 'system', entityType: 'CalendarEntry', entityId: entry._id, entityName: entry.name, before, after: saved(entry) });
  responsePatterns.success(res, entry, 'Calendar entry updated');
}));

router.delete('/:entryId', [writeOperationsLimiter, auth(MANAGERS), idRule, validateRequest], catchAsync(async (req, res) => {
  const entry = await CalendarEntry.findById(req.params.entryId);
  if (!entry) throw APIError.notFound('Calendar entry not found');
  await entry.softDelete(req.user.id);
  auditLog(req, { action: 'DELETE', category: 'system', entityType: 'CalendarEntry', entityId: entry._id, entityName: entry.name, before: saved(entry) });
  responsePatterns.success(res, {}, 'Calendar entry removed');
}));

module.exports = router;
