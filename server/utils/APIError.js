// utils/APIError.js

const { ErrorTypes } = require('./errorHandler');

// The code an error gets when only its HTTP status was given
const CODE_FOR_STATUS = {
  400: 'BAD_REQUEST',
  401: ErrorTypes.AUTHENTICATION.code,
  403: ErrorTypes.AUTHORIZATION.code,
  404: ErrorTypes.NOT_FOUND.code,
  409: ErrorTypes.CONFLICT.code,
  429: ErrorTypes.RATE_LIMIT_EXCEEDED.code,
  503: 'SERVICE_UNAVAILABLE'
};

// express-validator's errors carry the value that was sent. An answer that repeats it sends a
// 2 MB note straight back (and into the log), so the fields go out without it.
const withoutValues = fields => (Array.isArray(fields)
  ? fields.map((field) => {
    if (!field || typeof field !== 'object' || !('value' in field)) return field;
    const { value, ...rest } = field;
    return rest;
  })
  : fields);

class APIError extends Error {
  /**
   * APIError constructor - supports two calling conventions:
   * 1. Object: new APIError({ message, status, code, details })
   * 2. Positional: new APIError(message, status, code, details)
   */
  constructor(messageOrOptions, status, code, details) {
    // Support both calling conventions
    let message, statusCode, errorCode, errorDetails;
    
    if (typeof messageOrOptions === 'object' && messageOrOptions !== null && !Array.isArray(messageOrOptions)) {
      // Object format: new APIError({ message, status, code, details })
      message = messageOrOptions.message;
      statusCode = messageOrOptions.status || ErrorTypes.SERVER_ERROR.status;
      errorCode = messageOrOptions.code || ErrorTypes.SERVER_ERROR.code;
      errorDetails = messageOrOptions.details || null;
    } else {
      // Positional format: new APIError(message, status, code, details)
      message = messageOrOptions;
      statusCode = status || ErrorTypes.SERVER_ERROR.status;
      errorCode = code || ErrorTypes.SERVER_ERROR.code;
      errorDetails = details || null;
    }
    
    // A status given without a code (new APIError('Training not found', 404)) takes the code
    // for that status. It used to keep SERVER_ERROR, which the error handler answers as a 500.
    if (errorCode === ErrorTypes.SERVER_ERROR.code && statusCode !== ErrorTypes.SERVER_ERROR.status) {
      errorCode = CODE_FOR_STATUS[statusCode] || `HTTP_${statusCode}`;
    }

    super(message);
    this.isApiError = true;
    this.status = statusCode;
    this.code = errorCode;
    this.details = errorDetails;
    Error.captureStackTrace(this, this.constructor);
  }

  // Authentication & Authorization Errors
  static validation(message = ErrorTypes.VALIDATION.defaultMessage, details = null) {
    return new APIError({
      message,
      status: ErrorTypes.VALIDATION.status,
      code: ErrorTypes.VALIDATION.code,
      details: withoutValues(details)
    });
  }

  static unauthorized(message = ErrorTypes.AUTHENTICATION.defaultMessage) {
    return new APIError({
      message,
      status: ErrorTypes.AUTHENTICATION.status,
      code: ErrorTypes.AUTHENTICATION.code
    });
  }

  static forbidden(message = ErrorTypes.AUTHORIZATION.defaultMessage) {
    return new APIError({
      message,
      status: ErrorTypes.AUTHORIZATION.status,
      code: ErrorTypes.AUTHORIZATION.code
    });
  }

  static conflict(message = 'Resource conflict detected', details = null) {
    return new APIError({
      message,
      status: 409,
      code: 'CONFLICT',
      details
    });
  }

  // Used by many routes (asset tree, purchase requests, setup sheets...)
  static badRequest(message = 'Bad request', details = null) {
    return new APIError({
      message,
      status: 400,
      code: 'BAD_REQUEST',
      details
    });
  }

  static notFound(message = 'Resource not found', details = null) {
    return new APIError({
      message,
      status: 404,
      code: 'NOT_FOUND',
      details
    });
  }

