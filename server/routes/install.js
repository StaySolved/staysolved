// routes/install.js
// "About this install" (services/installService.js): read only, for whoever may see it.
const express = require('express');
const router = express.Router();
const { auth } = require('../middleware/auth');
const { readOperationsLimiter } = require('../utils/rateLimitUtils');
const responsePatterns = require('../utils/responseHelper');
const { catchAsync } = require('../utils/APIError');

router.use(readOperationsLimiter);

router.get('/about', auth(['VIEW_INSTALL']), catchAsync(async (req, res) => {
  responsePatterns.success(res, await require('../services/installService').about(), 'About this install');
}));

module.exports = router;
