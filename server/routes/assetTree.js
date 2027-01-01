// server/routes/assetTree.js
// CRUD routes for the Asset Tree hierarchy

const express = require('express');
const router = express.Router();
const { body, param, query, validationResult } = require('express-validator');
const { namesRule } = require('../utils/namesRule');
const { auth, authAny } = require('../middleware/auth');
const { readOperationsLimiter, writeOperationsLimiter } = require('../utils/rateLimitUtils');
const responsePatterns = require('../utils/responseHelper');
const { APIError, catchAsync } = require('../utils/APIError');
const { logger } = require('../utils/errorHandler');
const Asset = require('../models/Asset');
const AssetType = require('../models/AssetType');
const Line = require('../models/Line');
const Tooling = require('../models/Tooling');
const Product = require('../models/Product');
const PLCGateway = require('../models/PLCGateway');
const { updateDescendantPaths } = require('../models/shared/assetSchemaUtils');
const treeService = require('../services/treeService');
const fieldService = require('../services/fieldService');
const { auditLog } = require('../utils/auditLogger');
const { validateRequest } = require('../utils/assetCrudHelpers');
const { ASSET_ROLE } = require('../constants/statusEnums');
const { searchRegex } = require('../utils/textSearch');

// Apply rate limiting
router.use(readOperationsLimiter);

// ==================== VALIDATION CHAINS ====================
const createAssetValidation = [
  body('name').trim().isLength({ min: 1, max: 100 }).withMessage('Name must be 1-100 characters'),
  body('key').trim().isLowercase().matches(/^[a-z0-9_]+$/).withMessage('Key must be lowercase letters, numbers, and underscores only'),
  body('assetType').isMongoId().withMessage('Valid asset type ID is required'),
  body('parent').optional({ nullable: true }).isMongoId().withMessage('Invalid parent ID'),
  body('description').optional().trim().isLength({ max: 500 }).withMessage('Description cannot exceed 500 characters'),
  body('purdueLevel').optional({ nullable: true }).isInt({ min: 0, max: 5 }),
  body('securityZone').optional().trim().isLength({ max: 50 }),
  body('criticality').optional({ nullable: true }).isIn(['critical', 'high', 'medium', 'low']),
  body('linkedPLCGateway').optional({ nullable: true }).isMongoId(),
  body('notes').optional().trim().isLength({ max: 1000 }),
  body('tags').optional().isArray(),
  // answers: { [field key]: value } to its type's own fields, checked by fieldService
  body('answers').optional()
];

const updateAssetValidation = [
  param('id').isMongoId().withMessage('Invalid asset ID'),
  body('name').optional().trim().isLength({ min: 1, max: 100 }),
  body('description').optional().trim().isLength({ max: 500 }),
  body('purdueLevel').optional({ nullable: true }).isInt({ min: 0, max: 5 }),
  body('securityZone').optional({ nullable: true }).trim().isLength({ max: 50 }),
  body('criticality').optional({ nullable: true }).isIn(['critical', 'high', 'medium', 'low']),
  body('linkedPLCGateway').optional({ nullable: true }).isMongoId(),
  body('notes').optional({ nullable: true }).trim().isLength({ max: 1000 }),
  body('tags').optional().isArray(),
  body('answers').optional(),
  body('parent').optional({ nullable: true }).isMongoId(),
  body('icon').optional({ nullable: true }).trim(),
  body('order').optional().isInt({ min: 0 })
];

const moveAssetValidation = [
  param('id').isMongoId().withMessage('Invalid asset ID'),
  body('newParent').optional({ nullable: true }).isMongoId().withMessage('Invalid parent ID')
];

// ==================== HELPER FUNCTIONS ====================

/**
 * Validates linked entity references exist.
 */
async function validateLinkedEntities(data) {
  const checks = [];

  if (data.linkedPLCGateway) {
    checks.push(
      PLCGateway.findById(data.linkedPLCGateway).then(g => {
        if (!g) throw APIError.badRequest('Linked PLC gateway not found');
      })
    );
  }

  await Promise.all(checks);
}

// ==================== ROUTES ====================

