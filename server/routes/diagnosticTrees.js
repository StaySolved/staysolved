// routes/diagnosticTrees.js
// CRUD routes for Diagnostic Decision Trees — structured troubleshooting flowcharts.

const express = require('express');
const router = express.Router();
const { auth } = require('../middleware/auth');
const { readOperationsLimiter, writeOperationsLimiter } = require('../utils/rateLimitUtils');
const responsePatterns = require('../utils/responseHelper');
const { APIError, catchAsync } = require('../utils/APIError');
const { logger } = require('../utils/errorHandler');
const { auditLog } = require('../utils/auditLogger');
const DiagnosticTree = require('../models/DiagnosticTree');
const diagnosisService = require('../services/diagnosisService');
const { validationResult, body, param } = require('express-validator');
const { searchRegex } = require('../utils/textSearch');

// ============= MIDDLEWARE =============

// Require MANAGE_DIAGNOSTIC_TREES for write operations
const requireDiagnosticWrite = (req, res, next) => {
  if (req.user.hasPermission('MANAGE_DIAGNOSTIC_TREES')) {
    return next();
  }
  return next(APIError.forbidden('Insufficient permissions'));
};

// Require VIEW_DIAGNOSTIC_TREES OR MANAGE_DIAGNOSTIC_TREES for read operations
const requireDiagnosticRead = (req, res, next) => {
  if (req.user.hasPermission('VIEW_DIAGNOSTIC_TREES') ||
      req.user.hasPermission('MANAGE_DIAGNOSTIC_TREES')) {
    return next();
  }
  return next(APIError.forbidden('Insufficient permissions'));
};

// ============= VALIDATION CHAINS =============

const treeValidation = [
  body('name')
    .trim()
    .notEmpty().withMessage('Name is required')
    .isLength({ min: 1, max: 200 }).withMessage('Name must be between 1 and 200 characters'),
  body('key')
    .trim()
    .notEmpty().withMessage('Key is required')
    .matches(/^[a-z0-9_]+$/).withMessage('Key can only contain lowercase letters, numbers, and underscores')
    .isLength({ min: 2, max: 100 }).withMessage('Key must be between 2 and 100 characters'),
  body('description')
    .optional()
    .trim()
    .isLength({ max: 1000 }).withMessage('Description cannot exceed 1000 characters'),
  body('triggerKeywords')
    .optional()
    .isArray().withMessage('triggerKeywords must be an array'),
  body('linkedLines')
    .optional()
    .isArray().withMessage('linkedLines must be an array')
];

const treeUpdateValidation = [
  body('name')
    .optional()
    .trim()
    .isLength({ min: 1, max: 200 }).withMessage('Name must be between 1 and 200 characters'),
  body('description')
    .optional()
    .trim()
    .isLength({ max: 1000 }).withMessage('Description cannot exceed 1000 characters'),
  body('triggerKeywords')
    .optional()
    .isArray().withMessage('triggerKeywords must be an array'),
  body('linkedLines')
    .optional()
    .isArray().withMessage('linkedLines must be an array')
];

const nodeValidation = [
  body('nodeId')
    .trim()
    .notEmpty().withMessage('nodeId is required'),
  body('parentId')
    .optional({ nullable: true }),
  body('nodeType')
    .notEmpty().withMessage('nodeType is required')
    .isIn(['question', 'check', 'action', 'root_cause', 'info'])
    .withMessage('nodeType must be one of: question, check, action, root_cause, info'),
  body('label')
    .trim()
    .notEmpty().withMessage('Label is required')
    .isLength({ min: 1, max: 500 }).withMessage('Label must be between 1 and 500 characters'),
  body('options')
    .optional()
    .isArray().withMessage('Options must be an array'),
  body('notes')
    .optional()
    .trim()
    .isLength({ max: 1000 }).withMessage('Notes cannot exceed 1000 characters'),
  body('order')
    .optional()
    .isInt({ min: 0 }).withMessage('Order must be a non-negative integer')
];

const nodeUpdateValidation = [
  body('nodeType')
    .optional()
    .isIn(['question', 'check', 'action', 'root_cause', 'info'])
    .withMessage('nodeType must be one of: question, check, action, root_cause, info'),
  body('label')
    .optional()
    .trim()
    .isLength({ min: 1, max: 500 }).withMessage('Label must be between 1 and 500 characters'),
  body('options')
    .optional()
    .isArray().withMessage('Options must be an array'),
  body('notes')
    .optional()
    .trim()
    .isLength({ max: 1000 }).withMessage('Notes cannot exceed 1000 characters'),
  body('order')
    .optional()
    .isInt({ min: 0 }).withMessage('Order must be a non-negative integer')
];

// ============= TREE-LEVEL ROUTES =============