  static invalidCredentials(message = ErrorTypes.INVALID_CREDENTIALS.defaultMessage) {
    return new APIError({
      message,
      status: ErrorTypes.INVALID_CREDENTIALS.status,
      code: ErrorTypes.INVALID_CREDENTIALS.code
    });
  }

  // Line Related Errors
  static lineNotFound(message = ErrorTypes.LINE_NOT_FOUND.defaultMessage, details = null) {
    return new APIError({
      message,
      status: ErrorTypes.LINE_NOT_FOUND.status,
      code: ErrorTypes.LINE_NOT_FOUND.code,
      details
    });
  }

  static lineInUse(message = ErrorTypes.LINE_IN_USE.defaultMessage, details = null) {
    return new APIError({
      message,
      status: ErrorTypes.LINE_IN_USE.status,
      code: ErrorTypes.LINE_IN_USE.code,
      details
    });
  }

  static lineMaintenance(message = ErrorTypes.LINE_MAINTENANCE.defaultMessage, details = null) {
    return new APIError({
      message,
      status: ErrorTypes.LINE_MAINTENANCE.status,
      code: ErrorTypes.LINE_MAINTENANCE.code,
      details
    });
  }

  // Tooling Related Errors
  static toolingNotFound(message = ErrorTypes.TOOLING_NOT_FOUND.defaultMessage, details = null) {
    return new APIError({
      message,
      status: ErrorTypes.TOOLING_NOT_FOUND.status,
      code: ErrorTypes.TOOLING_NOT_FOUND.code,
      details
    });
  }

  static toolingInUse(message = ErrorTypes.TOOLING_IN_USE.defaultMessage, details = null) {
    return new APIError({
      message,
      status: ErrorTypes.TOOLING_IN_USE.status,
      code: ErrorTypes.TOOLING_IN_USE.code,
      details
    });
  }

  static invalidToolingConfig(message = ErrorTypes.INVALID_TOOLING_CONFIGURATION.defaultMessage, details = null) {
    return new APIError({
      message,
      status: ErrorTypes.INVALID_TOOLING_CONFIGURATION.status,
      code: ErrorTypes.INVALID_TOOLING_CONFIGURATION.code,
      details
    });
  }

  // Product Related Errors
  static productNotFound(message = ErrorTypes.PRODUCT_NOT_FOUND.defaultMessage, details = null) {
    return new APIError({
      message,
      status: ErrorTypes.PRODUCT_NOT_FOUND.status,
      code: ErrorTypes.PRODUCT_NOT_FOUND.code,
      details
    });
  }

  static invalidProductSpec(message = ErrorTypes.INVALID_PRODUCT_SPECIFICATION.defaultMessage, details = null) {
    return new APIError({
      message,
      status: ErrorTypes.INVALID_PRODUCT_SPECIFICATION.status,
      code: ErrorTypes.INVALID_PRODUCT_SPECIFICATION.code,
      details
    });
  }

  // User Related Errors
  static userNotFound(message = ErrorTypes.USER_NOT_FOUND.defaultMessage, details = null) {
    return new APIError({
      message,
      status: ErrorTypes.USER_NOT_FOUND.status,
      code: ErrorTypes.USER_NOT_FOUND.code,
      details
    });
  }

  static userExists(message = ErrorTypes.USER_EXISTS.defaultMessage, details = null) {
    return new APIError({
      message,
      status: ErrorTypes.USER_EXISTS.status,
      code: ErrorTypes.USER_EXISTS.code,
      details
    });
  }

  static invalidRole(message = ErrorTypes.INVALID_ROLE.defaultMessage, details = null) {
    return new APIError({
      message,
      status: ErrorTypes.INVALID_ROLE.status,
      code: ErrorTypes.INVALID_ROLE.code,
      details
    });
  }

  // Issue Related Errors
  static issueNotFound(message = ErrorTypes.ISSUE_NOT_FOUND.defaultMessage, details = null) {
    return new APIError({
      message,
      status: ErrorTypes.ISSUE_NOT_FOUND.status,
      code: ErrorTypes.ISSUE_NOT_FOUND.code,
      details
    });
  }

