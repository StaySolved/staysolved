// utils/errorHandler.js

const winston = require('winston');
const config = require('../config');

// Enhanced error types specific to our application
const ErrorTypes = {
  // Authentication & Authorization
  VALIDATION: {
    status: 400,
    code: 'VALIDATION_ERROR',
    defaultMessage: 'Invalid input data'
  },
  AUTHENTICATION: {
    status: 401,
    code: 'AUTH_ERROR',
    defaultMessage: 'Authentication failed'
  },
  AUTHORIZATION: {
    status: 403,
    code: 'FORBIDDEN',
    defaultMessage: 'Access denied'
  },
  TOKEN_EXPIRED: {
    status: 401,
    code: 'TOKEN_EXPIRED',
    defaultMessage: 'Session expired, please login again'
  },
  INVALID_CREDENTIALS: {
    status: 401,
    code: 'INVALID_CREDENTIALS',
    defaultMessage: 'Invalid email or password'
  },

  // Resource Errors
  NOT_FOUND: {
    status: 404,
    code: 'NOT_FOUND',
    defaultMessage: 'Resource not found'
  },
  CONFLICT: {
    status: 409,
    code: 'CONFLICT',
    defaultMessage: 'Resource conflict'
  },

  // Line Related
  LINE_NOT_FOUND: {
    status: 404,
    code: 'LINE_NOT_FOUND',
    defaultMessage: 'Machine not found'
  },
  LINE_IN_USE: {
    status: 409,
    code: 'LINE_IN_USE',
    defaultMessage: 'Machine is currently in use'
  },
  LINE_MAINTENANCE: {
    status: 403,
    code: 'LINE_MAINTENANCE',
    defaultMessage: 'Machine is under maintenance'
  },

  // Tooling Related
  TOOLING_NOT_FOUND: {
    status: 404,
    code: 'TOOLING_NOT_FOUND',
    defaultMessage: 'Tooling not found'
  },
  TOOLING_IN_USE: {
    status: 409,
    code: 'TOOLING_IN_USE',
    defaultMessage: 'Tooling is currently in use'
  },
  INVALID_TOOLING_CONFIGURATION: {
    status: 400,
    code: 'INVALID_TOOLING_CONFIG',
    defaultMessage: 'Invalid tooling configuration'
  },

  // Product Related
  PRODUCT_NOT_FOUND: {
    status: 404,
    code: 'PRODUCT_NOT_FOUND',
    defaultMessage: 'Product not found'
  },
  INVALID_PRODUCT_SPECIFICATION: {
    status: 400,
    code: 'INVALID_PRODUCT_SPEC',
    defaultMessage: 'Invalid product specifications'
  },

  // User Related
  USER_NOT_FOUND: {
    status: 404,
    code: 'USER_NOT_FOUND',
    defaultMessage: 'User not found'
  },
  USER_EXISTS: {
    status: 409,
    code: 'USER_EXISTS',
    defaultMessage: 'User already exists'
  },
  INVALID_ROLE: {
    status: 400,
    code: 'INVALID_ROLE',
    defaultMessage: 'Invalid user role'
  },

  // Issue Related
  ISSUE_NOT_FOUND: {
    status: 404,
    code: 'ISSUE_NOT_FOUND',
    defaultMessage: 'Issue not found'
  },

  // Operation Related
  OPERATION_FAILED: {
    status: 500,
    code: 'OPERATION_FAILED',
    defaultMessage: 'Operation failed'
  },
  INVALID_OPERATION: {
    status: 400,
    code: 'INVALID_OPERATION',
    defaultMessage: 'Invalid operation'
  },
  
  // System Errors
  SERVER_ERROR: {
    status: 500,
    code: 'SERVER_ERROR',
    defaultMessage: 'Internal server error'
  },
  DATABASE_ERROR: {
    status: 500,
    code: 'DATABASE_ERROR',
    defaultMessage: 'Database operation failed'
  },
  RATE_LIMIT_EXCEEDED: {
    status: 429,
    code: 'RATE_LIMIT_EXCEEDED',
    defaultMessage: 'Too many requests'
  },

  // Safety Related
  SAFETY_AREA_NOT_FOUND: {
    status: 404,
    code: 'SAFETY_AREA_NOT_FOUND',
    defaultMessage: 'Safety area not found'
  },
  
  SAFETY_INCIDENT_NOT_FOUND: {
    status: 404,
    code: 'SAFETY_INCIDENT_NOT_FOUND',
    defaultMessage: 'Safety incident not found'
  },
  
  SAFETY_INSPECTION_NOT_FOUND: {
    status: 404,
    code: 'SAFETY_INSPECTION_NOT_FOUND',
    defaultMessage: 'Safety inspection not found'
  },

  SAFETY_AUDIT_NOT_FOUND: {
    status: 404,
    code: 'SAFETY_AUDIT_NOT_FOUND',
    defaultMessage: 'Safety audit not found'
  },

  INVALID_SAFETY_STATUS: {
    status: 400,
    code: 'INVALID_SAFETY_STATUS',
    defaultMessage: 'Invalid safety status update'
  },

  INCIDENT_ALREADY_CLOSED: {
    status: 409,
    code: 'INCIDENT_ALREADY_CLOSED',
    defaultMessage: 'Cannot modify a closed incident'
  },

  INSPECTION_ALREADY_VERIFIED: {
    status: 409,
    code: 'INSPECTION_ALREADY_VERIFIED',
    defaultMessage: 'Cannot modify a verified inspection'
  },

  AUDIT_ALREADY_APPROVED: {
    status: 409,
    code: 'AUDIT_ALREADY_APPROVED',
    defaultMessage: 'Cannot modify an approved audit'
  },

  CRITICAL_FINDINGS_PENDING: {
    status: 400,
    code: 'CRITICAL_FINDINGS_PENDING',
    defaultMessage: 'Cannot close with unresolved critical findings'
  },

  SAFETY_VALIDATION_ERROR: {
    status: 400,
    code: 'SAFETY_VALIDATION_ERROR',
    defaultMessage: 'Safety validation requirements not met'
  },

  REQUIRED_ACTIONS_INCOMPLETE: {
    status: 400,
    code: 'REQUIRED_ACTIONS_INCOMPLETE',
    defaultMessage: 'Required corrective actions are incomplete'
  },

  PM_AREA_NOT_FOUND: {
    status: 404,
    code: 'PM_AREA_NOT_FOUND',
    defaultMessage: 'PM area not found'
  },
  
  PM_TASK_NOT_FOUND: {
    status: 404,
    code: 'PM_TASK_NOT_FOUND',
    defaultMessage: 'PM task not found'
  },
  
  PM_INVALID_FREQUENCY: {
    status: 400,
    code: 'PM_INVALID_FREQUENCY',
    defaultMessage: 'Invalid PM frequency'
  },
  
  PM_COMPLETION_ERROR: {
    status: 400,
    code: 'PM_COMPLETION_ERROR',
    defaultMessage: 'Error completing PM tasks'
  },
  
  PM_IMAGE_REQUIRED: {
    status: 400,
    code: 'PM_IMAGE_REQUIRED',
    defaultMessage: 'Image upload required for this task'
  },
  
  PM_OVERDUE: {
    status: 409,
    code: 'PM_OVERDUE',
    defaultMessage: 'PM task is overdue'
  },
};

