// routes/crews.js
// The plant's crews (models/Crew.js): the list an administrator keeps in Plant Settings,
// and which crews are on a shift on a day (services/crewService.js).
const express = require('express');
const router = express.Router();
const { body, query } = require('express-validator');
const { authAny } = require('../middleware/auth');
const { readOperationsLimiter } = require('../utils/rateLimitUtils');
const responsePatterns = require('../utils/responseHelper');
const { APIError, catchAsync } = require('../utils/APIError');
const { validateRequest } = require('../utils/assetCrudHelpers');
const { namedListRoutes } = require('../utils/namedListRoutes');
const Crew = require('../models/Crew');
const User = require('../models/User');
const crewService = require('../services/crewService');
const { isShiftKey } = require('../config/timezone.config');

// Anyone who sees the lines sees which crew is on; the people who add people pick a crew
const VIEWERS = ['VIEW_LINES', 'MANAGE_USERS', 'MANAGE_PLANT_SETTINGS'];

router.use(readOperationsLimiter);

// Which crews are on: now, or on a shift on a day (?date=YYYY-MM-DD&shift=key)
router.get('/on', [
  authAny(VIEWERS),
  query('date').optional().matches(/^\d{4}-\d{2}-\d{2}$/).withMessage('date must be YYYY-MM-DD'),
  query('shift').optional().custom(isShiftKey).withMessage('Unknown shift'),
  validateRequest
], catchAsync(async (req, res) => {
  const { date, shift } = req.query;
  if (Boolean(date) !== Boolean(shift)) throw APIError.validation('Give a date and a shift, or neither for now');
  const answer = date
    ? { shift: { key: shift }, date, crews: await crewService.crewsOn(shift, date) }
    : await crewService.on();
  responsePatterns.success(res, {
    shift: answer.shift,
    date: answer.date,
    crews: answer.crews.map(crew => ({ _id: crew._id, name: crew.name, names: crew.names }))
  }, 'Crews on');
}));

namedListRoutes(router, {
  path: '',
  Model: Crew,
  what: 'crew',
  key: 'crews',
  countKey: 'people',
  viewers: VIEWERS,
  managers: ['MANAGE_PLANT_SETTINGS'],
  read: () => crewService.list(),
  counts: async () => new Map((await User.aggregate([
    { $match: { crew: { $ne: null }, deletedAt: null } }, { $group: { _id: '$crew', count: { $sum: 1 } } }
  ])).map(row => [String(row._id), row.count])),
  // One shift, or a pattern of days each on a shift or off: refused in words when it names
  // a shift the plant does not have
  rules: [body('name').custom((_, { req }) => { crewService.whenItWorks(req.body); return true; })],
  fields: source => crewService.whenItWorks(source),
  onRemove: async (crew) => {
    const people = await User.countDocuments({ crew: crew._id, deletedAt: null });
    if (people) {
      throw APIError.validation(`${people === 1 ? '1 person is' : `${people} people are`} in ${crew.name}. Move them to another crew before removing it.`);
    }
    return {};
  }
});

module.exports = router;