// GET /tree — Full asset tree
router.get('/tree',
  authAny(['VIEW_ASSET_TREE', 'MANAGE_ASSET_TREE', 'MANAGE_ASSET_TYPES']),
  catchAsync(async (req, res) => {
    const options = {};
    if (req.query.assetType) options.assetType = req.query.assetType;
    if (req.query.purdueLevel !== undefined) options.purdueLevel = parseInt(req.query.purdueLevel);

    const tree = await Asset.buildTree(options);

    logger.info('Asset tree retrieved', {
      userId: req.user.id,
      nodeCount: tree.length
    });

    responsePatterns.success(res, { tree }, 'Asset tree retrieved successfully');
  })
);

// GET /stats — Asset statistics summary
router.get('/stats',
  authAny(['VIEW_ASSET_TREE', 'MANAGE_ASSET_TREE']),
  catchAsync(async (req, res) => {
    const stats = await Asset.getStatsSummary();

    // Enhance byType with asset type names
    if (stats.byType && stats.byType.length > 0) {
      const typeIds = stats.byType.map(t => t._id);
      const types = await AssetType.find({ _id: { $in: typeIds } }).select('name key icon color').lean();
      const typeMap = new Map(types.map(t => [t._id.toString(), t]));

      stats.byType = stats.byType.map(item => ({
        ...item,
        assetType: typeMap.get(item._id.toString()) || null
      }));
    }

    responsePatterns.success(res, stats, 'Asset statistics retrieved');
  })
);

// GET / — Flat list with filters and pagination
router.get('/',
  authAny(['VIEW_ASSET_TREE', 'MANAGE_ASSET_TREE']),
  [
    query('page').optional({ checkFalsy: true }).isInt({ min: 1 }),
    // (the asset pickers ask for the whole tree, 500 at most)
  query('limit').optional({ checkFalsy: true }).isInt({ min: 1, max: 500 }),
    query('search').optional({ checkFalsy: true }).trim(),
    query('assetType').optional({ checkFalsy: true }).isMongoId(),
    query('purdueLevel').optional({ checkFalsy: true }).isInt({ min: 0, max: 5 }),
    query('criticality').optional({ checkFalsy: true }).isIn(['critical', 'high', 'medium', 'low']),
    query('parentId').optional({ checkFalsy: true }).isMongoId(),
    query('retired').optional({ checkFalsy: true }).isIn(['include'])
  ],
  catchAsync(async (req, res) => {
    // The rules above were declared but never checked
    const inputErrors = validationResult(req);
    if (!inputErrors.isEmpty()) {
      throw APIError.validation('Validation error', inputErrors.array());
    }

    const { page = 1, limit = 50, search, assetType, purdueLevel, criticality, parentId } = req.query;
    const skip = (parseInt(page) - 1) * parseInt(limit);

    // The lists people pick from leave retired nodes out; ?retired=include asks for them too
    const filter = { deletedAt: null, ...(req.query.retired !== 'include' && { switchedOffAt: null }) };

    if (search) {
      filter.$or = [
        { name: searchRegex(search) },
        { key: searchRegex(search) },
        { description: searchRegex(search) }
      ];
    }
    if (assetType) filter.assetType = assetType;
    if (purdueLevel !== undefined) filter.purdueLevel = parseInt(purdueLevel);
    if (criticality) filter.criticality = criticality;
    if (parentId) filter.parents = parentId;

    const [assets, total] = await Promise.all([
      Asset.find(filter)
        .populate('assetType', 'name key icon color category')
        .populate('parents', 'name key')
        .sort('path name')
        .skip(skip)
        .limit(parseInt(limit))
        .lean(),
      Asset.countDocuments(filter)
    ]);

    responsePatterns.success(res, {
      assets,
      pagination: {
        page: parseInt(page),
        limit: parseInt(limit),
        total,
        pages: Math.ceil(total / parseInt(limit))
      }
    }, 'Assets retrieved successfully');
  })
);