// Enhanced logging format
const logFormat = winston.format.printf(({ timestamp, level, message, metadata = {} }) => {
  const metadataStr = Object.keys(metadata).length ? 
    `\nMetadata: ${JSON.stringify(metadata, null, 2)}` : '';
  return `${timestamp} [${level.toUpperCase()}]: ${message}${metadataStr}`;
});

// Configure Winston logger
// Log levels: error, warn, info, http, verbose, debug, silly
// Use LOG_LEVEL env var to control verbosity (defaults to 'warn' in dev, 'error' in prod)
const logger = winston.createLogger({
  level: process.env.LOG_LEVEL || (config.NODE_ENV === 'production' ? 'error' : 'warn'),
  format: winston.format.combine(
    winston.format.timestamp(),
    winston.format.metadata({ fillExcept: ['timestamp', 'level', 'message'] }),
    logFormat
  ),
  transports: [
    new winston.transports.File({ 
      filename: 'logs/error.log',
      level: 'error',
      maxsize: 5242880, // 5MB
      maxFiles: 5
    }),
    new winston.transports.File({ 
      filename: 'logs/combined.log',
      maxsize: 5242880,
      maxFiles: 5
    })
  ]
});

if (config.NODE_ENV !== 'production') {
  logger.add(new winston.transports.Console({
    format: winston.format.combine(
      winston.format.colorize(),
      winston.format.simple()
    )
  }));
} else if (process.env.LOG_TO_CONSOLE === 'true') {
  // In a container the console is the log (docker compose logs); set in docker-compose.yml
  logger.add(new winston.transports.Console({ format: winston.format.json() }));
}

