// server/routes/plc.js
// PLC Gateway and Signal Management Routes

const express = require('express');
const router = express.Router();

// Third-party libraries
const { validationResult, body, param, query } = require('express-validator');

// Middleware
const { auth } = require('../middleware/auth');
const { userOrGatewayAuth } = require('../middleware/gatewayAuth');
const { readOperationsLimiter, writeOperationsLimiter } = require('../utils/rateLimitUtils');

// Utils
const responsePatterns = require('../utils/responseHelper');
const { APIError, catchAsync } = require('../utils/APIError');
const { setActive } = require('../services/optionLists');
const { logger } = require('../utils/errorHandler');
const { emitRealTimeUpdate } = require('../utils/realTimeUpdates');
const { auditLog } = require('../utils/auditLogger');

// Models
const PLCGateway = require('../models/PLCGateway');
const PLCSignal = require('../models/PLCSignal');
const SignalHistory = require('../models/SignalHistory');
const Line = require('../models/Line');
const { MAX_PAGE_SIZE_XLARGE } = require('../constants/pagination');

// ==================== VALIDATION CHAINS ====================
const validationChains = {
  // ID validations
  gatewayId: [
    param('gatewayId').isMongoId().withMessage('Invalid gateway ID format')
  ],
  signalId: [
    param('signalId').isMongoId().withMessage('Invalid signal ID format')
  ],
  lineId: [
    param('lineId').isMongoId().withMessage('Invalid line ID format')
  ],

  // Gateway validations
  createGateway: [
    body('name')
      .trim()
      .notEmpty().withMessage('Gateway name is required')
      .isLength({ min: 1, max: 100 }).withMessage('Name must be 1-100 characters'),
    body('endpoint')
      .trim()
      .notEmpty().withMessage('OPC UA endpoint is required')
      .matches(/^opc\.tcp:\/\/.+:\d+$/).withMessage('Endpoint must be in format: opc.tcp://IP:PORT'),
    body('description')
      .optional()
      .trim()
      .isLength({ max: 500 }).withMessage('Description must be at most 500 characters'),
    body('security.mode')
      .optional()
      .isIn(['None', 'Sign', 'SignAndEncrypt']).withMessage('Invalid security mode'),
    body('security.policy')
      .optional()
      .isIn(['None', 'Basic256Sha256', 'Aes128_Sha256_RsaOaep', 'Aes256_Sha256_RsaPss']).withMessage('Invalid security policy'),
    body('monitoring.pollingInterval')
      .optional()
      .isInt({ min: 100, max: 10000 }).withMessage('Polling interval must be 100-10000 ms'),
    body('monitoring.useSubscriptions')
      .optional()
      .isBoolean().withMessage('useSubscriptions must be a boolean')
  ],

  updateGateway: [
    body('name')
      .optional()
      .trim()
      .isLength({ min: 1, max: 100 }).withMessage('Name must be 1-100 characters'),
    body('endpoint')
      .optional()
      .trim()
      .matches(/^opc\.tcp:\/\/.+:\d+$/).withMessage('Endpoint must be in format: opc.tcp://IP:PORT'),
    body('description')
      .optional()
      .trim()
      .isLength({ max: 500 }).withMessage('Description must be at most 500 characters'),
    body('security.mode')
      .optional()
      .isIn(['None', 'Sign', 'SignAndEncrypt']).withMessage('Invalid security mode'),
    body('security.policy')
      .optional()
      .isIn(['None', 'Basic256Sha256', 'Aes128_Sha256_RsaOaep', 'Aes256_Sha256_RsaPss']).withMessage('Invalid security policy'),
  ],

  // Signal validations
  createSignal: [
    body('gateway')
      .isMongoId().withMessage('Valid gateway ID is required'),
    body('nodeId')
      .trim()
      .notEmpty().withMessage('OPC UA Node ID is required')
      .isLength({ max: 500 }).withMessage('Node ID must be at most 500 characters'),
    body('name')
      .trim()
      .notEmpty().withMessage('Signal name is required')
      .isLength({ min: 1, max: 100 }).withMessage('Name must be 1-100 characters'),
    body('description')
      .optional()
      .trim()
      .isLength({ max: 500 }).withMessage('Description must be at most 500 characters'),
    body('dataType')
      .optional()
      .isIn(PLCSignal.SUPPORTED_DATA_TYPES).withMessage('Invalid data type'),
    body('unit')
      .optional()
      .trim()
      .isLength({ max: 20 }).withMessage('Unit must be at most 20 characters'),
    body('lines')
      .optional()
      .isArray().withMessage('Lines must be an array'),
    body('lines.*')
      .optional()
      .isMongoId().withMessage('Invalid line ID in array'),
    body('group')
      .optional()
      .trim()
      .isLength({ max: 100 }).withMessage('Group must be at most 100 characters')
  ],

  updateSignal: [
    body('name')
      .optional()
      .trim()
      .isLength({ min: 1, max: 100 }).withMessage('Name must be 1-100 characters'),
    body('description')
      .optional()
      .trim()
      .isLength({ max: 500 }).withMessage('Description must be at most 500 characters'),
    body('dataType')
      .optional()
      .isIn(PLCSignal.SUPPORTED_DATA_TYPES).withMessage('Invalid data type'),
    body('monitoring.isEnabled')
      .optional()
      .isBoolean().withMessage('monitoring.isEnabled must be a boolean'),
    body('monitoring.recordHistory')
      .optional()
      .isBoolean().withMessage('monitoring.recordHistory must be a boolean'),
    body('monitoring.historyRetentionDays')
      .optional()
      .isInt({ min: 1, max: 365 }).withMessage('History retention must be 1-365 days'),
  ],

  // Line assignment validation
  assignLines: [
    body('lineIds')
      .isArray().withMessage('lineIds must be an array'),
    body('lineIds.*')
      .isMongoId().withMessage('Invalid line ID in array')
  ],

  // History query validation
  historyQuery: [
    query('from')
      .optional()
      .isISO8601().withMessage('from must be a valid ISO8601 date'),
    query('to')
      .optional()
      .isISO8601().withMessage('to must be a valid ISO8601 date'),
    query('limit')
      .optional()
      .isInt({ min: 1, max: 10000 }).withMessage('limit must be 1-10000')
  ]
};

