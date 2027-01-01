// routes/toolingManagement.js
// Tooling: dies, moulds, fixtures, change parts. A tooling is a node of the plant's tree
// (models/Tooling.js). Where it sits says what is installed: put it in a line and it is in
// that line; take it out and it is out, with a status the plant names, a note and the date
// it is due back. Tooling is optional: a plant that swaps none never opens this page.
const express = require('express');
const router = express.Router();
const { validationChains } = require('../utils/validationRules');
const { auth, authAny } = require('../middleware/auth');
const { readOperationsLimiter, writeOperationsLimiter } = require('../utils/rateLimitUtils');
const responsePatterns = require('../utils/responseHelper');
const { APIError, catchAsync } = require('../utils/APIError');
const { logger } = require('../utils/errorHandler');
const { auditLog } = require('../utils/auditLogger');
const { body, param } = require('express-validator');
const { namesRule } = require('../utils/namesRule');
const { CLASSIFICATION_LEVELS } = require('../config/classificationConfig');

const Tooling = require('../models/Tooling');
const Line = require('../models/Line');
const Product = require('../models/Product');
const Asset = require('../models/Asset');
const AwayStatus = require('../models/AwayStatus');
const treeService = require('../services/treeService');
const { productsByTooling, isInLine } = require('../services/whatRuns');
const { namedListRoutes } = require('../utils/namedListRoutes');
const Stage = require('../models/Stage');

const {
  validateRequest,
  validateAssociatedEntities,
  buildSearchCriteria
} = require('../utils/assetCrudHelpers');

// Apply rate limiting
router.use(readOperationsLimiter);

const idRule = param('toolingId').isMongoId().withMessage('Invalid tooling ID');
const forAudit = tooling => ({ name: tooling.name, associatedLines: tooling.associatedLines });
const findTooling = async (id) => {
  const tooling = await Tooling.findById(id);
  if (!tooling) throw APIError.toolingNotFound('Tooling not found');
  return tooling;
};

// ==================== WHERE A TOOLING IS WHEN IT IS OUT ====================
// The plant's own statuses (on the rack, in repair, at a vendor). Before the routes that
// take a tooling's id. Removing one takes nothing with it: what was out with it is still
// out, with no status said.
namedListRoutes(router, {
  path: '/away-statuses',
  Model: AwayStatus,
  what: 'status',
  key: 'statuses',
  countKey: 'inUse',
  viewers: ['VIEW_TOOLING', 'MANAGE_TOOLING', 'VIEW_ASSET_TREE', 'MANAGE_ASSET_TREE'],
  managers: ['MANAGE_TOOLING'],
  read: userId => treeService.awayStatuses(userId),
  counts: async () => new Map((await Asset.aggregate([{ $match: { 'away.status': { $ne: null } } }, { $group: { _id: '$away.status', count: { $sum: 1 } } }]))
    .map(row => [String(row._id), row.count])),
  onRemove: async (status) => {
    const left = await Asset.updateMany({ 'away.status': status._id }, { $set: { 'away.status': null } });
    return { leftWithNoStatus: left.modifiedCount };
  }
});

// ==================== TOOLING ====================

// The toolings that fit a line, and which of them are in it now
router.get('/line/:lineId',
  authAny(['VIEW_TOOLING', 'MANAGE_TOOLING']),
  catchAsync(async (req, res) => {
    const { lineId } = req.params;

    // Validate line exists
    const line = await Line.findById(lineId);
    if (!line) {
      throw APIError.notFound('Line not found');
    }

    const toolings = (await Tooling.find({ associatedLines: lineId }).inUse().select('name names parents').sort({ name: 1 }).lean())
      .map(({ _id, name, names, parents }) => ({ _id, name, names, isInstalled: isInLine({ parents }, lineId) }));

    logger.info('Tooling retrieved for machine', {
      userId: req.user.id,
      lineId,
      toolingsCount: toolings.length
    });

    responsePatterns.success(res, {
      toolings,
      lineId,
      lineName: line.name
    }, 'Tooling retrieved successfully');
  }));

