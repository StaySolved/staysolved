//server/middleware/requestLogger.js

const morgan = require('morgan');

// Disable request logging by setting DISABLE_REQUEST_LOGS=true in .env
// Or set REQUEST_LOG_FORMAT to 'dev', 'combined', 'common', 'short', 'tiny'
const isDisabled = process.env.DISABLE_REQUEST_LOGS === 'true';
const logFormat = process.env.REQUEST_LOG_FORMAT || 'combined';

// Skip logging if disabled
const skipLogging = () => isDisabled;

const requestLogger = morgan(logFormat, { skip: skipLogging });

module.exports = requestLogger;