// routes/waiting.js
// "Waiting for me" (services/waitingService.js): what is the signed-in person's to do.
const express = require('express');
const router = express.Router();
const { auth } = require('../middleware/auth');
const { readOperationsLimiter } = require('../utils/rateLimitUtils');
const responsePatterns = require('../utils/responseHelper');
const { catchAsync } = require('../utils/APIError');
const { waitingFor } = require('../services/waitingService');

router.use(readOperationsLimiter);

router.get('/', auth(), catchAsync(async (req, res) => {
  responsePatterns.success(res, await waitingFor(req.user), 'Waiting for you');
}));

module.exports = router;