// Get all toolings: each with the lines it fits, the products made with it, and where it
// is now (the line it is in, or its status while it is out). Retired ones too, marked.
router.get('/',
  authAny(['VIEW_TOOLING', 'MANAGE_TOOLING']),
  catchAsync(async (req, res) => {
    const searchCriteria = await buildSearchCriteria(req.query, 'name', [
      { model: Line, nameField: 'name', associationField: 'associatedLines', queryParam: 'line' }
    ]);

    const toolings = await Tooling.find(searchCriteria)
      .sort({ createdAt: -1 })
      .select('name names associatedLines parents away stage switchedOffAt classification createdBy createdAt')
      .populate('associatedLines', 'name names')
      .populate('away.status', 'name names')
      .populate('stage', 'name names kind')
      .populate('createdBy', 'name')
      .lean();

    // Its products are a look-up (what goes with what is stored on the product), and the
    // line it is in is the node right above it, when that is a line
    const [products, above] = await Promise.all([
      productsByTooling(toolings.map(tooling => tooling._id)),
      Line.find({ _id: { $in: toolings.map(tooling => tooling.parents?.[0]).filter(Boolean) } }).select('name names').lean()
    ]);
    const lineOf = new Map(above.map(line => [String(line._id), line]));
    toolings.forEach((tooling) => {
      tooling.products = products[String(tooling._id)].map(({ _id, productName, names }) => ({ _id, productName, names }));
      tooling.installedIn = lineOf.get(String(tooling.parents?.[0] || '')) || null;
      delete tooling.parents;
    });

    const filtered = toolings;

    logger.info('Tooling retrieved successfully', {
      userId: req.user.id,
      totalResults: filtered.length
    });

    responsePatterns.success(res, {
      toolings: filtered,
      totalToolings: filtered.length,
      message: `${filtered.length} tooling items loaded`
    }, 'Tooling retrieved successfully');
}));

const toolingRules = [
  ...validationChains.createOrUpdateTooling,
  body('stage').optional({ nullable: true }).isMongoId().withMessage('Invalid stage'),
  body('classification').optional().isIn(CLASSIFICATION_LEVELS),
  namesRule,
  validateRequest
];

// Add a new tooling. It starts out of any line.
router.post('/', [writeOperationsLimiter, auth(['MANAGE_TOOLING']), ...toolingRules], catchAsync(async (req, res) => {
  const { name, associatedLines = [] } = req.body;

  if (await Tooling.exists({ name })) {
    throw APIError.conflict('Tooling already exists');
  }
  await validateAssociatedEntities(associatedLines, Line, 'line');
  if (req.body.stage && !(await Stage.exists({ _id: req.body.stage }))) throw APIError.validation('That stage was not found');

  const tooling = await treeService.createTooling({
    name,
    names: req.body.names,
    lineIds: associatedLines,
    stageId: req.body.stage || null,
    classification: req.body.classification,
    userId: req.user.id
  });

  logger.info('Tooling created successfully', {
    userId: req.user.id,
    toolingId: tooling._id,
    name: tooling.name
  });

  auditLog(req, {
    action: 'CREATE',
    category: 'asset',
    entityType: 'Tooling',
    entityId: tooling._id,
    entityName: tooling.name,
    after: forAudit(tooling)
  });

  responsePatterns.created(res, tooling, 'Tooling created successfully');
}));

// Update tooling details: its name and the lines it fits
router.put('/:toolingId', [writeOperationsLimiter, auth(['MANAGE_TOOLING']), idRule, ...toolingRules], catchAsync(async (req, res) => {
  const { name, associatedLines = [] } = req.body;
  const tooling = await findTooling(req.params.toolingId);

  // Snapshot before state for audit
  const before = forAudit(tooling);

  if (name !== tooling.name && await Tooling.exists({ name, _id: { $ne: tooling._id } })) {
    throw APIError.conflict('Tooling name already exists');
  }
  await validateAssociatedEntities(associatedLines, Line, 'line');
  // The line it is in stays among the lines it fits
  const installedIn = tooling.parents?.[0] && await Line.exists({ _id: tooling.parents[0] });
  const fits = installedIn && !associatedLines.some(id => String(id) === String(tooling.parents[0]))
    ? [...associatedLines, tooling.parents[0]]
    : associatedLines;

  tooling.name = name;
  tooling.associatedLines = fits;
  // Left out: the stage stays as it is
  if (req.body.stage !== undefined) {
    if (req.body.stage && !(await Stage.exists({ _id: req.body.stage }))) throw APIError.validation('That stage was not found');
    tooling.stage = req.body.stage || null;
  }
  if (req.body.classification) {
    tooling.classification = req.body.classification;
    tooling.classifiedBy = req.user.id;
    tooling.classifiedAt = new Date();
  }
  tooling.setNames(req.body.names);
  tooling.lastModifiedBy = req.user.id;
  await tooling.save();

  logger.info('Tooling updated successfully', {
    userId: req.user.id,
    toolingId: tooling._id,
    updatedFields: Object.keys(req.body)
  });

  auditLog(req, {
    action: 'UPDATE',
    category: 'asset',
    entityType: 'Tooling',
    entityId: tooling._id,
    entityName: tooling.name,
    before,
    after: forAudit(tooling)
  });

  responsePatterns.success(res, tooling, 'Tooling updated successfully');
}));