// Helper function to get error context based on error code
const getErrorContext = (err, req) => {
  const context = {};
  
  if (err.code && typeof err.code === 'string') {
    if (err.code.includes('SCHEDULE') || err.code.includes('TOOLING')) {
      context.scheduleContext = {
        lineId: req.body?.lineId || req.params?.lineId,
        toolingId: req.body?.toolingId || req.params?.toolingId,
        scheduledTime: req.body?.scheduledTime,
        currentTime: new Date().toISOString()
      };
    }
    
    if (err.code.includes('SAFETY')) {
      context.safetyContext = {
        areaId: req.body?.area || req.params?.areaId,
        incidentId: req.params?.incidentId,
        inspectionId: req.params?.inspectionId,
        auditId: req.params?.auditId,
        severity: req.body?.severity,
        type: req.body?.type,
        status: req.body?.status,
        currentTime: new Date().toISOString()
      };
    }
    
    if (err.code.includes('PM_')) {
      context.pmContext = {
        areaId: req.body?.areaId || req.params?.areaId,
        taskId: req.body?.taskId || req.params?.taskId,
        frequency: req.body?.frequency,
        requiresImage: req.body?.requiresImage,
        currentTime: new Date().toISOString()
      };
    }
  }
  
  return context;
};

// Helper function to handle API errors
const handleApiError = (err, req, res, errorDetails) => {
  // Find the error type by matching the code value. Codes that ErrorTypes doesn't list
  // (BAD_REQUEST, ACCOUNT_LOCKED, RESOURCE_IN_USE...) keep the status and code the
  // APIError was built with instead of turning into a 500.
  let errorType = Object.values(ErrorTypes).find(value => value.code === err.code);
  if (!errorType) {
    errorType = err.status && err.code
      ? { status: err.status, code: err.code, defaultMessage: ErrorTypes.SERVER_ERROR.defaultMessage }
      : ErrorTypes.SERVER_ERROR;
  }
  
  const context = getErrorContext(err, req);
  
  logger.error(err.message, {
    ...errorDetails,
    ...context,
    code: err.code,
    details: err.details,
    errorType: errorType.code
  });

  return res.status(errorType.status).json({
    status: 'error',
    code: errorType.code,
    message: err.message || errorType.defaultMessage,
    ...(err.details && { details: err.details }),
    ...(config.NODE_ENV === 'development' && { stack: err.stack })
  });
};

