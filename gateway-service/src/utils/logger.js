// gateway-service/src/utils/logger.js
// Winston logger with file rotation

const winston = require('winston');
const DailyRotateFile = require('winston-daily-rotate-file');
const path = require('path');
const fs = require('fs');
const { config } = require('../config');

// Ensure log directory exists
if (config.logging.path) {
  const logDir = path.resolve(config.logging.path);
  if (!fs.existsSync(logDir)) {
    fs.mkdirSync(logDir, { recursive: true });
  }
}

// Custom format for console
const consoleFormat = winston.format.combine(
  winston.format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss.SSS' }),
  winston.format.colorize(),
  winston.format.printf(({ timestamp, level, message, ...meta }) => {
    const metaStr = Object.keys(meta).length ? ` ${JSON.stringify(meta)}` : '';
    return `[${timestamp}] ${level}: ${message}${metaStr}`;
  })
);

// Custom format for files (JSON)
const fileFormat = winston.format.combine(
  winston.format.timestamp(),
  winston.format.json()
);

// Build transports array
const transports = [
  // Console transport (always enabled)
  new winston.transports.Console({
    format: consoleFormat
  })
];

// Add file transport if path is configured
if (config.logging.path) {
  transports.push(
    new DailyRotateFile({
      dirname: config.logging.path,
      filename: 'gateway-%DATE%.log',
      datePattern: 'YYYY-MM-DD',
      maxSize: config.logging.maxSize,
      maxFiles: config.logging.maxFiles,
      format: fileFormat
    })
  );

  // Separate error log
  transports.push(
    new DailyRotateFile({
      dirname: config.logging.path,
      filename: 'gateway-error-%DATE%.log',
      datePattern: 'YYYY-MM-DD',
      maxSize: config.logging.maxSize,
      maxFiles: config.logging.maxFiles,
      level: 'error',
      format: fileFormat
    })
  );
}

// Create logger
const logger = winston.createLogger({
  level: config.logging.level,
  transports,
  // Don't exit on handled exceptions
  exitOnError: false
});

// Add convenience methods for structured logging
logger.opcua = (message, meta = {}) => {
  logger.info(message, { component: 'opcua', ...meta });
};

logger.server = (message, meta = {}) => {
  logger.info(message, { component: 'server', ...meta });
};

logger.buffer = (message, meta = {}) => {
  logger.info(message, { component: 'buffer', ...meta });
};

logger.signal = (message, meta = {}) => {
  logger.debug(message, { component: 'signal', ...meta });
};

module.exports = logger;