// ==================== GATEWAY ROUTES ====================

/**
 * GET /api/plc/gateways
 * List all PLC gateways with signal counts
 */
router.get('/gateways', [
  auth(['VIEW_PLC_CONFIG']),
  readOperationsLimiter
], catchAsync(async (req, res) => {
  const startTime = Date.now();

  // Get gateways (exclude auth token)
  const gateways = await PLCGateway.find()
    .select('-security.authToken')
    .sort({ name: 1 })
    .lean();

  // Get signal counts per gateway in parallel
  const signalCounts = await PLCSignal.getCountsByGateway();
  const countMap = signalCounts.reduce((acc, item) => {
    acc[item._id.toString()] = {
      total: item.total,
      enabled: item.enabled,
      withHistory: item.withHistory
    };
    return acc;
  }, {});

  // Combine gateway data with signal counts
  const gatewaysWithCounts = gateways.map(gw => ({
    ...gw,
    isActive: !gw.switchedOffAt,
    signalCounts: countMap[gw._id.toString()] || { total: 0, enabled: 0, withHistory: 0 }
  }));

  const queryTime = Date.now() - startTime;

  logger.info('PLC gateways retrieved', {
    userId: req.user.id,
    count: gateways.length,
    queryTime
  });

  responsePatterns.success(res, {
    gateways: gatewaysWithCounts,
    count: gateways.length,
    metadata: {
      timestamp: new Date().toISOString(),
      queryTime
    }
  }, 'Gateways retrieved successfully');
}));

/**
 * GET /api/plc/gateways/for-dropdown
 * Lightweight endpoint for dropdown population
 */
router.get('/gateways/for-dropdown', [
  auth(['VIEW_PLC_CONFIG']),
  readOperationsLimiter
], catchAsync(async (req, res) => {
  const gateways = await PLCGateway.find({ deletedAt: null })
    .select('_id name endpoint status.isConnected')
    .sort({ name: 1 })
    .lean();

  responsePatterns.success(res, {
    gateways: gateways.map(gw => ({
      _id: gw._id,
      name: gw.name,
      endpoint: gw.endpoint,
      isConnected: gw.status?.isConnected || false
    })),
    count: gateways.length
  }, 'Gateways for dropdown retrieved successfully');
}));

/**
 * GET /api/plc/gateways/stats
 * Get gateway statistics summary
 */
router.get('/gateways/stats', [
  auth(['VIEW_PLC_CONFIG']),
  readOperationsLimiter
], catchAsync(async (req, res) => {
  const stats = await PLCGateway.getStatsSummary();
  
  responsePatterns.success(res, { stats }, 'Gateway statistics retrieved successfully');
}));

/**
 * GET /api/plc/gateways/:gatewayId
 * Get a single gateway by ID
 */
router.get('/gateways/:gatewayId', [
  // A person, or the gateway itself reading its own record when it starts (with its token;
  // gatewayAuth refuses any id but its own). It needed a person's sign-in before, so the
  // gateway program's first call always failed.
  userOrGatewayAuth(['VIEW_PLC_CONFIG']),
  readOperationsLimiter,
  ...validationChains.gatewayId
], catchAsync(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw APIError.validationWithGuidance('Invalid request', errors.array(), ['Provide a valid gateway ID']);
  }

  const gateway = await PLCGateway.findById(req.params.gatewayId)
    .select('-security.authToken')
    .lean();

  if (!gateway) {
    throw APIError.resourceNotFoundWithContext('Gateway', req.params.gatewayId, 'retrieval');
  }

  // Get signal count for this gateway
  const signalCount = await PLCSignal.countDocuments({
    gateway: gateway._id,
    deletedAt: null
  });

  responsePatterns.success(res, {
    gateway: {
      ...gateway,
      isActive: !gateway.switchedOffAt,
      signalCount
    }
  }, 'Gateway retrieved successfully');
}));

/**
 * POST /api/plc/gateways
 * Create a new gateway
 */