/**
 * GET /api/diagnostic-trees
 * List all diagnostic trees
 */
router.get('/', [
  auth(),
  requireDiagnosticRead,
  readOperationsLimiter
], catchAsync(async (req, res) => {
  const { search } = req.query;

  const filter = {};
  if (search) {
    const searchFor = searchRegex(search);
    filter.$or = [
      { name: searchFor },
      { triggerKeywords: searchFor },
      { description: searchFor }
    ];
  }

  const trees = await DiagnosticTree.find(filter)
    .populate('linkedLines', 'name lineNumber')
    .populate('createdBy', 'name')
    .populate('updatedBy', 'name')
    .sort({ name: 1 })
    .select('-nodes'); // Exclude nodes for list view (performance)

  logger.info('Diagnostic trees retrieved', {
    userId: req.user.id,
    count: trees.length
  });

  responsePatterns.success(res, { trees }, 'Diagnostic trees retrieved');
}));

// ============= ON AN ISSUE, AND A DRAFT FROM PAST FIXES =============
// (declared before the /:id routes)

const issueFor = async (id) => {
  const issue = /^[a-f0-9]{24}$/i.test(id) && await require('../models/Issue').findById(id);
  if (!issue) throw APIError.issueNotFound('Issue not found');
  return issue;
};

/**
 * GET /api/diagnostic-trees/for-issue/:issueId
 * The trees that fit an issue (its problem, its line, a keyword), with the walks kept on it
 */
router.get('/for-issue/:issueId', [auth(['VIEW_LINES']), requireDiagnosticRead, readOperationsLimiter], catchAsync(async (req, res) => {
  const issue = await issueFor(req.params.issueId);
  responsePatterns.success(res, { trees: await diagnosisService.offered(issue), diagnoses: issue.diagnoses }, 'Trees for the issue');
}));

/**
 * POST /api/diagnostic-trees/for-issue/:issueId/walk
 * Keep a walk of a tree with the issue: { tree, steps: [{ nodeId, answer? }], finished? }
 */
router.post('/for-issue/:issueId/walk', [auth(['VIEW_LINES', 'WORK_ON_ISSUES']), requireDiagnosticRead, writeOperationsLimiter], catchAsync(async (req, res) => {
  const issue = await issueFor(req.params.issueId);
  const diagnosis = await diagnosisService.walk(issue, req.body || {}, req.user);
  responsePatterns.success(res, { diagnosis, diagnoses: issue.diagnoses }, 'Walk kept');
}));

/**
 * POST /api/diagnostic-trees/draft
 * A draft tree from a problem's past fixes: { problemId, lineId? }
 */
router.post('/draft', [auth(), requireDiagnosticWrite, writeOperationsLimiter], catchAsync(async (req, res) => {
  const tree = await diagnosisService.draftFrom(req.body || {}, req.user);
  auditLog(req, { action: 'CREATE', category: 'system', entityType: 'DiagnosticTree', entityId: tree._id, entityName: tree.name, after: { draftedFrom: tree.draftedFrom } });
  responsePatterns.created(res, { tree }, 'Draft tree made');
}));

/**
 * GET /api/diagnostic-trees/:id
 * Get single tree with all nodes
 */
router.get('/:id', [
  auth(),
  requireDiagnosticRead,
  readOperationsLimiter,
  param('id').isMongoId().withMessage('Invalid tree ID')
], catchAsync(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw APIError.validation('Validation error', errors.array());
  }

  const tree = await DiagnosticTree.findById(req.params.id)
    .populate('linkedLines', 'name lineNumber')
    .populate('createdBy', 'name')
    .populate('updatedBy', 'name');

  if (!tree) {
    throw APIError.notFound('Diagnostic tree not found');
  }

  responsePatterns.success(res, { tree }, 'Diagnostic tree retrieved');
}));

/**
 * POST /api/diagnostic-trees
 * Create a new diagnostic tree
 */
router.post('/', [
  auth(),
  requireDiagnosticWrite,
  writeOperationsLimiter,
  ...treeValidation
], catchAsync(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw APIError.validation('Validation error', errors.array());
  }

  const { name, key, description, triggerKeywords, linkedLines } = req.body;

  // Check for duplicate key
  const existing = await DiagnosticTree.findOne({ key });
  if (existing) {
    throw APIError.conflict(`Diagnostic tree with key "${key}" already exists`);
  }

  const tree = await DiagnosticTree.create({
    name,
    key,
    description: description || '',
    triggerKeywords: triggerKeywords || [],
    linkedLines: linkedLines || [],
    nodes: [],
    createdBy: req.user.id,
    updatedBy: req.user.id
  });

  // Populate for response
  await tree.populate('linkedLines', 'name lineNumber');
  await tree.populate('createdBy', 'name');

  logger.info('Diagnostic tree created', {
    userId: req.user.id,
    treeId: tree._id,
    key: tree.key
  });

  responsePatterns.created(res, { tree }, 'Diagnostic tree created');
}));