// GET /:id — Get single asset with full population
router.get('/:id',
  authAny(['VIEW_ASSET_TREE', 'MANAGE_ASSET_TREE']),
  [param('id').isMongoId().withMessage('Invalid asset ID'), validateRequest],
  catchAsync(async (req, res) => {
    const asset = await Asset.findById(req.params.id)
      .populate('assetType')
      .populate('parents', 'name key path assetType')
      .populate('away.status', 'name names')
      .populate('linkedPLCGateway', 'name endpoint status.isConnected')
      .populate('createdBy', 'name')
      .populate('lastModifiedBy', 'name');

    if (!asset || asset.deletedAt) {
      throw APIError.notFound('Asset not found');
    }

    responsePatterns.success(res, asset, 'Asset retrieved successfully');
  })
);

// GET /:id/children — Get direct children of an asset
router.get('/:id/children',
  authAny(['VIEW_ASSET_TREE', 'MANAGE_ASSET_TREE']),
  [param('id').isMongoId().withMessage('Invalid asset ID'), validateRequest],
  catchAsync(async (req, res) => {
    const asset = await Asset.findById(req.params.id);
    if (!asset || asset.deletedAt) {
      throw APIError.notFound('Asset not found');
    }

    const children = await Asset.find({
      parents: asset._id,
      deletedAt: null
    })
      .populate('assetType', 'name key icon color')
      .sort('order name')
      .lean();

    responsePatterns.success(res, { children }, 'Asset children retrieved successfully');
  })
);

// GET /:id/descendants — Get all descendants of an asset
router.get('/:id/descendants',
  authAny(['VIEW_ASSET_TREE', 'MANAGE_ASSET_TREE']),
  [param('id').isMongoId().withMessage('Invalid asset ID'), validateRequest],
  catchAsync(async (req, res) => {
    const asset = await Asset.findById(req.params.id);
    if (!asset || asset.deletedAt) {
      throw APIError.notFound('Asset not found');
    }

    const descendants = await asset.getDescendants();

    // Populate type info for descendants
    await Asset.populate(descendants, { path: 'assetType', select: 'name key icon color' });

    responsePatterns.success(res, { descendants }, 'Asset descendants retrieved successfully');
  })
);

// POST / — Create new asset
router.post('/', [
  writeOperationsLimiter,
  auth(['MANAGE_ASSET_TREE']),
  ...createAssetValidation,
  namesRule,
  validateRequest
], catchAsync(async (req, res) => {
  const {
    name, key, assetType: assetTypeId, parent, description,
    purdueLevel, securityZone, criticality,
    linkedPLCGateway,
    answers, tags, location, notes, icon, order
  } = req.body;

  // 1. Validate asset type exists and is active
  const assetType = await AssetType.findById(assetTypeId);
  if (!assetType || assetType.deletedAt) {
    throw APIError.badRequest('Asset type not found or inactive');
  }

  // 2. Check unique key
  const existingKey = await Asset.findOne({ key });
  if (existingKey) {
    throw APIError.conflict(`Asset with key '${key}' already exists`);
  }

  // 3. Validate parent allows this child type
  await treeService.refuseIfNotAllowedUnder(parent, assetType);

  // 4. Validate linked entities exist
  await validateLinkedEntities({ linkedPLCGateway });

  // 5. Auto-compute Purdue level from type default if not set
  const effectivePurdueLevel = purdueLevel !== undefined && purdueLevel !== null
    ? purdueLevel
    : assetType.defaultPurdueLevel;

  // 6. Create the node. A line is made as a line (models/Line.js) and a tooling as a
  // tooling (models/Tooling.js): one of a name
  if (assetType.role === ASSET_ROLE.LINE && await Line.exists({ name })) {
    throw APIError.conflict(`There is already a line called '${name}'`);
  }
  if (assetType.role === ASSET_ROLE.TOOLING && await Tooling.exists({ name })) {
    throw APIError.conflict(`There is already a tooling called '${name}'`);
  }
  // A tooling made right under a line is in that line, and fits it
  const inLine = assetType.role === ASSET_ROLE.TOOLING && parent && await Line.exists({ _id: parent });
  const asset = await Asset.forRole(assetType.role).create({
    name,
    // Names in other languages, validated by namesRule
    ...(req.body.names && { names: Object.fromEntries(Object.entries(req.body.names).filter(([, n]) => n && n.trim()).map(([c, n]) => [c, n.trim()])) }),
    key,
    assetType: assetTypeId,
    parents: parent ? [parent] : [],
    ...(inLine && { associatedLines: [parent] }),
    description,
    purdueLevel: effectivePurdueLevel,
    securityZone,
    criticality: criticality || null,
    linkedPLCGateway: linkedPLCGateway || null,
    answers: await fieldService.answersFrom(assetType.fields, answers, { by: req.user.id, partial: answers === undefined }),
    tags: tags || [],
    location: location || {},
    notes,
    icon,
    order: order || 0,
    createdBy: req.user.id
  });

  // Populate for response
  await asset.populate('assetType', 'name key icon color category');

  logger.info('Asset created', {
    userId: req.user.id,
    assetId: asset._id,
    key: asset.key,
    type: assetType.key,
    parent: parent || 'root'
  });

  responsePatterns.created(res, asset, 'Asset created successfully');
}));

