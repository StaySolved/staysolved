// routes/trades.js
// The plant's trades (models/Trade.js): the list the people who add people keep.
const express = require('express');
const router = express.Router();
const { readOperationsLimiter } = require('../utils/rateLimitUtils');
const { namedListRoutes } = require('../utils/namedListRoutes');
const Trade = require('../models/Trade');
const User = require('../models/User');
const peopleService = require('../services/peopleService');

router.use(readOperationsLimiter);

// Removing a trade takes it off the people who had it; nothing else is theirs to lose
namedListRoutes(router, {
  path: '',
  Model: Trade,
  what: 'trade',
  key: 'trades',
  countKey: 'people',
  viewers: ['VIEW_LINES', 'MANAGE_USERS'],
  managers: ['MANAGE_USERS'],
  read: () => peopleService.trades(),
  counts: async () => new Map((await User.aggregate([
    { $match: { deletedAt: null } }, { $unwind: '$trades' }, { $group: { _id: '$trades', count: { $sum: 1 } } }
  ])).map(row => [String(row._id), row.count])),
  onRemove: async (trade) => {
    const left = await User.updateMany({ trades: trade._id }, { $pull: { trades: trade._id } });
    return { peopleLeftWithoutIt: left.modifiedCount };
  }
});

module.exports = router;