  // Operation Related Errors
  static operationFailed(message = ErrorTypes.OPERATION_FAILED.defaultMessage, details = null) {
    return new APIError({
      message,
      status: ErrorTypes.OPERATION_FAILED.status,
      code: ErrorTypes.OPERATION_FAILED.code,
      details
    });
  }

  static invalidOperation(message = ErrorTypes.INVALID_OPERATION.defaultMessage, details = null) {
    return new APIError({
      message,
      status: ErrorTypes.INVALID_OPERATION.status,
      code: ErrorTypes.INVALID_OPERATION.code,
      details
    });
  }

  // System Errors
  static databaseError(message = ErrorTypes.DATABASE_ERROR.defaultMessage, details = null) {
    return new APIError({
      message,
      status: ErrorTypes.DATABASE_ERROR.status,
      code: ErrorTypes.DATABASE_ERROR.code,
      details
    });
  }

  static rateLimitExceeded(message = ErrorTypes.RATE_LIMIT_EXCEEDED.defaultMessage) {
    return new APIError({
      message,
      status: ErrorTypes.RATE_LIMIT_EXCEEDED.status,
      code: ErrorTypes.RATE_LIMIT_EXCEEDED.code
    });
  }

  static tokenExpired(message = ErrorTypes.TOKEN_EXPIRED.defaultMessage) {
    return new APIError({
      message,
      status: ErrorTypes.TOKEN_EXPIRED.status,
      code: ErrorTypes.TOKEN_EXPIRED.code
    });
  }

  // Enhanced Authentication & Account State Errors
  static accountLocked(timeRemaining, canReset = true, supportContact = null) {
    const friendlyTime = typeof timeRemaining === 'string' ? timeRemaining :
      timeRemaining > 30 ? 'more than 30 minutes' :
      timeRemaining > 5 ? 'several minutes' : 'a few minutes';
    
    return new APIError({
      message: `Account is temporarily locked. Please try again in ${friendlyTime} or contact support.`,
      status: 401,
      code: 'ACCOUNT_LOCKED',
      details: {
        timeRemaining: friendlyTime,
        canReset,
        supportContact: supportContact || process.env.SUPPORT_EMAIL || 'your administrator',
        canAppeal: false
      }
    });
  }

  // (lockMinutes: the plant's rule for how long, given by the caller)
  static accountLockedFromAttempts(attemptsRemaining = 0, canReset = true, supportContact = null, lockMinutes = 15) {
    return new APIError({
      message: `Account locked due to too many failed attempts. Please try again in ${lockMinutes} minutes or reset your password.`,
      status: 401,
      code: 'ACCOUNT_LOCKED_ATTEMPTS',
      details: {
        attemptsRemaining,
        timeRemaining: `approximately ${lockMinutes} minutes`,
        canReset,
        supportContact: supportContact || process.env.SUPPORT_EMAIL || 'your administrator'
      }
    });
  }

  static accountNotVerified(canResendVerification = true, supportContact = null) {
    return new APIError({
      message: 'Account not verified. Please check your email or contact support for assistance.',
      status: 401,
      code: 'ACCOUNT_NOT_VERIFIED',
      details: {
        canResendVerification,
        supportContact: supportContact || process.env.SUPPORT_EMAIL || 'your administrator',
        nextSteps: ['Check email inbox and spam folder', 'Request new verification email', 'Contact support']
      }
    });
  }

  static accountDeactivated(canAppeal = true, supportContact = null) {
    return new APIError({
      message: 'Account is deactivated. Please contact support to reactivate your account.',
      status: 401,
      code: 'ACCOUNT_DEACTIVATED',
      details: {
        canAppeal,
        supportContact: supportContact || process.env.SUPPORT_EMAIL || 'your administrator',
        nextSteps: ['Contact support for reactivation', 'Provide account details for verification']
      }
    });
  }

  static noRoleAssigned(userEmail, requiresAdmin = true, supportContact = null) {
    return new APIError({
      message: 'No role assigned to your account. Please contact your administrator.',
      status: 401,
      code: 'NO_ROLE_ASSIGNED',
      details: {
        userEmail,
        requiresAdmin,
        supportContact: supportContact || process.env.SUPPORT_EMAIL || 'your administrator',
        nextSteps: ['Contact system administrator', 'Request role assignment']
      }
    });
  }

