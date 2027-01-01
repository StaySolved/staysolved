// server/routes/assetTypes.js
// CRUD routes for configurable asset type definitions

const express = require('express');
const router = express.Router();
const { body, param } = require('express-validator');
const { auth, authAny } = require('../middleware/auth');
const { readOperationsLimiter, writeOperationsLimiter } = require('../utils/rateLimitUtils');
const responsePatterns = require('../utils/responseHelper');
const { APIError, catchAsync } = require('../utils/APIError');
const { validateRequest } = require('../utils/assetCrudHelpers');
const { logger } = require('../utils/errorHandler');
const { auditLog } = require('../utils/auditLogger');
const AssetType = require('../models/AssetType');
const Asset = require('../models/Asset');
const treeService = require('../services/treeService');
const { ASSET_ROLE } = require('../constants/statusEnums');
const { fieldsFrom, RECORD_TYPES } = require('../services/fieldService');

// Apply rate limiting
router.use(readOperationsLimiter);

// ==================== VALIDATION CHAINS ====================
const createAssetTypeValidation = [
  body('name').trim().isLength({ min: 1, max: 50 }).withMessage('Name must be 1-50 characters'),
  body('key').trim().isLowercase().matches(/^[a-z0-9_]+$/).withMessage('Key must be lowercase letters, numbers, and underscores only'),
  body('description').optional().trim().isLength({ max: 200 }).withMessage('Description cannot exceed 200 characters'),
  body('category').isIn(['infrastructure', 'control', 'field_device', 'network', 'production', 'tooling', 'other']).withMessage('Invalid category'),
  // What the app takes a node of this type for: a plant, an area, a line, a station, a tooling, or nothing in particular
  body('role').optional().isIn(ASSET_ROLE.values).withMessage('Invalid role'),
  body('icon').optional().trim(),
  body('color').optional().trim().matches(/^#[0-9a-fA-F]{6}$/).withMessage('Color must be a valid hex color'),
  body('defaultPurdueLevel').optional({ nullable: true }).isInt({ min: 0, max: 5 }).withMessage('Purdue level must be 0-5'),
  // The plant's own fields on a thing of this type: checked by fieldService.fieldsFrom
  body('allowedLinks').optional().isArray(),
  body('allowedLinks.*.linkType').optional().isIn(['tooling', 'plcGateway']),
  body('allowedChildTypes').optional().isArray(),
  body('fieldVisibility').optional().isObject(),
  body('fieldVisibility.criticality').optional().isBoolean(),
  body('fieldVisibility.purdueLevel').optional().isBoolean(),
  body('fieldVisibility.securityZone').optional().isBoolean(),
  body('fieldVisibility.location').optional().isBoolean()
];

const updateAssetTypeValidation = [
  param('id').isMongoId().withMessage('Invalid asset type ID'),
  body('name').optional().trim().isLength({ min: 1, max: 50 }).withMessage('Name must be 1-50 characters'),
  body('description').optional().trim().isLength({ max: 200 }).withMessage('Description cannot exceed 200 characters'),
  body('category').optional().isIn(['infrastructure', 'control', 'field_device', 'network', 'production', 'tooling', 'other']),
  body('role').optional().isIn(ASSET_ROLE.values).withMessage('Invalid role'),
  body('icon').optional().trim(),
  body('color').optional().trim().matches(/^#[0-9a-fA-F]{6}$/),
  body('defaultPurdueLevel').optional({ nullable: true }).isInt({ min: 0, max: 5 }),
  body('allowedLinks').optional().isArray(),
  body('allowedChildTypes').optional().isArray(),
  body('fieldVisibility').optional().isObject(),
  body('fieldVisibility.criticality').optional().isBoolean(),
  body('fieldVisibility.purdueLevel').optional().isBoolean(),
  body('fieldVisibility.securityZone').optional().isBoolean(),
  body('fieldVisibility.location').optional().isBoolean()
];

// ==================== ROUTES ====================

// GET / — List all active asset types
router.get('/',
  authAny(['VIEW_ASSET_TREE', 'MANAGE_ASSET_TREE', 'MANAGE_ASSET_TYPES']),
  catchAsync(async (req, res) => {
    const { category, grouped } = req.query;
    // A plant has the app's own types from the start
    await treeService.ensureTypes(req.user.id);

    if (grouped === 'true') {
      const groupedTypes = await AssetType.findByCategory();
      return responsePatterns.success(res, { assetTypes: groupedTypes }, 'Asset types retrieved (grouped)');
    }

    const query = { deletedAt: null };
    if (category) {
      query.category = category;
    }

    const assetTypes = await AssetType.find(query)
      .sort('category name')
      .lean();

    logger.info('Asset types retrieved', {
      userId: req.user.id,
      count: assetTypes.length
    });

    responsePatterns.success(res, { assetTypes }, 'Asset types retrieved successfully');
  })
);

// GET /:id — Get single asset type
router.get('/:id',
  authAny(['VIEW_ASSET_TREE', 'MANAGE_ASSET_TREE', 'MANAGE_ASSET_TYPES']),
  [param('id').isMongoId().withMessage('Invalid asset type ID'), validateRequest],
  catchAsync(async (req, res) => {
    const assetType = await AssetType.findById(req.params.id);
    if (!assetType || assetType.deletedAt) {
      throw APIError.notFound('Asset type not found');
    }

    responsePatterns.success(res, assetType, 'Asset type retrieved successfully');
  })
);

// POST / — Create new asset type
router.post('/', [
  writeOperationsLimiter,
  auth(['MANAGE_ASSET_TYPES']),
  ...createAssetTypeValidation,
  validateRequest
], catchAsync(async (req, res) => {
  const { name, key, description, category, role, icon, color, defaultPurdueLevel, fieldVisibility, fields, allowedLinks, allowedChildTypes } = req.body;

  // Check unique key
  const existing = await AssetType.findOne({ key });
  if (existing) {
    throw APIError.conflict(`Asset type with key '${key}' already exists`);
  }

  const assetType = await AssetType.create({
    name,
    key,
    description,
    category,
    ...(role && { role }),
    icon: icon || 'box',
    color: color || '#6b7280',
    defaultPurdueLevel: defaultPurdueLevel !== undefined ? defaultPurdueLevel : null,
    fieldVisibility: fieldVisibility || undefined,
    fields: fieldsFrom(fields || [], [], { types: RECORD_TYPES }),
    allowedLinks: allowedLinks || [],
    allowedChildTypes: allowedChildTypes || [],
    createdBy: req.user.id
  });

  logger.info('Asset type created', {
    userId: req.user.id,
    assetTypeId: assetType._id,
    key: assetType.key
  });

  responsePatterns.created(res, assetType, 'Asset type created successfully');
}));

// PUT /:id — Update asset type
router.put('/:id', [
  writeOperationsLimiter,
  auth(['MANAGE_ASSET_TYPES']),
  ...updateAssetTypeValidation,
  validateRequest
], catchAsync(async (req, res) => {
  const assetType = await AssetType.findById(req.params.id);
  if (!assetType || assetType.deletedAt) {
    throw APIError.notFound('Asset type not found');
  }

  const { name, key, description, category, role, icon, color, defaultPurdueLevel, fieldVisibility, fields, allowedLinks, allowedChildTypes } = req.body;

  // A type's role is what the app takes its nodes for (a line is on the board, a station is
  // on the report form), so it does not change once anything in the tree is of this type
  if (role !== undefined && role !== assetType.role) {
    const used = await Asset.countDocuments({ assetType: assetType._id });
    if (used > 0) {
      throw APIError.conflict(`${used} thing${used === 1 ? '' : 's'} in the tree ${used === 1 ? 'is' : 'are'} of this type, so its role stays. Make a new type with the role you want.`, { reason: 'TYPE_ROLE_IN_USE', count: used });
    }
    assetType.role = role;
  }

  // Check key uniqueness if changing
  if (key && key !== assetType.key) {
    const existingKey = await AssetType.findOne({ key, _id: { $ne: assetType._id } });
    if (existingKey) {
      throw APIError.conflict(`Asset type with key '${key}' already exists`);
    }
    assetType.key = key;
  }

  if (name !== undefined) assetType.name = name;
  if (description !== undefined) assetType.description = description;
  if (category !== undefined) assetType.category = category;
  if (icon !== undefined) assetType.icon = icon;
  if (color !== undefined) assetType.color = color;
  if (defaultPurdueLevel !== undefined) assetType.defaultPurdueLevel = defaultPurdueLevel;
  if (fieldVisibility !== undefined) assetType.fieldVisibility = fieldVisibility;
  if (fields !== undefined) assetType.fields = fieldsFrom(fields, assetType.toObject().fields, { types: RECORD_TYPES });
  if (allowedLinks !== undefined) assetType.allowedLinks = allowedLinks;
  if (allowedChildTypes !== undefined) assetType.allowedChildTypes = allowedChildTypes;

  assetType.lastModifiedBy = req.user.id;
  await assetType.save();

  logger.info('Asset type updated', {
    userId: req.user.id,
    assetTypeId: assetType._id,
    key: assetType.key
  });

  responsePatterns.success(res, assetType, 'Asset type updated successfully');
}));

// DELETE /:id — Soft delete asset type (never hard-deleted)
router.delete('/:id',
  auth(['MANAGE_ASSET_TYPES']),
  [param('id').isMongoId().withMessage('Invalid asset type ID'), validateRequest],
  catchAsync(async (req, res) => {
    const assetType = await AssetType.findById(req.params.id);
    if (!assetType || assetType.deletedAt) {
      throw APIError.notFound('Asset type not found');
    }

    // Check if any assets are using this type
    const assetCount = await Asset.countDocuments({ assetType: assetType._id, deletedAt: null });
    if (assetCount > 0) {
      throw APIError.conflict(`Cannot delete asset type '${assetType.name}' — ${assetCount} asset(s) are using it. Remove or reassign them first.`);
    }

    const beforeSnapshot = assetType.toObject();
    await assetType.softDelete(req.user.id);

    auditLog(req, {
      action: 'DELETE',
      category: 'asset',
      entityType: 'AssetType',
      entityId: assetType._id,
      entityName: assetType.name,
      before: beforeSnapshot,
      after: null
    });

    logger.info('Asset type deleted', {
      userId: req.user.id,
      assetTypeId: assetType._id,
      key: assetType.key
    });

    responsePatterns.success(res, null, 'Asset type deleted successfully');
  })
);

module.exports = router;
