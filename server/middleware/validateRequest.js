// server/middleware/validateRequest.js
// Shared express-validator result check middleware.
// Eliminates duplication across route files.

const { validationResult } = require('express-validator');
const { APIError } = require('../utils/APIError');

const validateRequest = (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw APIError.validation('Invalid parameters', errors.array());
  }
  next();
};

module.exports = { validateRequest };