/**
 * PUT /api/diagnostic-trees/:id
 * Update tree metadata (not nodes)
 */
router.put('/:id', [
  auth(),
  requireDiagnosticWrite,
  writeOperationsLimiter,
  param('id').isMongoId().withMessage('Invalid tree ID'),
  ...treeUpdateValidation
], catchAsync(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw APIError.validation('Validation error', errors.array());
  }

  const tree = await DiagnosticTree.findById(req.params.id);
  if (!tree) {
    throw APIError.notFound('Diagnostic tree not found');
  }

  // Update allowed fields
  // (problems: what it is for; draft: false says a drafted tree is ready to be offered)
  const allowedFields = ['name', 'description', 'triggerKeywords', 'linkedLines', 'problems', 'draft'];
  allowedFields.forEach(field => {
    if (req.body[field] !== undefined) {
      tree[field] = req.body[field];
    }
  });
  tree.updatedBy = req.user.id;

  await tree.save();

  await tree.populate('linkedLines', 'name lineNumber');
  await tree.populate('createdBy', 'name');
  await tree.populate('updatedBy', 'name');

  logger.info('Diagnostic tree updated', {
    userId: req.user.id,
    treeId: tree._id,
    key: tree.key
  });

  responsePatterns.success(res, { tree }, 'Diagnostic tree updated');
}));

/**
 * DELETE /api/diagnostic-trees/:id
 * Soft-deletes the diagnostic tree, so history keeps it.
 */
router.delete('/:id', [
  auth(),
  requireDiagnosticWrite,
  writeOperationsLimiter,
  param('id').isMongoId().withMessage('Invalid tree ID')
], catchAsync(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw APIError.validation('Validation error', errors.array());
  }

  const tree = await DiagnosticTree.findById(req.params.id);
  if (!tree) {
    throw APIError.notFound('Diagnostic tree not found');
  }

  // Removed for good, so its key and name can be used again; the audit log keeps what it
  // was. (This called tree.softDelete(), which the model never had: every delete was a 500.)
  const beforeSnapshot = tree.toObject();
  await tree.deleteOne();

  auditLog(req, {
    action: 'DELETE',
    category: 'system',
    entityType: 'DiagnosticTree',
    entityId: tree._id,
    entityName: tree.name,
    before: beforeSnapshot,
    after: null
  });

  logger.info('Diagnostic tree deleted', {
    userId: req.user.id,
    treeId: tree._id,
    key: tree.key
  });

  responsePatterns.success(res, null, 'Diagnostic tree deleted');
}));

// ============= NODE-LEVEL ROUTES =============

/**
 * POST /api/diagnostic-trees/:id/nodes
 * Add a node to the tree
 */
router.post('/:id/nodes', [
  auth(),
  requireDiagnosticWrite,
  writeOperationsLimiter,
  param('id').isMongoId().withMessage('Invalid tree ID'),
  ...nodeValidation
], catchAsync(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw APIError.validation('Validation error', errors.array());
  }

  const tree = await DiagnosticTree.findById(req.params.id);
  if (!tree) {
    throw APIError.notFound('Diagnostic tree not found');
  }

  const { nodeId, parentId, nodeType, label, options, notes, order } = req.body;

  // Verify nodeId is unique within this tree
  const existingNode = tree.nodes.find(n => n.nodeId === nodeId);
  if (existingNode) {
    throw APIError.conflict(`Node with nodeId "${nodeId}" already exists in this tree`);
  }

  // Verify parentId exists if specified
  if (parentId) {
    const parentNode = tree.nodes.find(n => n.nodeId === parentId);
    if (!parentNode) {
      throw APIError.notFound(`Parent node "${parentId}" not found in this tree`);
    }
  }

  tree.nodes.push({
    nodeId,
    parentId: parentId || null,
    nodeType,
    label,
    options: options || [],
    notes: notes || '',
    order: order || 0
  });
  tree.updatedBy = req.user.id;

  await tree.save();

  await tree.populate('linkedLines', 'name lineNumber');

  logger.info('Diagnostic tree node added', {
    userId: req.user.id,
    treeId: tree._id,
    nodeId
  });

  responsePatterns.success(res, { tree }, 'Node added');
}));

// Before '/:id/nodes/:nodeId', which would otherwise take "reorder" for a node id
/**
 * PUT /api/diagnostic-trees/:id/nodes/reorder
 * Bulk reorder nodes (update order values)
 */
