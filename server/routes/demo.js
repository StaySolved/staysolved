// routes/demo.js
// The public demo site (services/demoService.js).
//
// GET /api/demo         public: { enabled } and, on the demo site, the plant and its sign-ins
// GET /api/demo/merlin  the demo's Merlin questions and their recorded answers ([] off the demo site)

const express = require('express');
const router = express.Router();
const responsePatterns = require('../utils/responseHelper');
const { catchAsync } = require('../utils/APIError');
const demoService = require('../services/demoService');

router.get('/', catchAsync(async (req, res) => {
  responsePatterns.success(res, await demoService.getDemo(), 'Demo site');
}));

router.get('/merlin', catchAsync(async (req, res) => {
  responsePatterns.success(res, { answers: await demoService.getRecordedMerlin() }, 'Recorded Merlin answers');
}));

module.exports = router;