router.post('/gateways', [
  auth(['MANAGE_PLC_CONFIG']),
  writeOperationsLimiter,
  ...validationChains.createGateway
], catchAsync(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw APIError.validationWithGuidance('Validation failed', errors.array(), [
      'Provide a unique gateway name',
      'Endpoint format: opc.tcp://IP:PORT (e.g., opc.tcp://192.168.1.50:4840)'
    ]);
  }

  // Check for duplicate name
  const existingName = await PLCGateway.findOne({ name: req.body.name });
  if (existingName) {
    throw APIError.conflict('A gateway with this name already exists');
  }

  // Check for duplicate endpoint
  const existingEndpoint = await PLCGateway.findOne({ endpoint: req.body.endpoint });
  if (existingEndpoint) {
    throw APIError.conflict('A gateway with this endpoint already exists');
  }

  const gateway = new PLCGateway({
    ...req.body,
    createdBy: req.user.id,
    updatedBy: req.user.id
  });

  await gateway.save();

  // Remove auth token from response
  const gatewayResponse = gateway.toObject();
  delete gatewayResponse.security?.authToken;

  logger.info('PLC gateway created', {
    userId: req.user.id,
    gatewayId: gateway._id,
    name: gateway.name,
    endpoint: gateway.endpoint
  });

  // Emit real-time update
  emitRealTimeUpdate('plc:gateway:created', {
    gateway: gatewayResponse
  });

  responsePatterns.created(res, gatewayResponse, 'Gateway created successfully');
}));

/**
 * PUT /api/plc/gateways/:gatewayId
 * Update a gateway
 */
router.put('/gateways/:gatewayId', [
  auth(['MANAGE_PLC_CONFIG']),
  writeOperationsLimiter,
  ...validationChains.gatewayId,
  ...validationChains.updateGateway
], catchAsync(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw APIError.validationWithGuidance('Validation failed', errors.array(), [
      'Check the field formats and values'
    ]);
  }

  const { gatewayId } = req.params;

  // Check if gateway exists
  const gateway = await PLCGateway.findById(gatewayId);
  if (!gateway) {
    throw APIError.resourceNotFoundWithContext('Gateway', gatewayId, 'update');
  }

  // Check for duplicate name if name is being changed
  if (req.body.name && req.body.name !== gateway.name) {
    const existingName = await PLCGateway.findOne({ 
      name: req.body.name, 
      _id: { $ne: gatewayId } 
    });
    if (existingName) {
      throw APIError.conflict('A gateway with this name already exists');
    }
  }

  // Check for duplicate endpoint if endpoint is being changed
  if (req.body.endpoint && req.body.endpoint !== gateway.endpoint) {
    const existingEndpoint = await PLCGateway.findOne({ 
      endpoint: req.body.endpoint, 
      _id: { $ne: gatewayId } 
    });
    if (existingEndpoint) {
      throw APIError.conflict('A gateway with this endpoint already exists');
    }
  }

  // Update fields
  const allowedFields = [
    'name', 'description', 'endpoint', 'security', 'monitoring', 'buffer',
    'tags', 'location'
  ];

  allowedFields.forEach(field => {
    if (req.body[field] !== undefined) {
      if (field === 'security' || field === 'monitoring' || field === 'buffer' || field === 'location') {
        // Merge nested objects
        gateway[field] = { ...gateway[field]?.toObject?.() || gateway[field], ...req.body[field] };
      } else {
        gateway[field] = req.body[field];
      }
    }
  });

  // "Active" in the gateway's window. Switched off, the gateway stays in the list and its
  // program is refused (middleware/gatewayAuth.js); switched on, it connects again.
  setActive(gateway, req.body.isActive, req.user.id);

  gateway.updatedBy = req.user.id;
  await gateway.save();

  // Remove auth token from response
  const gatewayResponse = gateway.toObject();
  delete gatewayResponse.security?.authToken;

  logger.info('PLC gateway updated', {
    userId: req.user.id,
    gatewayId: gateway._id,
    name: gateway.name
  });

  // Emit real-time update
  emitRealTimeUpdate('plc:gateway:updated', {
    gateway: gatewayResponse
  });

  responsePatterns.success(res, gatewayResponse, 'Gateway updated successfully');
}));

/**
 * DELETE /api/plc/gateways/:gatewayId
 * Delete a gateway (and optionally its signals)
 */