// Put a tooling in a line. What was said about where it was while out is cleared.
router.post('/:toolingId/install', [
  writeOperationsLimiter,
  auth(['MANAGE_TOOLING']),
  idRule,
  body('lineId').isMongoId().withMessage('Invalid line'),
  validateRequest
], catchAsync(async (req, res) => {
  const tooling = await findTooling(req.params.toolingId);
  const from = tooling.parents?.[0] ? String(tooling.parents[0]) : null;
  await treeService.installTooling(tooling, req.body.lineId, req.user.id);
  auditLog(req, {
    action: 'UPDATE',
    category: 'asset',
    entityType: 'Tooling',
    entityId: tooling._id,
    entityName: tooling.name,
    before: { in: from },
    after: { in: String(req.body.lineId) }
  });
  responsePatterns.success(res, tooling, 'Tooling installed');
}));

// Take a tooling out of its line, or say where one that is out is now
router.post('/:toolingId/take-out', [
  writeOperationsLimiter,
  auth(['MANAGE_TOOLING']),
  idRule,
  body('statusId').optional({ nullable: true }).isMongoId().withMessage('Invalid status'),
  body('note').optional({ nullable: true }).isString().withMessage('A note is text').trim().isLength({ max: 200 }).withMessage('A note is up to 200 characters'),
  body('dueBack').optional({ nullable: true }).isISO8601().withMessage('The date it is due back is a date'),
  validateRequest
], catchAsync(async (req, res) => {
  const tooling = await findTooling(req.params.toolingId);
  const from = tooling.parents?.[0] ? String(tooling.parents[0]) : null;
  const before = { in: from, status: tooling.away?.status ? String(tooling.away.status) : null };
  await treeService.setAway(tooling, { statusId: req.body.statusId, note: req.body.note, dueBack: req.body.dueBack }, req.user.id);
  auditLog(req, {
    action: 'UPDATE',
    category: 'asset',
    entityType: 'Tooling',
    entityId: tooling._id,
    entityName: tooling.name,
    before,
    after: { in: null, status: tooling.away.status ? String(tooling.away.status) : null, note: tooling.away.note, dueBack: tooling.away.dueBack }
  });
  responsePatterns.success(res, tooling, 'Tooling taken out');
}));

// Retire a tooling, or bring it back: off every list people pick from, kept in history
const setRetired = retired => catchAsync(async (req, res) => {
  const tooling = await findTooling(req.params.toolingId);
  const was = Boolean(tooling.switchedOffAt);
  const now = await treeService.setRetired(tooling, retired, req.user.id);
  if (was !== retired) {
    auditLog(req, { action: 'UPDATE', category: 'asset', entityType: 'Tooling', entityId: tooling._id, entityName: tooling.name, before: { retired: was }, after: { retired } });
  }
  responsePatterns.success(res, now, retired ? 'Tooling retired' : 'Tooling brought back');
});
const retireRules = [writeOperationsLimiter, auth(['MANAGE_TOOLING']), idRule, validateRequest];
router.post('/:toolingId/retire', retireRules, setRetired(true));
router.post('/:toolingId/bring-back', retireRules, setRetired(false));

// Delete a tooling (soft delete)
router.delete('/:toolingId',
  writeOperationsLimiter,
  auth(['MANAGE_TOOLING']),
  catchAsync(async (req, res) => {
    const tooling = await findTooling(req.params.toolingId);

    // Check if tooling is associated with any active products
    const associatedProductsCount = await Product.countDocuments({ associatedToolings: tooling._id, deletedAt: null });
    if (associatedProductsCount > 0) {
      throw APIError.conflict('Cannot delete tooling as it is associated with products');
    }
    // What the plant's history names is retired, not deleted
    await treeService.refuseDeleteIfReported(tooling);

    await tooling.softDelete(req.user.id);

    logger.info('Tooling deleted successfully', {
      userId: req.user.id,
      toolingId: tooling._id,
      name: tooling.name
    });

    auditLog(req, {
      action: 'DELETE',
      category: 'asset',
      entityType: 'Tooling',
      entityId: tooling._id,
      entityName: tooling.name,
      before: forAudit(tooling)
    });

    responsePatterns.success(res, null, 'Tooling deleted successfully');
}));

module.exports = router;