  static invalidCredentialsWithAttempts(attemptsRemaining, showForgotPassword = false, willLockAfter = null) {
    return new APIError({
      message: 'Invalid email or password',
      status: 401,
      code: 'INVALID_CREDENTIALS',
      details: {
        attemptsRemaining,
        showForgotPassword,
        willLockAfter,
        nextSteps: showForgotPassword ? 
          ['Check email and password', 'Try password reset'] : 
          ['Check email and password', 'Ensure caps lock is off']
      }
    });
  }

  // Enhanced Token Errors
  static refreshTokenExpired() {
    return new APIError({
      message: 'Your session has expired. Please log in again.',
      status: 401,
      code: 'REFRESH_TOKEN_EXPIRED',
      details: {
        requiresLogin: true,
        nextSteps: ['Log in again', 'Check if session timeout settings need adjustment']
      }
    });
  }

  static invalidRefreshToken(reason = 'Invalid token format') {
    return new APIError({
      message: 'Session invalid. Please log in again.',
      status: 401,
      code: 'INVALID_REFRESH_TOKEN',
      details: {
        reason,
        requiresLogin: true,
        securityNote: 'This may indicate a security issue - please log in again'
      }
    });
  }

  static tokenUserMismatch() {
    return new APIError({
      message: 'Session security error. Please log in again.',
      status: 401,
      code: 'TOKEN_USER_MISMATCH',
      details: {
        requiresLogin: true,
        securityIssue: true,
        nextSteps: ['Log in again', 'Contact support if this persists']
      }
    });
  }

  // Enhanced Validation with User Guidance
  static validationWithGuidance(message, details = null, nextSteps = []) {
    const userMessage = details?.length > 0 ? 
      `Please fix the following issues: ${details.map(d => d.message || d.msg).join(', ')}` : 
      message || 'Please check your input and try again';
    
    return new APIError({
      message: userMessage,
      status: ErrorTypes.VALIDATION.status,
      code: ErrorTypes.VALIDATION.code,
      details: {
        fields: withoutValues(details),
        nextSteps: nextSteps.length > 0 ? nextSteps : ['Review highlighted fields', 'Ensure all required fields are completed']
      }
    });
  }

  static pmAreaNotFound(message = ErrorTypes.PM_AREA_NOT_FOUND.defaultMessage) {
    return new APIError({
      message,
      status: ErrorTypes.PM_AREA_NOT_FOUND.status,
      code: ErrorTypes.PM_AREA_NOT_FOUND.code
    });
  }
  
  static pmTaskNotFound(message = ErrorTypes.PM_TASK_NOT_FOUND.defaultMessage) {
    return new APIError({
      message,
      status: ErrorTypes.PM_TASK_NOT_FOUND.status,
      code: ErrorTypes.PM_TASK_NOT_FOUND.code
    });
  }
  
  static pmInvalidFrequency(message = ErrorTypes.PM_INVALID_FREQUENCY.defaultMessage) {
    return new APIError({
      message,
      status: ErrorTypes.PM_INVALID_FREQUENCY.status,
      code: ErrorTypes.PM_INVALID_FREQUENCY.code
    });
  }
  
  static pmCompletionError(message = ErrorTypes.PM_COMPLETION_ERROR.defaultMessage, details = null) {
    return new APIError({
      message,
      status: ErrorTypes.PM_COMPLETION_ERROR.status,
      code: ErrorTypes.PM_COMPLETION_ERROR.code,
      details
    });
  }
  
  static pmImageRequired(message = ErrorTypes.PM_IMAGE_REQUIRED.defaultMessage) {
    return new APIError({
      message,
      status: ErrorTypes.PM_IMAGE_REQUIRED.status,
      code: ErrorTypes.PM_IMAGE_REQUIRED.code
    });
  }
  
  static pmOverdue(message = ErrorTypes.PM_OVERDUE.defaultMessage, details = null) {
    return new APIError({
      message,
      status: ErrorTypes.PM_OVERDUE.status,
      code: ErrorTypes.PM_OVERDUE.code,
      details
    });
  }