// PUT /:id — Update asset
router.put('/:id', [
  writeOperationsLimiter,
  auth(['MANAGE_ASSET_TREE']),
  ...updateAssetValidation,
  namesRule,
  validateRequest
], catchAsync(async (req, res) => {
  const asset = await Asset.findById(req.params.id);
  if (!asset || asset.deletedAt) {
    throw APIError.notFound('Asset not found');
  }

  const {
    name, description, purdueLevel, securityZone, criticality,
    linkedPLCGateway,
    answers, tags, location, notes, icon, order, parent
  } = req.body;

  // If primary parent is changing, validate the move
  let primaryParentChanged = false;
  if (parent !== undefined) {
    const currentPrimary = asset.parents?.[0]?.toString() || null;
    if (String(parent || null) !== String(currentPrimary)) {
      await treeService.refuseBadMove(asset, parent);

      // Replace primary parent, keep additional parents
      const otherParents = asset.parents?.slice(1) || [];
      asset.parents = parent ? [parent, ...otherParents] : [...otherParents];
      primaryParentChanged = true;
    }
  }

  // Validate linked entities if changing
  await validateLinkedEntities({
    linkedPLCGateway: linkedPLCGateway !== undefined ? linkedPLCGateway : undefined
  });

  // Update fields
  if (name !== undefined) asset.name = name;
  if (description !== undefined) asset.description = description;
  if (purdueLevel !== undefined) asset.purdueLevel = purdueLevel;
  if (securityZone !== undefined) asset.securityZone = securityZone;
  if (criticality !== undefined) asset.criticality = criticality;
  if (linkedPLCGateway !== undefined) asset.linkedPLCGateway = linkedPLCGateway || null;
  if (answers !== undefined) {
    const type = await AssetType.findById(asset.assetType).select('fields').lean();
    asset.answers = await fieldService.answersFrom(type?.fields || [], answers, { was: asset.toObject().answers, by: req.user.id });
  }
  if (tags !== undefined) asset.tags = tags;
  if (location !== undefined) asset.location = location;
  if (notes !== undefined) asset.notes = notes;
  if (icon !== undefined) asset.icon = icon;
  if (order !== undefined) asset.order = order;

  asset.lastModifiedBy = req.user.id;
  asset.setNames(req.body.names);
  await asset.save();

  // If primary parent changed, update all descendant paths
  if (primaryParentChanged) {
    await updateDescendantPaths(asset);
  }

  await asset.populate('assetType', 'name key icon color category');

  logger.info('Asset updated', {
    userId: req.user.id,
    assetId: asset._id,
    key: asset.key
  });

  responsePatterns.success(res, asset, 'Asset updated successfully');
}));