router.delete('/gateways/:gatewayId', [
  auth(['MANAGE_PLC_CONFIG']),
  writeOperationsLimiter,
  ...validationChains.gatewayId
], catchAsync(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw APIError.validationWithGuidance('Invalid request', errors.array(), ['Provide a valid gateway ID']);
  }

  const { gatewayId } = req.params;
  const { deleteSignals } = req.query; // ?deleteSignals=true

  const gateway = await PLCGateway.findById(gatewayId);
  if (!gateway) {
    throw APIError.resourceNotFoundWithContext('Gateway', gatewayId, 'deletion');
  }

  // Check for associated signals
  const signalCount = await PLCSignal.countDocuments({ gateway: gatewayId });
  
  if (signalCount > 0 && deleteSignals !== 'true') {
    throw APIError.resourceInUse('Gateway', gateway.name, [
      `${signalCount} signal(s) are configured for this gateway`,
      'Add ?deleteSignals=true to delete gateway and all its signals'
    ]);
  }

  const beforeSnapshot = gateway.toObject();

  // Soft-delete signals if requested (never hard-deleted)
  if (deleteSignals === 'true' && signalCount > 0) {
    // Get signal IDs first
    const signals = await PLCSignal.find({ gateway: gatewayId, deletedAt: null }).select('_id');
    const signalIds = signals.map(s => s._id);

    // Delete signal history (SignalHistory has no softDelete plugin — time-series data)
    await SignalHistory.deleteMany({ signal: { $in: signalIds } });

    // Soft-delete signals
    await PLCSignal.updateMany(
      { gateway: gatewayId, deletedAt: null },
      { $set: { deletedAt: new Date(), deletedBy: req.user.id } }
    );

    logger.info('Soft-deleted signals for gateway', {
      userId: req.user.id,
      gatewayId,
      signalCount
    });
  }

  // Soft-delete the gateway
  await gateway.softDelete(req.user.id);

  auditLog(req, {
    action: 'DELETE',
    category: 'system',
    entityType: 'PLCGateway',
    entityId: gateway._id,
    entityName: gateway.name,
    before: beforeSnapshot,
    after: null
  });

  logger.info('PLC gateway deleted', {
    userId: req.user.id,
    gatewayId,
    name: gateway.name,
    signalsDeleted: deleteSignals === 'true' ? signalCount : 0
  });

  // Emit real-time update
  emitRealTimeUpdate('plc:gateway:deleted', {
    gatewayId,
    name: gateway.name
  });

  responsePatterns.success(res, {
    deleted: true,
    gatewayId,
    signalsDeleted: deleteSignals === 'true' ? signalCount : 0
  }, 'Gateway deleted successfully');
}));

/**
 * POST /api/plc/gateways/:gatewayId/generate-token
 * Generate a new authentication token for a gateway
 * This token is used by the Gateway Service to authenticate with the server
 */
router.post('/gateways/:gatewayId/generate-token', [
  auth(['MANAGE_PLC_CONFIG']),
  writeOperationsLimiter,
  ...validationChains.gatewayId
], catchAsync(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw APIError.validationWithGuidance('Invalid request', errors.array(), ['Provide a valid gateway ID']);
  }

  const { gatewayId } = req.params;

  const gateway = await PLCGateway.findById(gatewayId);
  if (!gateway) {
    throw APIError.resourceNotFoundWithContext('Gateway', gatewayId, 'token generation');
  }

  // Generate new token
  const token = await gateway.generateAuthToken();

  logger.info('Gateway auth token generated', {
    userId: req.user.id,
    gatewayId,
    gatewayName: gateway.name
  });

  // Return the token (only shown once)
  responsePatterns.success(res, {
    gatewayId,
    gatewayName: gateway.name,
    authToken: token,
    message: 'Save this token securely - it will not be shown again'
  }, 'Authentication token generated successfully');
}));

// ==================== SIGNAL ROUTES ====================

/**
 * GET /api/plc/signals
 * List all signals with optional filtering
 * Query params: ?gateway=ID&line=ID&group=NAME&fields=basic
 * Accepts gateway auth (for Gateway Service) OR user auth
 */
router.get('/signals', [
  userOrGatewayAuth(['VIEW_PLC_CONFIG']),
  readOperationsLimiter
], catchAsync(async (req, res) => {
  const startTime = Date.now();
  const { gateway, line, group, fields, enabledOnly } = req.query;

  // Build query
  const query = { deletedAt: null };
  if (gateway) query.gateway = gateway;
  // A gateway (signed in with its token, not as a person) gets its own signals only
  if (req.gateway) query.gateway = req.gateway._id;
  if (line) query.lines = line;
  if (group) query.group = group;
  if (enabledOnly === 'true') query['monitoring.isEnabled'] = true;

  // Basic mode for dropdowns
  if (fields === 'basic') {
    const signals = await PLCSignal.find(query)
      .select('_id name nodeId dataType group')
      .sort({ 'display.sortOrder': 1, name: 1 })
      .lean();

    return responsePatterns.success(res, { 
      signals, 
      count: signals.length 
    }, 'Signals retrieved');
  }

  // Full mode with population
  const signals = await PLCSignal.find(query)
    .populate('gateway', 'name endpoint status.isConnected')
    .populate('lines', '_id name')
    .sort({ 'display.sortOrder': 1, name: 1 })
    .lean();

  const queryTime = Date.now() - startTime;

  // (this read req.user.id, which a gateway doesn't have: its own request for its signals
  // was answered with a server error)
  logger.info('PLC signals retrieved', {
    userId: req.user?.id,
    gatewayId: req.gateway?._id,
    count: signals.length,
    filters: { gateway, line, group },
    queryTime
  });

  responsePatterns.success(res, {
    signals,
    count: signals.length,
    metadata: {
      timestamp: new Date().toISOString(),
      queryTime
    }
  }, 'Signals retrieved successfully');
}));

