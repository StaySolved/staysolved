// routes/setup.js
// First run on a brand-new install (services/setupService.js).
//
// GET  /api/setup/status       public: { needsFirstAdmin }
// POST /api/setup/first-admin  public, only while the install has no users

const express = require('express');
const router = express.Router();
const { validationResult } = require('express-validator');
const { loginLimiter } = require('../utils/rateLimitUtils');
const responsePatterns = require('../utils/responseHelper');
const { APIError, catchAsync } = require('../utils/APIError');
const { logger } = require('../utils/errorHandler');
const { validationRules } = require('../utils/validationRules');
const setupService = require('../services/setupService');

router.get('/status', catchAsync(async (req, res) => {
  const needsFirstAdmin = await setupService.needsFirstAdmin();
  // Whether the form must ask for the setup code from the server's log (never the code itself)
  responsePatterns.success(res, { needsFirstAdmin, setupCodeRequired: needsFirstAdmin && Boolean(setupService.setupCode()) }, 'Setup status');
}));

router.post('/first-admin', [
  loginLimiter,
  validationRules.user.name,
  validationRules.user.email,
  validationRules.user.strongPassword
], catchAsync(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw APIError.validation('Please fix the highlighted fields', errors.array());
  }
  if (!setupService.setupCodeMatches(req.body.setupCode)) {
    throw APIError.forbidden('That setup code isn\'t right. It is printed in the server\'s log when it starts (docker compose logs app).');
  }

  const user = await setupService.createFirstAdmin({
    name: req.body.name.trim(),
    email: req.body.email.toLowerCase().trim(),
    password: req.body.password
  });

  logger.info('First administrator created', { userId: user._id, ip: req.ip });
  responsePatterns.created(res, { user: { id: user._id, name: user.name, email: user.email } }, 'Administrator created. You can sign in now.');
}));

module.exports = router;