// Helper function to handle specific error types
const handleSpecificErrors = (err, req, res, errorDetails) => {
  // Handle Mongoose validation errors
  if (err.name === 'ValidationError') {
    const validationErrors = Object.values(err.errors).map(error => ({
      field: error.path,
      message: error.message
    }));

    logger.error('Validation Error', {
      ...errorDetails,
      validationErrors
    });

    return res.status(400).json({
      status: 'error',
      code: ErrorTypes.VALIDATION.code,
      message: ErrorTypes.VALIDATION.defaultMessage,
      details: validationErrors
    });
  }

  // An address that can't be decoded (/api/lines/%/issues)
  if (err instanceof URIError) {
    logger.warn('Malformed address', errorDetails);
    return res.status(400).json({ status: 'error', code: ErrorTypes.VALIDATION.code, message: 'That address is not valid' });
  }

  // An id (or a date, a number) in the address or the body that isn't one: the caller's
  // mistake, not the server's. Routes without their own id check used to answer 500.
  if (err.name === 'CastError') {
    logger.warn('Malformed value', { ...errorDetails, path: err.path, kind: err.kind });
    return res.status(400).json({
      status: 'error',
      code: ErrorTypes.VALIDATION.code,
      message: err.kind === 'ObjectId' ? 'That id isn\'t valid' : `Invalid value for ${err.path}`
    });
  }

  // Someone saved the same record a moment earlier (optimisticConcurrency)
  if (err.name === 'VersionError') {
    logger.warn('Version conflict', { ...errorDetails, model: err.modelName || err.message });
    return res.status(409).json({
      status: 'error',
      code: ErrorTypes.CONFLICT.code,
      message: 'Someone else just changed this. Close it and open it again to see their change, then try again.',
      details: { reason: 'STALE_VERSION' }
    });
  }

  // Handle Mongoose duplicate key errors
  if (err.code === 11000) {
    const field = Object.keys(err.keyValue)[0];
    const value = err.keyValue[field];
    logger.error('Duplicate Key Error', {
      ...errorDetails,
      field,
      value
    });

    // Provide a user-friendly message
    const friendlyField = field === 'key' ? 'key' : field;
    const message = `A record with ${friendlyField} "${value}" already exists`;

    return res.status(409).json({
      status: 'error',
      code: ErrorTypes.CONFLICT.code,
      message,
      details: { field, value }
    });
  }

  // Handle JWT errors
  if (err.name === 'JsonWebTokenError' || err.name === 'TokenExpiredError') {
    logger.error('JWT Error', {
      ...errorDetails,
      tokenError: err.message
    });

    return res.status(401).json({
      status: 'error',
      code: err.name === 'TokenExpiredError' ? 
        ErrorTypes.TOKEN_EXPIRED.code : 
        ErrorTypes.AUTHENTICATION.code,
      message: err.name === 'TokenExpiredError' ?
        ErrorTypes.TOKEN_EXPIRED.defaultMessage :
        'Invalid token'
    });
  }

  return null;
};

// Never written to a log, even in development: a failed sign-in's body holds the password
//
const SECRET_FIELDS = /^(password|currentPassword|newPassword|confirmPassword|token|refreshToken|code|backupCode|secret|cookie|authorization|x-api-key|apiKey)$/i;
const redact = (value) => {
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.entries(value).map(([key, v]) => [key, SECRET_FIELDS.test(key) ? '[hidden]' : v]));
};

// Error handler middleware
const errorHandler = (err, req, res, _next) => {
  const errorDetails = {
    url: req.originalUrl,
    method: req.method,
    userId: req.user?.id,
    timestamp: new Date().toISOString(),
    ...(config.NODE_ENV === 'development' && {
      body: redact(req.body),
      query: req.query,
      headers: redact(req.headers)
    })
  };

  // Handle APIError instances with consistent error types
  if (err.isApiError) {
    return handleApiError(err, req, res, errorDetails);
  }

  // Handle specific error types
  const specificErrorResponse = handleSpecificErrors(err, req, res, errorDetails);
  if (specificErrorResponse) {
    return specificErrorResponse;
  }

  // Handle unknown errors
  const context = getErrorContext(err, req);
  logger.error('Unhandled Error', {
    ...errorDetails,
    ...context,
    error: err.message,
    stack: err.stack
  });

  return res.status(500).json({
    status: 'error',
    code: ErrorTypes.SERVER_ERROR.code,
    message: config.NODE_ENV === 'production' 
      ? ErrorTypes.SERVER_ERROR.defaultMessage 
      : err.message,
    ...(config.NODE_ENV === 'development' && { stack: err.stack })
  });
};

module.exports = {
  errorHandler,
  logger,
  ErrorTypes
};