/**
 * GET /api/plc/signals/groups
 * Get all unique signal groups
 */
router.get('/signals/groups', [
  auth(['VIEW_PLC_CONFIG']),
  readOperationsLimiter
], catchAsync(async (req, res) => {
  const groups = await PLCSignal.getGroups();
  
  responsePatterns.success(res, { groups }, 'Signal groups retrieved successfully');
}));

/**
 * GET /api/plc/signals/:signalId
 * Get a single signal by ID
 */
router.get('/signals/:signalId', [
  auth(['VIEW_PLC_CONFIG']),
  readOperationsLimiter,
  ...validationChains.signalId
], catchAsync(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw APIError.validationWithGuidance('Invalid request', errors.array(), ['Provide a valid signal ID']);
  }

  const signal = await PLCSignal.findById(req.params.signalId)
    .populate('gateway', 'name endpoint status')
    .populate('lines', '_id name')
    .lean();

  if (!signal) {
    throw APIError.resourceNotFoundWithContext('Signal', req.params.signalId, 'retrieval');
  }

  // Get history record count
  const historyCount = await SignalHistory.getRecordCount(signal._id);

  responsePatterns.success(res, {
    signal: {
      ...signal,
      historyCount
    }
  }, 'Signal retrieved successfully');
}));

/**
 * POST /api/plc/signals
 * Create a new signal
 */
router.post('/signals', [
  auth(['MANAGE_PLC_CONFIG']),
  writeOperationsLimiter,
  ...validationChains.createSignal
], catchAsync(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw APIError.validationWithGuidance('Validation failed', errors.array(), [
      'Provide gateway ID, nodeId, and name',
      'nodeId format example: ns=4;s=GVL.MyVariable'
    ]);
  }

  // Verify gateway exists
  const gateway = await PLCGateway.findById(req.body.gateway);
  if (!gateway) {
    throw APIError.resourceNotFoundWithContext('Gateway', req.body.gateway, 'signal creation');
  }

  // Check for duplicate nodeId on same gateway
  const existingSignal = await PLCSignal.findOne({
    gateway: req.body.gateway,
    nodeId: req.body.nodeId
  });
  if (existingSignal) {
    throw APIError.conflict('A signal with this Node ID already exists on this gateway');
  }

  // Verify lines exist (if provided)
  if (req.body.lines && req.body.lines.length > 0) {
    const lineCount = await Line.countDocuments({
      _id: { $in: req.body.lines },
      deletedAt: null
    });
    if (lineCount !== req.body.lines.length) {
      throw APIError.validation('One or more line IDs are invalid');
    }
  }

  const signal = new PLCSignal({
    ...req.body,
    createdBy: req.user.id,
    updatedBy: req.user.id
  });

  await signal.save();

  // Populate for response
  await signal.populate('gateway', 'name endpoint');
  await signal.populate('lines', '_id name');

  logger.info('PLC signal created', {
    userId: req.user.id,
    signalId: signal._id,
    name: signal.name,
    nodeId: signal.nodeId,
    gatewayId: signal.gateway._id
  });

  // Emit real-time update
  emitRealTimeUpdate('plc:signal:created', {
    signal: signal.toObject()
  });

  responsePatterns.created(res, signal, 'Signal created successfully');
}));

/**
 * PUT /api/plc/signals/:signalId
 * Update a signal
 */
router.put('/signals/:signalId', [
  auth(['MANAGE_PLC_CONFIG']),
  writeOperationsLimiter,
  ...validationChains.signalId,
  ...validationChains.updateSignal
], catchAsync(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw APIError.validationWithGuidance('Validation failed', errors.array(), [
      'Check the field formats and values'
    ]);
  }

  const { signalId } = req.params;

  const signal = await PLCSignal.findById(signalId);
  if (!signal) {
    throw APIError.resourceNotFoundWithContext('Signal', signalId, 'update');
  }

  // Update allowed fields
  const allowedFields = [
    'name', 'description', 'dataType', 'unit', 'monitoring',
    'alerts', 'display', 'group', 'tags'
  ];

  allowedFields.forEach(field => {
    if (req.body[field] !== undefined) {
      if (['monitoring', 'alerts', 'display'].includes(field)) {
        // Merge nested objects
        signal[field] = { ...signal[field]?.toObject?.() || signal[field], ...req.body[field] };
      } else {
        signal[field] = req.body[field];
      }
    }
  });

  signal.updatedBy = req.user.id;
  await signal.save();

  // Populate for response
  await signal.populate('gateway', 'name endpoint');
  await signal.populate('lines', '_id name');

  logger.info('PLC signal updated', {
    userId: req.user.id,
    signalId: signal._id,
    name: signal.name
  });

  // Emit real-time update
  emitRealTimeUpdate('plc:signal:updated', {
    signal: signal.toObject()
  });

  responsePatterns.success(res, signal, 'Signal updated successfully');
}));

/**
 * PUT /api/plc/signals/:signalId/lines
 * Assign lines to a signal
 */
