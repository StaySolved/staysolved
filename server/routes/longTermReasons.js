// routes/longTermReasons.js
// Why an issue is set aside for a long-term action (waiting for parts, a planned shutdown):
// a list of the plant's (config/lists.js: long_term_reasons), with the shared routes of an
// option list (utils/optionListRoutes.js). An issue stores the entry's id and its label as
// it read that day.
const express = require('express');
const router = express.Router();
const { optionListRoutes } = require('../utils/optionListRoutes');
const { usedBy } = require('../services/optionLists');

optionListRoutes(router, { path: '', list: 'long_term_reasons', field: 'reasons', what: 'long-term reason', Word: 'Long-term reason', entity: 'LongTermReason', used: usedBy.longTermReason, permission: 'MANAGE_LINES' });

module.exports = router;