  // Enhanced Resource Management Errors
  static resourceInUse(resourceType, resourceName, dependencies = []) {
    const dependencyList = dependencies.length > 0 ? 
      dependencies.join(', ') : 'associated resources';
    
    return new APIError({
      message: `Cannot delete ${resourceType} '${resourceName}' as it is associated with ${dependencyList}`,
      status: 409,
      code: 'RESOURCE_IN_USE',
      details: {
        resourceType,
        resourceName,
        dependencies,
        nextSteps: [
          `Remove associations with ${dependencyList}`,
          `Or contact admin if this ${resourceType} should be force-deleted`
        ],
        canForceDelete: false
      }
    });
  }

  static resourceNotFoundWithContext(resourceType, identifier, searchContext = null) {
    const contextInfo = searchContext ? ` in ${searchContext}` : '';
    
    return new APIError({
      message: `${resourceType} '${identifier}' not found${contextInfo}`,
      status: 404,
      code: `${resourceType.toUpperCase()}_NOT_FOUND`,
      details: {
        resourceType,
        identifier,
        searchContext,
        nextSteps: [
          `Verify ${resourceType} exists`,
          `Check spelling of '${identifier}'`,
          searchContext ? `Ensure you have access to ${searchContext}` : 'Check your permissions'
        ]
      }
    });
  }

  // Enhanced File Operation Errors
  static fileUploadFailed(reason, uploadedFiles = [], supportedFormats = []) {
    return new APIError({
      message: `File upload failed: ${reason}`,
      status: 400,
      code: 'FILE_UPLOAD_FAILED',
      details: {
        reason,
        uploadedFiles: uploadedFiles.length,
        supportedFormats,
        nextSteps: [
          'Check file size (max 5MB per file)',
          'Ensure file format is supported',
          'Try uploading files one at a time',
          'Contact support if issue persists'
        ],
        limits: {
          maxSize: '5MB',
          maxFiles: 5,
          allowedTypes: supportedFormats
        }
      }
    });
  }

  static fileOperationFailed(operation, files = [], reason = 'Unknown error') {
    return new APIError({
      message: `Failed to ${operation} files. ${reason}`,
      status: 500,
      code: 'FILE_OPERATION_FAILED',
      details: {
        operation,
        affectedFiles: files,
        reason,
        nextSteps: [
          'Operation has been safely aborted',
          'No partial changes were made',
          'Try the operation again',
          'Contact support if problem persists'
        ],
        safetyNote: 'Database not modified due to file operation failure'
      }
    });
  }

  // Enhanced Work Assignment Errors
  static workAssignmentConflict(reason, workerContext = {}) {
    return new APIError({
      message: `Cannot assign work: ${reason}`,
      status: 409,
      code: 'WORK_ASSIGNMENT_CONFLICT',
      details: {
        reason,
        workerContext,
        nextSteps: [
          'Check worker availability status',
          'Verify worker has required permissions',
          'Consider assigning to different worker',
          'Update worker status if needed'
        ]
      }
    });
  }

  static workStatusInvalid(currentStatus, requestedStatus, allowedTransitions = []) {
    return new APIError({
      message: `Cannot change work status from '${currentStatus}' to '${requestedStatus}'`,
      status: 400,
      code: 'INVALID_WORK_STATUS_TRANSITION',
      details: {
        currentStatus,
        requestedStatus,
        allowedTransitions,
        nextSteps: [
          `Valid transitions from '${currentStatus}': ${allowedTransitions.join(', ')}`,
          'Check current work status',
          'Use appropriate status transition'
        ]
      }
    });
  }

  // IoT-Friendly Errors (for station client integration)
  static iotDeviceError(deviceType, deviceId, operation, shouldSucceedForDevice = true) {
    if (shouldSucceedForDevice) {
      // For fire-and-forget operations, we don't throw but return a "success" error
      return {
        shouldReturnSuccess: true,
        logError: true,
        message: `${deviceType} ${deviceId} ${operation} processed`,
        internalError: `${deviceType} operation failed but returning success for device compatibility`
      };
    }
    
    return new APIError({
      message: `${deviceType} operation failed`,
      status: 400,
      code: 'IOT_DEVICE_ERROR',
      details: {
        deviceType,
        deviceId,
        operation,
        nextSteps: [
          'Check device connectivity',
          'Verify device authentication',
          'Ensure device is registered'
        ]
      }
    });
  }