router.put('/signals/:signalId/lines', [
  auth(['MANAGE_PLC_CONFIG']),
  writeOperationsLimiter,
  ...validationChains.signalId,
  ...validationChains.assignLines
], catchAsync(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw APIError.validationWithGuidance('Validation failed', errors.array(), [
      'Provide an array of valid machine IDs'
    ]);
  }

  const { signalId } = req.params;
  const { lineIds } = req.body;

  // Verify signal exists
  const signal = await PLCSignal.findById(signalId);
  if (!signal) {
    throw APIError.resourceNotFoundWithContext('Signal', signalId, 'line assignment');
  }

  // Verify all lines exist (empty array is valid - removes all assignments)
  if (lineIds.length > 0) {
    const lineCount = await Line.countDocuments({
      _id: { $in: lineIds },
      deletedAt: null
    });
    if (lineCount !== lineIds.length) {
      throw APIError.validation('One or more line IDs are invalid or inactive');
    }
  }

  signal.lines = lineIds;
  signal.updatedBy = req.user.id;
  await signal.save();

  // Populate for response
  await signal.populate('lines', '_id name');

  logger.info('Signal machine assignments updated', {
    userId: req.user.id,
    signalId,
    lineCount: lineIds.length
  });

  // Emit real-time update
  emitRealTimeUpdate('plc:signal:lines:updated', {
    signalId,
    lines: signal.lines
  });

  responsePatterns.success(res, {
    signalId,
    lines: signal.lines
  }, 'Machine assignments updated successfully');
}));

/**
 * DELETE /api/plc/signals/:signalId
 * Delete a signal and its history
 */
router.delete('/signals/:signalId', [
  auth(['MANAGE_PLC_CONFIG']),
  writeOperationsLimiter,
  ...validationChains.signalId
], catchAsync(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw APIError.validationWithGuidance('Invalid request', errors.array(), ['Provide a valid signal ID']);
  }

  const { signalId } = req.params;

  const signal = await PLCSignal.findById(signalId);
  if (!signal) {
    throw APIError.resourceNotFoundWithContext('Signal', signalId, 'deletion');
  }

  const beforeSnapshot = signal.toObject();

  // Delete signal history (SignalHistory has no softDelete plugin — time-series data)
  const historyResult = await SignalHistory.deleteMany({ signal: signalId });

  // Soft-delete signal (never hard-deleted)
  await signal.softDelete(req.user.id);

  auditLog(req, {
    action: 'DELETE',
    category: 'system',
    entityType: 'PLCSignal',
    entityId: signal._id,
    entityName: signal.name,
    before: beforeSnapshot,
    after: null
  });

  logger.info('PLC signal deleted', {
    userId: req.user.id,
    signalId,
    name: signal.name,
    historyRecordsDeleted: historyResult.deletedCount
  });

  // Emit real-time update
  emitRealTimeUpdate('plc:signal:deleted', {
    signalId,
    name: signal.name
  });

  responsePatterns.success(res, {
    deleted: true,
    signalId,
    historyRecordsDeleted: historyResult.deletedCount
  }, 'Signal deleted successfully');
}));

// ==================== SIGNAL HISTORY ROUTES ====================

/**
 * GET /api/plc/signals/:signalId/history
 * Get signal change history with time range filtering
 */
router.get('/signals/:signalId/history', [
  auth(['VIEW_PLC_HISTORY']),
  readOperationsLimiter,
  ...validationChains.signalId,
  ...validationChains.historyQuery
], catchAsync(async (req, res) => {
  const startTime = Date.now();
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw APIError.validationWithGuidance('Invalid request', errors.array(), [
      'from and to must be valid ISO8601 dates',
      'limit must be between 1 and 10000'
    ]);
  }

  const { signalId } = req.params;
  const { from, to, limit = MAX_PAGE_SIZE_XLARGE, quality, source } = req.query;

  // Verify signal exists
  const signal = await PLCSignal.findById(signalId)
    .select('_id name nodeId dataType unit')
    .lean();
  
  if (!signal) {
    throw APIError.resourceNotFoundWithContext('Signal', signalId, 'history retrieval');
  }

  // Get history with filters
  const history = await SignalHistory.getHistory(signalId, {
    from,
    to,
    limit: parseInt(limit),
    quality,
    source
  });

  const queryTime = Date.now() - startTime;

  logger.info('Signal history retrieved', {
    userId: req.user.id,
    signalId,
    count: history.length,
    timeRange: { from, to },
    queryTime
  });

  responsePatterns.success(res, {
    signal,
    history,
    count: history.length,
    metadata: {
      timestamp: new Date().toISOString(),
      queryTime,
      filters: { from, to, limit, quality, source }
    }
  }, 'Signal history retrieved successfully');
}));

/**
 * GET /api/plc/signals/:signalId/history/stats
 * Get aggregated statistics for a signal over a time period
 */