router.put('/:id/nodes/reorder', [
  auth(),
  requireDiagnosticWrite,
  writeOperationsLimiter,
  param('id').isMongoId().withMessage('Invalid tree ID'),
  body('updates')
    .isArray({ min: 1 }).withMessage('updates must be a non-empty array'),
  body('updates.*.nodeId')
    .notEmpty().withMessage('Each update must have a nodeId'),
  body('updates.*.order')
    .isInt({ min: 0 }).withMessage('Each update must have a non-negative order')
], catchAsync(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw APIError.validation('Validation error', errors.array());
  }

  const tree = await DiagnosticTree.findById(req.params.id);
  if (!tree) {
    throw APIError.notFound('Diagnostic tree not found');
  }

  const { updates } = req.body;
  let updated = 0;

  updates.forEach(({ nodeId, order }) => {
    const node = tree.nodes.find(n => n.nodeId === nodeId);
    if (node) {
      node.order = order;
      updated++;
    }
  });

  tree.updatedBy = req.user.id;
  await tree.save();

  await tree.populate('linkedLines', 'name lineNumber');

  logger.info('Diagnostic tree nodes reordered', {
    userId: req.user.id,
    treeId: tree._id,
    updatedCount: updated
  });

  responsePatterns.success(res, { tree, updatedCount: updated }, `Reordered ${updated} node(s)`);
}));

/**
 * PUT /api/diagnostic-trees/:id/nodes/:nodeId
 * Update a node
 */
router.put('/:id/nodes/:nodeId', [
  auth(),
  requireDiagnosticWrite,
  writeOperationsLimiter,
  param('id').isMongoId().withMessage('Invalid tree ID'),
  param('nodeId').notEmpty().withMessage('nodeId is required'),
  ...nodeUpdateValidation
], catchAsync(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw APIError.validation('Validation error', errors.array());
  }

  const tree = await DiagnosticTree.findById(req.params.id);
  if (!tree) {
    throw APIError.notFound('Diagnostic tree not found');
  }

  const nodeIndex = tree.nodes.findIndex(n => n.nodeId === req.params.nodeId);
  if (nodeIndex === -1) {
    throw APIError.notFound('Node not found in this tree');
  }

  // Update allowed node fields
  const allowedFields = ['nodeType', 'label', 'options', 'notes', 'order', 'parentId'];
  allowedFields.forEach(field => {
    if (req.body[field] !== undefined) {
      tree.nodes[nodeIndex][field] = req.body[field];
    }
  });
  tree.updatedBy = req.user.id;

  await tree.save();

  await tree.populate('linkedLines', 'name lineNumber');

  logger.info('Diagnostic tree node updated', {
    userId: req.user.id,
    treeId: tree._id,
    nodeId: req.params.nodeId
  });

  responsePatterns.success(res, { tree }, 'Node updated');
}));

/**
 * DELETE /api/diagnostic-trees/:id/nodes/:nodeId
 * Remove a node and all its descendants
 */
router.delete('/:id/nodes/:nodeId', [
  auth(),
  requireDiagnosticWrite,
  writeOperationsLimiter,
  param('id').isMongoId().withMessage('Invalid tree ID'),
  param('nodeId').notEmpty().withMessage('nodeId is required')
], catchAsync(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw APIError.validation('Validation error', errors.array());
  }

  const tree = await DiagnosticTree.findById(req.params.id);
  if (!tree) {
    throw APIError.notFound('Diagnostic tree not found');
  }

  const nodeExists = tree.nodes.some(n => n.nodeId === req.params.nodeId);
  if (!nodeExists) {
    throw APIError.notFound('Node not found in this tree');
  }

  // Collect the node and all descendants (recursive)
  const toRemove = new Set();
  const collectDescendants = (parentId) => {
    toRemove.add(parentId);
    tree.nodes.forEach(n => {
      if (n.parentId === parentId && !toRemove.has(n.nodeId)) {
        collectDescendants(n.nodeId);
      }
    });
  };
  collectDescendants(req.params.nodeId);

  // Remove nodes
  tree.nodes = tree.nodes.filter(n => !toRemove.has(n.nodeId));

  // Clean up any options that reference removed nodes
  tree.nodes.forEach(n => {
    if (n.options && n.options.length > 0) {
      n.options = n.options.filter(opt => !toRemove.has(opt.targetNodeId));
    }
  });

  tree.updatedBy = req.user.id;
  await tree.save();

  await tree.populate('linkedLines', 'name lineNumber');

  logger.info('Diagnostic tree node(s) removed', {
    userId: req.user.id,
    treeId: tree._id,
    removedCount: toRemove.size
  });

  responsePatterns.success(res, { tree, removedCount: toRemove.size }, `Removed ${toRemove.size} node(s)`);
}));

module.exports = router;