  // Enhanced Line-Specific Errors
  static lineNotFoundWithSuggestions(lineName, availableLines = []) {
    const suggestions = availableLines.length > 0 ? 
      availableLines.slice(0, 3) : [];
    
    return new APIError({
      message: `Line '${lineName}' not found`,
      status: 404,
      code: 'LINE_NOT_FOUND',
      details: {
        searchedFor: lineName,
        suggestions: suggestions.length > 0 ? suggestions : null,
        nextSteps: [
          'Check machine name spelling',
          suggestions.length > 0 ? 'Try one of the suggested machines' : 'Contact admin for machine list',
          'Verify you have access to this machine'
        ]
      }
    });
  }

  static lineOperationBlocked(lineName, operation, blockingReason, blockingItems = []) {
    return new APIError({
      message: `Cannot ${operation} line '${lineName}': ${blockingReason}`,
      status: 409,
      code: 'LINE_OPERATION_BLOCKED',
      details: {
        lineName,
        operation,
        blockingReason,
        blockingItems,
        nextSteps: [
          `Resolve blocking items: ${blockingItems.join(', ')}`,
          `Or contact admin to override ${operation} operation`
        ],
        requiresAdminOverride: blockingItems.length > 0
      }
    });
  }

  // Safety & Compliance Errors
  static safetyIncidentNotFound(incidentId, context = 'operation') {
    return new APIError({
      message: `Safety incident '${incidentId}' not found`,
      status: 404,
      code: 'SAFETY_INCIDENT_NOT_FOUND',
      details: {
        incidentId,
        context,
        nextSteps: [
          'Verify incident ID is correct',
          'Check if incident was deleted or archived',
          'Ensure you have access to view this incident'
        ],
        supportContact: process.env.SUPPORT_EMAIL || 'your safety lead'
      }
    });
  }

  static incidentStatusConflict(currentStatus, attemptedAction, allowedStatuses = []) {
    return new APIError({
      message: `Cannot ${attemptedAction} incident with status '${currentStatus}'`,
      status: 409,
      code: 'INCIDENT_STATUS_CONFLICT',
      details: {
        currentStatus,
        attemptedAction,
        allowedStatuses,
        nextSteps: [
          allowedStatuses.length > 0 ? 
            `This action is only allowed for incidents with status: ${allowedStatuses.join(', ')}` :
            'Check incident status and workflow requirements',
          'Contact safety officer if status change is needed'
        ],
        workflowInfo: 'Incident status transitions must follow safety compliance workflow'
      }
    });
  }

  static complianceViolation(requirement, violation, severity = 'medium') {
    return new APIError({
      message: `Compliance requirement not met: ${requirement}`,
      status: 400,
      code: 'COMPLIANCE_VIOLATION',
      details: {
        requirement,
        violation,
        severity,
        nextSteps: [
          'Review compliance requirements',
          'Complete missing information',
          severity === 'high' ? 'Contact safety officer immediately' : 'Update incident details',
          'Refer to safety manual for guidance'
        ],
        complianceNote: 'All safety incidents must meet regulatory documentation requirements'
      }
    });
  }

  static investigationRequired(incidentType, missingRequirements = []) {
    return new APIError({
      message: `Investigation is required for ${incidentType} incidents`,
      status: 400,
      code: 'INVESTIGATION_REQUIRED',
      details: {
        incidentType,
        missingRequirements,
        nextSteps: [
          'Complete incident investigation',
          'Provide root cause analysis',
          'Document findings and contributing factors',
          'Assign corrective actions before closure'
        ],
        complianceNote: 'Regulatory requirements mandate investigation for this incident type'
      }
    });
  }