router.get('/signals/:signalId/history/stats', [
  auth(['VIEW_PLC_HISTORY']),
  readOperationsLimiter,
  ...validationChains.signalId,
  query('from').isISO8601().withMessage('from date is required'),
  query('to').isISO8601().withMessage('to date is required')
], catchAsync(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw APIError.validationWithGuidance('Invalid request', errors.array(), [
      'Both from and to dates are required in ISO8601 format'
    ]);
  }

  const { signalId } = req.params;
  const { from, to } = req.query;

  // Verify signal exists
  const signal = await PLCSignal.findById(signalId)
    .select('_id name nodeId dataType')
    .lean();
  
  if (!signal) {
    throw APIError.resourceNotFoundWithContext('Signal', signalId, 'statistics retrieval');
  }

  const stats = await SignalHistory.getStatistics(signalId, from, to);

  responsePatterns.success(res, {
    signal,
    stats,
    timeRange: { from, to }
  }, 'Signal statistics retrieved successfully');
}));

/**
 * GET /api/plc/signals/:signalId/history/chart
 * Get downsampled data for charting
 */
router.get('/signals/:signalId/history/chart', [
  auth(['VIEW_PLC_HISTORY']),
  readOperationsLimiter,
  ...validationChains.signalId,
  query('from').isISO8601().withMessage('from date is required'),
  query('to').isISO8601().withMessage('to date is required'),
  query('buckets').optional().isInt({ min: 10, max: 1000 }).withMessage('buckets must be 10-1000')
], catchAsync(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw APIError.validationWithGuidance('Invalid request', errors.array(), [
      'Both from and to dates are required',
      'buckets is optional (default 100)'
    ]);
  }

  const { signalId } = req.params;
  const { from, to, buckets = 100 } = req.query;

  // Verify signal exists
  const signal = await PLCSignal.findById(signalId)
    .select('_id name nodeId dataType unit display')
    .lean();
  
  if (!signal) {
    throw APIError.resourceNotFoundWithContext('Signal', signalId, 'chart data retrieval');
  }

  const chartData = await SignalHistory.getChartData(
    signalId, 
    from, 
    to, 
    parseInt(buckets)
  );

  responsePatterns.success(res, {
    signal,
    chartData,
    timeRange: { from, to },
    bucketCount: chartData.length
  }, 'Chart data retrieved successfully');
}));

// ==================== LINE-SIGNAL ROUTES ====================

/**
 * GET /api/plc/lines/:lineId/signals
 * Get all signals assigned to a specific line
 */
router.get('/lines/:lineId/signals', [
  auth(['VIEW_PLC_SIGNALS']),
  readOperationsLimiter,
  ...validationChains.lineId
], catchAsync(async (req, res) => {
  const startTime = Date.now();
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw APIError.validationWithGuidance('Invalid request', errors.array(), ['Provide a valid line ID']);
  }

  const { lineId } = req.params;

  // Verify line exists
  const line = await Line.findById(lineId)
    .select('_id name')
    .lean();
  
  if (!line) {
    throw APIError.resourceNotFoundWithContext('Line', lineId, 'signal retrieval');
  }

  // Get signals assigned to this line
  const signals = await PLCSignal.findByLine(lineId);

  const queryTime = Date.now() - startTime;

  logger.info('Machine signals retrieved', {
    userId: req.user.id,
    lineId,
    lineName: line.name,
    count: signals.length,
    queryTime
  });

  responsePatterns.success(res, {
    line,
    signals,
    count: signals.length,
    metadata: {
      timestamp: new Date().toISOString(),
      queryTime
    }
  }, 'Machine signals retrieved successfully');
}));

// ==================== GATEWAY HEARTBEAT ROUTE (For Gateway Service) ====================

/**
 * POST /api/plc/gateways/:gatewayId/heartbeat
 * Record heartbeat from gateway service
 * Accepts gateway auth (X-Gateway-ID + X-Gateway-Token headers) OR user auth
 */
router.post('/gateways/:gatewayId/heartbeat', [
  userOrGatewayAuth(['MANAGE_PLC_CONFIG']),
  writeOperationsLimiter,
  ...validationChains.gatewayId,
  body('uptimeSeconds').optional().isInt({ min: 0 }).withMessage('uptimeSeconds must be a positive integer'),
  body('signalCount').optional().isInt({ min: 0 }).withMessage('signalCount must be a positive integer')
], catchAsync(async (req, res) => {
  // The rules above were declared but never checked
  const inputErrors = validationResult(req);
  if (!inputErrors.isEmpty()) {
    throw APIError.validation('Validation error', inputErrors.array());
  }

  const { gatewayId } = req.params;
  const { uptimeSeconds, signalCount } = req.body;

  const gateway = await PLCGateway.findById(gatewayId);
  if (!gateway) {
    throw APIError.resourceNotFoundWithContext('Gateway', gatewayId, 'heartbeat');
  }

  await gateway.recordHeartbeat(uptimeSeconds);

  // Emit real-time update for gateway status
  emitRealTimeUpdate('plc:gateway:heartbeat', {
    gatewayId,
    name: gateway.name,
    isConnected: true,
    uptimeSeconds,
    signalCount,
    timestamp: new Date().toISOString()
  });

  responsePatterns.success(res, {
    received: true,
    gatewayId,
    timestamp: new Date().toISOString()
  }, 'Heartbeat recorded');
}));