// DELETE /:id — Soft delete asset; only cascade to children with no other parents
router.delete('/:id',
  auth(['MANAGE_ASSET_TREE']),
  [param('id').isMongoId().withMessage('Invalid asset ID'), validateRequest],
  catchAsync(async (req, res) => {
    const asset = await Asset.findById(req.params.id);
    if (!asset || asset.deletedAt) {
      throw APIError.notFound('Asset not found');
    }

    // A line that is still set up is not deleted, and what the plant's history names is
    // retired, not deleted
    await treeService.refuseDeleteIfSetUp(asset);
    await treeService.refuseDeleteIfReported(asset);
    if (asset.role === ASSET_ROLE.TOOLING) {
      if (await Product.countDocuments({ associatedToolings: asset._id })) {
        throw APIError.conflict('Cannot delete tooling as it is associated with products');
      }
    } else {
      // The toolings in a line that is deleted come out of it; they are not deleted with it
      await treeService.takeOutToolingsUnder(asset, req.user.id);
    }

    const deletedIds = [];
    const survivedIds = [];

    // Recursively soft-delete assets, but only cascade to children
    // that have no remaining active parents (DAG-aware)
    async function cascadeDelete(assetId) {
      deletedIds.push(assetId);

      // Soft-delete this asset
      await Asset.updateOne(
        { _id: assetId },
        { deletedAt: new Date(), deletedBy: req.user.id, parents: [], lastModifiedBy: req.user.id }
      );

      // Find direct children that reference this asset as a parent
      const children = await Asset.find({
        parents: assetId,
        deletedAt: null
      });

      for (const child of children) {
        // Remove the deleted parent from this child
        await Asset.updateOne(
          { _id: child._id },
          { $pull: { parents: assetId } }
        );

        // Reload to check remaining parents
        const updated = await Asset.findById(child._id);
        const remainingParents = (updated.parents || []).filter(p => p != null);

        if (remainingParents.length === 0) {
          // No parents left — cascade delete
          await cascadeDelete(child._id);
        } else {
          // Still has other parents — recompute path from new primary parent
          survivedIds.push(child._id);
          await updated.save({ validateBeforeSave: false });
          await updateDescendantPaths(updated);
        }
      }
    }

    await cascadeDelete(asset._id);

    // Clean up any other active assets that referenced deleted assets as secondary parents
    if (deletedIds.length > 0) {
      await Asset.updateMany(
        { parents: { $in: deletedIds }, deletedAt: null },
        { $pull: { parents: { $in: deletedIds } } }
      );
    }

    const orphanedCount = deletedIds.length - 1;
    logger.info('Asset deleted', {
      userId: req.user.id,
      assetId: asset._id,
      key: asset.key,
      orphanedDescendantsDeleted: orphanedCount,
      survivedWithOtherParents: survivedIds.length
    });

    responsePatterns.success(res, {
      deletedAsset: asset._id,
      deletedCount: deletedIds.length,
      orphanedDescendantsDeleted: orphanedCount,
      survivedWithOtherParents: survivedIds.length
    }, `Asset deleted. ${orphanedCount} orphaned descendant(s) removed, ${survivedIds.length} survived under other parents.`);
  })
);

// POST /:id/link — Link an existing asset under this parent
router.post('/:id/link', [
  writeOperationsLimiter,
  auth(['MANAGE_ASSET_TREE']),
  param('id').isMongoId().withMessage('Invalid parent asset ID'),
  body('assetId').isMongoId().withMessage('Valid asset ID is required'),
  validateRequest
], catchAsync(async (req, res) => {
  const parentId = req.params.id;
  const { assetId } = req.body;

  // Can't link to self
  if (parentId === assetId) {
    throw APIError.badRequest('An asset cannot be linked to itself');
  }

  // Validate both assets exist and are active
  const [parentAsset, childAsset] = await Promise.all([
    Asset.findById(parentId).populate('assetType'),
    Asset.findById(assetId).populate('assetType')
  ]);

  if (!parentAsset || parentAsset.deletedAt) {
    throw APIError.notFound('Parent asset not found');
  }
  if (!childAsset || childAsset.deletedAt) {
    throw APIError.notFound('Asset to link not found');
  }

  // Prevent duplicate — check if already in parents array
  if (childAsset.parents && childAsset.parents.some(p => p.toString() === parentId)) {
    throw APIError.conflict('Asset is already assigned to this parent');
  }

  // Validate allowed child types
  await treeService.refuseIfNotAllowedUnder(parentId, childAsset.assetType);

  // Prevent circular: can't link an ancestor of the parent under itself
  if (parentAsset.ancestors && parentAsset.ancestors.some(a => a.toString() === assetId)) {
    throw APIError.badRequest('Cannot link an ancestor asset under its own descendant');
  }

  // Add to parents array
  await Asset.findByIdAndUpdate(assetId, {
    $addToSet: { parents: parentId }
  });

  logger.info('Asset linked', {
    userId: req.user.id,
    parentId,
    assetId,
    parentName: parentAsset.name,
    assetName: childAsset.name
  });

  responsePatterns.success(res, { parentId, assetId }, 'Asset linked successfully');
}));

