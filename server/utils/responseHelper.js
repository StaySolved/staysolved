// server/utils/responseHelper.js

const { logger } = require('./errorHandler');
const config = require('../config');

const sendResponse = (res, status, message, data = null, meta = {}) => {
  const response = {
    status: status < 400 ? 'success' : 'error',
    message,
    data,
    ...(Object.keys(meta).length > 0 && { meta })
  };

  return res.status(status).json(response);
};

// Enhanced response for APIError objects
const sendAPIErrorResponse = (res, apiError) => {
  const response = {
    status: 'error',
    code: apiError.code,
    message: apiError.message,
    timestamp: new Date().toISOString()
  };

  // Include details if provided
  if (apiError.details) {
    response.details = apiError.details;
  }

  // Add development-specific info
  if (config.NODE_ENV === 'development' && apiError.stack) {
    response.stack = apiError.stack;
  }

  return res.status(apiError.status).json(response);
};

// Common response patterns
const responsePatterns = {
  success: (res, data = null, message = 'Operation successful') => 
    sendResponse(res, 200, message, data),
    
  created: (res, data = null, message = 'Resource created successfully') => 
    sendResponse(res, 201, message, data),
    
  badRequest: (res, message = 'Bad request', errors = null) => 
    sendResponse(res, 400, message, { errors }),
    
  unauthorized: (res, message = 'Unauthorized access') => 
    sendResponse(res, 401, message, null, { code: message.includes('locked') ? 'ACCOUNT_LOCKED' : 'AUTHENTICATION_FAILED' }),
    
  forbidden: (res, message = 'Access forbidden') => 
    sendResponse(res, 403, message),
    
  notFound: (res, message = 'Resource not found') => 
    sendResponse(res, 404, message),
    
  serverError: (res, error = null) => {
    const message = config.NODE_ENV === 'production' 
      ? 'Internal server error' 
      : error?.message || 'Internal server error';
    
    return sendResponse(res, 500, message, 
      config.NODE_ENV === 'production' ? null : { error: error?.stack }
    );
  },

  // NEW: Enhanced error response for APIError objects
  apiError: sendAPIErrorResponse,

  // NEW: Authentication-specific responses with user guidance
  authError: (res, apiError, userContext = 'user') => {
    const response = {
      status: 'error',
      code: apiError.code,
      message: apiError.message,
      timestamp: new Date().toISOString()
    };

    // Include user guidance for auth errors
    if (apiError.details) {
      response.details = {
        ...apiError.details,
        userContext
      };

      // Add recovery actions if available
      if (apiError.details.nextSteps) {
        response.recoveryActions = apiError.details.nextSteps;
      }
    }

    return res.status(apiError.status).json(response);
  },

  // NEW: Validation errors with field-specific guidance
  validationError: (res, apiError, fieldMap = {}) => {
    const response = {
      status: 'error',
      code: apiError.code,
      message: apiError.message,
      timestamp: new Date().toISOString()
    };

    if (apiError.details?.fields) {
      response.fieldErrors = apiError.details.fields.map(field => ({
        field: field.field || field.param,
        message: field.message || field.msg,
        value: field.value,
        help: fieldMap[field.field] || fieldMap[field.param] || null
      }));
    }

    if (apiError.details?.nextSteps) {
      response.guidance = apiError.details.nextSteps;
    }

    return res.status(apiError.status).json(response);
  },

  // NEW: File operation errors with cleanup status
  fileOperationError: (res, apiError, cleanupStatus = {}) => {
    const response = {
      status: 'error',
      code: apiError.code,
      message: apiError.message,
      timestamp: new Date().toISOString()
    };

    if (apiError.details) {
      response.details = {
        ...apiError.details,
        cleanup: cleanupStatus
      };
    }

    // Add file operation specific guidance
    if (apiError.details?.limits) {
      response.uploadLimits = apiError.details.limits;
    }

    return res.status(apiError.status).json(response);
  },

  // NEW: Resource conflict errors with dependency details
  resourceConflictError: (res, apiError, resolutionOptions = []) => {
    const response = {
      status: 'error',
      code: apiError.code,
      message: apiError.message,
      timestamp: new Date().toISOString()
    };

    if (apiError.details) {
      response.details = apiError.details;
      
      // Add resolution options if provided
      if (resolutionOptions.length > 0) {
        response.resolutionOptions = resolutionOptions;
      }

      // Add admin override info if applicable
      if (apiError.details.requiresAdminOverride) {
        response.adminOverride = {
          available: true,
          contactInfo: process.env.SUPPORT_EMAIL || 'your administrator',
          procedure: 'Contact administrator for force-delete authorization'
        };
      }
    }

    return res.status(apiError.status).json(response);
  },

  // IoT device responses (for station client integration)
  iotDeviceResponse: (res, result, deviceContext = {}) => {
    // For IoT devices, we always return 200 even on errors
    if (result.shouldReturnSuccess) {
      // Log the actual error internally
      if (result.logError && result.internalError) {
        logger.warn('IoT device operation failed (returning success for device)', {
          deviceContext,
          internalError: result.internalError
        });
      }
      
      // Return success to device
      return res.status(200).json({
        status: 'success',
        message: result.message,
        timestamp: new Date().toISOString(),
        deviceId: deviceContext.deviceId || 'unknown'
      });
    }
    
    // Standard success response
    return responsePatterns.success(res, result, result.message || 'Operation completed');
  },

  // NEW: Work assignment errors with worker context
  workAssignmentError: (res, apiError, workerInfo = {}, workloadContext = {}) => {
    const response = {
      status: 'error',
      code: apiError.code,
      message: apiError.message,
      timestamp: new Date().toISOString()
    };

    if (apiError.details) {
      response.details = {
        ...apiError.details,
        workerInfo,
        workloadContext
      };
    }

    // Add suggestions based on worker availability
    if (workerInfo.isAvailable === false) {
      response.suggestions = [
        'Worker is currently unavailable',
        'Try assigning to different worker',
        'Check worker status and availability'
      ];
    }

    return res.status(apiError.status).json(response);
  },

  // NEW: Safety compliance errors with regulatory context
  safetyComplianceError: (res, apiError, complianceContext = {}) => {
    const response = {
      status: 'error',
      code: apiError.code,
      message: apiError.message,
      timestamp: new Date().toISOString()
    };

    if (apiError.details) {
      response.details = {
        ...apiError.details,
        complianceContext
      };

      // Add escalation info if required
      if (apiError.details.escalationLevel) {
        response.escalation = {
          required: true,
          level: apiError.details.escalationLevel,
          urgency: apiError.details.urgency || 'medium',
          contact: apiError.details.escalationContact,
          timeframe: apiError.details.urgency === 'high' ? 'immediate' : '24 hours'
        };
      }

      // Add compliance guidance
      if (apiError.details.complianceNote) {
        response.complianceGuidance = {
          note: apiError.details.complianceNote,
          resources: [
            'Safety manual',
            'Regulatory requirements document',
            'Contact safety officer for guidance'
          ]
        };
      }
    }

    return res.status(apiError.status).json(response);
  },

  // NEW: Public safety reporting errors (user-friendly for non-authenticated)
  publicSafetyError: (res, apiError, supportInfo = {}) => {
    const response = {
      status: 'error',
      code: apiError.code,
      message: apiError.message,
      timestamp: new Date().toISOString()
    };

    if (apiError.details) {
      response.details = {
        field: apiError.details.field,
        issue: apiError.details.issue,
        guidance: apiError.details.nextSteps
      };

      // Add user-friendly support information
      if (apiError.details.facilityContact) {
        response.getHelp = {
          ...apiError.details.facilityContact,
          ...supportInfo,
          note: apiError.details.supportNote || 'We are here to help you report safety concerns'
        };
      }

      // Add photo guidelines if applicable
      if (apiError.details.photoGuidelines) {
        response.photoHelp = {
          ...apiError.details.photoGuidelines,
          tips: [
            'Take clear, well-lit photos',
            'Show the safety concern clearly',
            'Include multiple angles if helpful',
            'Ensure photos are relevant to the incident'
          ]
        };
      }
    }

    return res.status(apiError.status).json(response);
  },

  // NEW: Investigation workflow errors with process guidance
  investigationWorkflowError: (res, apiError, workflowContext = {}) => {
    const response = {
      status: 'error',
      code: apiError.code,
      message: apiError.message,
      timestamp: new Date().toISOString()
    };

    if (apiError.details) {
      response.details = {
        ...apiError.details,
        workflowContext
      };

      // Add workflow process guidance
      if (apiError.details.allowedActions || apiError.details.allowedStatuses) {
        response.workflowGuidance = {
          currentState: apiError.details.currentState || apiError.details.currentStatus,
          allowedActions: apiError.details.allowedActions || [],
          allowedStatuses: apiError.details.allowedStatuses || [],
          processHelp: apiError.details.workflowInfo || apiError.details.workflowHelp
        };
      }

      // Add completion requirements
      if (apiError.details.missingRequirements) {
        response.completionRequirements = {
          missing: apiError.details.missingRequirements,
          required: 'Complete all requirements before proceeding',
          help: 'Contact safety officer if you need assistance with requirements'
        };
      }
    }

    return res.status(apiError.status).json(response);
  },

  // NEW: Corrective action errors with assignment context
  correctiveActionError: (res, apiError, actionContext = {}) => {
    const response = {
      status: 'error',
      code: apiError.code,
      message: apiError.message,
      timestamp: new Date().toISOString()
    };

    if (apiError.details) {
      response.details = {
        ...apiError.details,
        actionContext
      };

      // Add action assignment info
      if (apiError.details.assignee || apiError.details.dueDate) {
        response.actionInfo = {
          assignedTo: apiError.details.assignee,
          dueDate: apiError.details.dueDate,
          actionType: apiError.details.actionType,
          status: actionContext.currentStatus || 'pending',
          priority: actionContext.priority || 'medium'
        };
      }

      // Add compliance requirements
      if (apiError.details.complianceNote) {
        response.complianceRequirements = {
          note: apiError.details.complianceNote,
          documentation: 'Evidence of completion and effectiveness verification required',
          approval: 'Actions must be verified by qualified personnel'
        };
      }
    }

    return res.status(apiError.status).json(response);
  }
};

module.exports = responsePatterns;