/**
 * POST /api/plc/gateways/:gatewayId/status
 * Update gateway connection status
 * Accepts gateway auth (X-Gateway-ID + X-Gateway-Token headers) OR user auth
 */
router.post('/gateways/:gatewayId/status', [
  userOrGatewayAuth(['MANAGE_PLC_CONFIG']),
  writeOperationsLimiter,
  ...validationChains.gatewayId,
  body('isConnected').isBoolean().withMessage('isConnected is required'),
  // (the gateway sends error: null when it connects)
  body('error').optional({ nullable: true }).isString().withMessage('error must be a string')
], catchAsync(async (req, res) => {
  // The rules above were declared but never checked
  const inputErrors = validationResult(req);
  if (!inputErrors.isEmpty()) {
    throw APIError.validation('Validation error', inputErrors.array());
  }

  const { gatewayId } = req.params;
  const { isConnected, error } = req.body;

  const gateway = await PLCGateway.findById(gatewayId);
  if (!gateway) {
    throw APIError.resourceNotFoundWithContext('Gateway', gatewayId, 'status update');
  }

  await gateway.updateConnectionStatus(isConnected, error);

  // Emit real-time update
  emitRealTimeUpdate('plc:gateway:status', {
    gatewayId,
    name: gateway.name,
    isConnected,
    error,
    timestamp: new Date().toISOString()
  });

  logger.info('Gateway status updated', {
    gatewayId,
    name: gateway.name,
    isConnected,
    error
  });

  responsePatterns.success(res, {
    gatewayId,
    isConnected,
    timestamp: new Date().toISOString()
  }, 'Status updated');
}));

// ==================== BULK SIGNAL VALUE UPDATE (For Gateway Service) ====================

/**
 * POST /api/plc/signals/values
 * Bulk update signal values from gateway
 * Accepts gateway auth (X-Gateway-ID + X-Gateway-Token headers) OR user auth
 */
router.post('/signals/values', [
  userOrGatewayAuth(['MANAGE_PLC_CONFIG']),
  writeOperationsLimiter,
  body('updates').isArray({ min: 1 }).withMessage('updates array is required'),
  body('updates.*.signalId').isMongoId().withMessage('Each update must have a valid signalId'),
  body('updates.*.value').exists().withMessage('Each update must have a value')
], catchAsync(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw APIError.validationWithGuidance('Validation failed', errors.array(), [
      'Provide an array of updates with signalId and value'
    ]);
  }

  const { recordHistory = true } = req.body;
  let { updates } = req.body;
  const startTime = Date.now();

  // A gateway writes its own signals only (as heartbeat and status do;
  // values named no gateway in the address, so any gateway's token could
  // overwrite any signal)
  if (req.gateway) {
    const own = await PLCSignal.find({ _id: { $in: updates.map(u => u.signalId) }, gateway: req.gateway._id }).select('_id').lean();
    const ownIds = new Set(own.map(signal => String(signal._id)));
    const refused = updates.filter(u => !ownIds.has(String(u.signalId))).length;
    if (refused) {
      logger.warn('Gateway sent values for signals that are not its own', { gatewayId: req.gateway._id, refused });
    }
    updates = updates.filter(u => ownIds.has(String(u.signalId)));
    if (!updates.length) {
      throw APIError.forbidden('These signals do not belong to this gateway');
    }
  }

  // Bulk update current values
  const bulkResult = await PLCSignal.bulkUpdateValues(updates);
  // A signal out of its limits long enough opens its call (services/plcCallService.js)
  setImmediate(() => require('../services/plcCallService').watch(updates.map(u => u.signalId)).catch(() => {}));

  // Record history if enabled
  let historyResult = { insertedCount: 0 };
  if (recordHistory) {
    const historyRecords = updates.map(u => ({
      signalId: u.signalId,
      value: u.value,
      previousValue: u.previousValue,
      sourceTimestamp: u.sourceTimestamp,
      quality: u.quality,
      source: u.source || 'subscription',
      // The gateway that signed in, not one named in the message
      gatewayId: req.gateway ? req.gateway._id : u.gatewayId
    }));
    historyResult = await SignalHistory.bulkInsert(historyRecords);
  }

  // Emit real-time updates for each signal
  updates.forEach(update => {
    emitRealTimeUpdate('plc:signal:value', {
      signalId: update.signalId,
      value: update.value,
      quality: update.quality || 'Good',
      timestamp: new Date().toISOString()
    });
  });

  const queryTime = Date.now() - startTime;

  responsePatterns.success(res, {
    updated: bulkResult.modifiedCount,
    historyRecorded: historyResult.insertedCount,
    queryTime
  }, 'Signal values updated');
}));

// ==================== STORAGE STATISTICS ====================

/**
 * GET /api/plc/storage/stats
 * Get storage statistics for signal history
 */
router.get('/storage/stats', [
  auth(['MANAGE_PLC_CONFIG']),
  readOperationsLimiter
], catchAsync(async (req, res) => {
  const stats = await SignalHistory.getStorageStats();
  
  responsePatterns.success(res, { stats }, 'Storage statistics retrieved successfully');
}));

module.exports = router;