// DELETE /:id/link/:assetId — Unlink an asset from this parent
router.delete('/:id/link/:assetId', [
  auth(['MANAGE_ASSET_TREE']),
  param('id').isMongoId().withMessage('Invalid parent asset ID'),
  param('assetId').isMongoId().withMessage('Invalid asset ID'),
  validateRequest
], catchAsync(async (req, res) => {
  const parentId = req.params.id;
  const { assetId } = req.params;

  const childAsset = await Asset.findById(assetId);
  if (!childAsset || childAsset.deletedAt) {
    throw APIError.notFound('Asset not found');
  }
  if (!childAsset.parents || !childAsset.parents.some(p => p.toString() === parentId)) {
    throw APIError.notFound('Asset is not assigned to this parent');
  }

  await Asset.findByIdAndUpdate(assetId, {
    $pull: { parents: parentId }
  });

  logger.info('Asset unlinked', {
    userId: req.user.id,
    parentId,
    assetId
  });

  responsePatterns.success(res, { parentId, assetId }, 'Asset unlinked successfully');
}));

// POST /:id/retire and /:id/bring-back — a retired node stays in the tree and in every record
// that names it, and is offered nowhere. What is under it goes and comes back with it.
const setRetired = retired => catchAsync(async (req, res) => {
  const asset = await Asset.findById(req.params.id);
  if (!asset) throw APIError.notFound('Asset not found');
  const was = Boolean(asset.switchedOffAt);
  const now = await treeService.setRetired(asset, retired, req.user.id);
  if (was !== retired) {
    auditLog(req, {
      action: 'UPDATE',
      category: 'asset',
      entityType: 'Asset',
      entityId: asset._id,
      entityName: asset.name,
      before: { retired: was },
      after: { retired }
    });
  }
  await now.populate('assetType', 'name key icon color category');
  responsePatterns.success(res, now, retired ? 'Asset retired' : 'Asset brought back');
});
const retireRules = [writeOperationsLimiter, auth(['MANAGE_ASSET_TREE']), param('id').isMongoId().withMessage('Invalid asset ID'), validateRequest];
router.post('/:id/retire', retireRules, setRetired(true));
router.post('/:id/bring-back', retireRules, setRetired(false));

// POST /:id/out and /:id/back — a thing that leaves its place (a motor out for rewind, a gauge
// at the lab): where it is (one of the plant's statuses), a note, the date it is due back.
// A tooling in a line comes out of the line by this; it is back by being put in a line.
router.post('/:id/out', [
  writeOperationsLimiter,
  auth(['MANAGE_ASSET_TREE']),
  param('id').isMongoId().withMessage('Invalid asset ID'),
  body('statusId').optional({ nullable: true }).isMongoId().withMessage('Invalid status'),
  body('note').optional({ nullable: true }).isString().withMessage('A note is text').trim().isLength({ max: 200 }).withMessage('A note is up to 200 characters'),
  body('dueBack').optional({ nullable: true }).isISO8601().withMessage('The date it is due back is a date'),
  validateRequest
], catchAsync(async (req, res) => {
  const asset = await Asset.findById(req.params.id);
  if (!asset) throw APIError.notFound('Asset not found');
  const before = { status: asset.away?.status ? String(asset.away.status) : null, note: asset.away?.note || '', dueBack: asset.away?.dueBack || null };
  await treeService.setAway(asset, { statusId: req.body.statusId, note: req.body.note, dueBack: req.body.dueBack }, req.user.id);
  auditLog(req, {
    action: 'UPDATE',
    category: 'asset',
    entityType: 'Asset',
    entityId: asset._id,
    entityName: asset.name,
    before,
    after: { status: asset.away.status ? String(asset.away.status) : null, note: asset.away.note, dueBack: asset.away.dueBack }
  });
  responsePatterns.success(res, asset, 'Marked as out');
}));

