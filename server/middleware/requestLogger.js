//server/middleware/requestLogger.js

const morgan = require('morgan');
const { isDemoMode } = require('../config/demoMode');

// Disable request logging by setting DISABLE_REQUEST_LOGS=true in .env
// Or set REQUEST_LOG_FORMAT to 'dev', 'combined', 'common', 'short', 'tiny'
const isDisabled = process.env.DISABLE_REQUEST_LOGS === 'true';
const logFormat = process.env.REQUEST_LOG_FORMAT || 'combined';

// One visit to the demo site asks for about 40 scripts, fonts and pictures. Logged, they
// push the day's earlier visits out of the capped log that is counted at night
// (deploy/count-visits.py). One that fails is still logged.
const isSiteFile = (req, res) => isDemoMode() && res.statusCode < 400 && /^\/(static|demo)\//.test(req.originalUrl);

const skipLogging = (req, res) => isDisabled || isSiteFile(req, res);

const requestLogger = morgan(logFormat, { skip: skipLogging });

module.exports = requestLogger;