  static correctiveActionRequired(actionType, dueDate = null, assignee = null) {
    const dueDateInfo = dueDate ? ` (due ${new Date(dueDate).toLocaleDateString()})` : '';
    const assigneeInfo = assignee ? ` assigned to ${assignee}` : '';
    
    return new APIError({
      message: `Corrective action completion required: ${actionType}${dueDateInfo}`,
      status: 400,
      code: 'CORRECTIVE_ACTION_REQUIRED',
      details: {
        actionType,
        dueDate,
        assignee,
        nextSteps: [
          `Complete the required corrective action${assigneeInfo}`,
          'Provide completion evidence and documentation',
          'Verify action effectiveness',
          dueDate ? 'Ensure completion before due date' : 'Complete as soon as possible'
        ],
        complianceNote: 'Incident cannot be closed until all corrective actions are verified'
      }
    });
  }

  static escalationRequired(reason, escalationLevel = 'management', urgency = 'medium') {
    return new APIError({
      message: `Incident requires escalation: ${reason}`,
      status: 409,
      code: 'ESCALATION_REQUIRED',
      details: {
        reason,
        escalationLevel,
        urgency,
        nextSteps: [
          `Contact ${escalationLevel} for escalation approval`,
          'Provide incident summary and impact assessment',
          urgency === 'high' ? 'Escalate immediately' : 'Escalate within 24 hours',
          'Document escalation decision and rationale'
        ],
        escalationContact: escalationLevel === 'regulatory' ? 
          (process.env.SUPPORT_EMAIL || 'your regulatory contact') : (process.env.SUPPORT_EMAIL || 'your safety lead')
      }
    });
  }

  // Public-Facing Safety Errors (for non-authenticated users)
  static safetyReportingError(field, issue, guidance = []) {
    return new APIError({
      message: `Safety report incomplete: ${issue}`,
      status: 400,
      code: 'SAFETY_REPORTING_ERROR',
      details: {
        field,
        issue,
        nextSteps: guidance.length > 0 ? guidance : [
          'Review the highlighted field',
          'Provide complete and accurate information',
          'Contact facility safety if assistance needed'
        ],
        supportNote: 'Your safety report is important - we want to help you complete it correctly',
        // The plant's safety line, when SAFETY_HOTLINE is set
        ...(process.env.SAFETY_HOTLINE && {
          facilityContact: {
            phone: process.env.SAFETY_HOTLINE,
            hours: '24/7 for emergencies, business hours for non-emergencies'
          }
        })
      }
    });
  }

  static photoDocumentationRequired(incidentType, requiredPhotos = []) {
    return new APIError({
      message: `Photo documentation is required for ${incidentType} incidents`,
      status: 400,
      code: 'PHOTO_DOCUMENTATION_REQUIRED',
      details: {
        incidentType,
        requiredPhotos,
        nextSteps: [
          'Upload clear photos of the incident scene',
          'Include photos of any equipment or hazards involved',
          'Take photos from multiple angles if possible',
          'Ensure photos show relevant safety details'
        ],
        photoGuidelines: {
          formats: ['JPG', 'PNG', 'WEBP'],
          maxSize: '5MB per photo',
          maxCount: 5,
          quality: 'Clear, well-lit photos showing relevant details'
        },
        complianceNote: 'Photo documentation helps improve workplace safety for everyone'
      }
    });
  }

  // Workflow State Errors
  static workflowStateInvalid(currentState, requestedAction, allowedActions = []) {
    return new APIError({
      message: `Cannot ${requestedAction} - current workflow state is '${currentState}'`,
      status: 409,
      code: 'WORKFLOW_STATE_INVALID',
      details: {
        currentState,
        requestedAction,
        allowedActions,
        nextSteps: allowedActions.length > 0 ? [
          `Available actions for '${currentState}' state: ${allowedActions.join(', ')}`,
          'Complete required steps to advance workflow',
          'Contact supervisor if workflow assistance needed'
        ] : [
          'Check current workflow requirements',
          'Complete prerequisite steps',
          'Contact administrator for workflow guidance'
        ],
        workflowHelp: 'Safety incident workflows ensure proper documentation and compliance'
      }
    });
  }

}

module.exports = {
  APIError,
  catchAsync: (fn) => (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  }
};