router.post('/:id/back', [
  writeOperationsLimiter,
  auth(['MANAGE_ASSET_TREE']),
  param('id').isMongoId().withMessage('Invalid asset ID'),
  validateRequest
], catchAsync(async (req, res) => {
  const asset = await Asset.findById(req.params.id);
  if (!asset) throw APIError.notFound('Asset not found');
  if (asset.role === ASSET_ROLE.TOOLING) {
    throw APIError.conflict('A tooling is back when it is put in a line', { reason: 'TOOLING_BACK_BY_INSTALL' });
  }
  const wasOut = Boolean(asset.away?.since);
  await treeService.clearAway(asset, req.user.id);
  if (wasOut) {
    auditLog(req, { action: 'UPDATE', category: 'asset', entityType: 'Asset', entityId: asset._id, entityName: asset.name, before: { out: true }, after: { out: false } });
  }
  responsePatterns.success(res, asset, 'Marked as back');
}));

// POST /import — nodes from a spreadsheet's rows (services/treeService.js says how a row is
// read). check: true only says what each row would do; nothing is saved.
const MAX_IMPORT_ROWS = 2000;
router.post('/import', [
  writeOperationsLimiter,
  auth(['MANAGE_ASSET_TREE']),
  body('rows').isArray({ min: 1, max: MAX_IMPORT_ROWS }).withMessage(`rows must hold 1 to ${MAX_IMPORT_ROWS} rows`),
  body('rows.*').isObject().withMessage('A row is an object'),
  ...['name', 'type', 'under', 'key', 'order', 'description'].map(column =>
    body(`rows.*.${column}`).optional({ nullable: true }).isString().withMessage(`${column} is text`).isLength({ max: 600 }).withMessage(`${column} is too long`)),
  body('check').optional().isBoolean().withMessage('check is true or false'),
  validateRequest
], catchAsync(async (req, res) => {
  const save = req.body.check !== true && req.body.check !== 'true';
  const rows = req.body.rows.map((row, i) => ({ ...row, line: Number.isInteger(row.line) ? row.line : i + 2 }));
  const result = await treeService.importRows(rows, { save, userId: req.user.id });

  if (save && result.added > 0) {
    auditLog(req, {
      action: 'CREATE',
      category: 'asset',
      entityType: 'Asset',
      entityName: 'Tree brought in from a file',
      after: { added: result.added, alreadyThere: result.same, refused: result.refused }
    });
  }
  logger.info(save ? 'Tree file brought in' : 'Tree file checked', { userId: req.user.id, rows: rows.length, add: result.add, same: result.same, refused: result.refused });
  responsePatterns.success(res, result, save ? 'File brought in' : 'File checked');
}));

// POST /:id/move — Move asset to a new parent
router.post('/:id/move', [
  writeOperationsLimiter,
  auth(['MANAGE_ASSET_TREE']),
  ...moveAssetValidation,
  validateRequest
], catchAsync(async (req, res) => {
  const asset = await Asset.findById(req.params.id).populate('assetType');
  if (!asset || asset.deletedAt) {
    throw APIError.notFound('Asset not found');
  }

  const { newParent } = req.body;

  // Under its new parent with everything beneath it (services/treeService.js has the rules)
  const oldParent = await treeService.moveNode(asset, newParent || null, req.user.id);
  if (oldParent === undefined) {
    return responsePatterns.success(res, asset, 'Asset is already under that parent');
  }

  await asset.populate('assetType', 'name key icon color category');

  logger.info('Asset moved', {
    userId: req.user.id,
    assetId: asset._id,
    key: asset.key,
    from: oldParent || 'root',
    to: newParent || 'root'
  });

  responsePatterns.success(res, asset, 'Asset moved successfully');
}));

module.exports = router;
