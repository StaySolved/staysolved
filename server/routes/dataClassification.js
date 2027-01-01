// routes/dataClassification.js — Information classification (security and records) Management
const express = require('express');
const router = express.Router();
const mongoose = require('mongoose');
const { auth } = require('../middleware/auth');
const { readOperationsLimiter, writeOperationsLimiter } = require('../utils/rateLimitUtils');
const responsePatterns = require('../utils/responseHelper');
const { APIError, catchAsync } = require('../utils/APIError');
const { param, body } = require('express-validator');
const { auditLog } = require('../utils/auditLogger');
const { emitSecurityEvent } = require('../utils/securityEventEmitter');
const { validateRequest } = require('../middleware/validateRequest');
const { CLASSIFICATION_LEVELS, CLASSIFIABLE_ENTITIES } = require('../config/classificationConfig');
const { searchRegex } = require('../utils/textSearch');

// GET /data-classification/summary — Aggregate classification counts per entity type
router.get('/summary', [
  readOperationsLimiter,
  auth(['VIEW_CLASSIFICATIONS'])
], catchAsync(async (req, res) => {
  const summary = {};

  for (const modelName of CLASSIFIABLE_ENTITIES) {
    const Model = mongoose.model(modelName);
    const pipeline = [
      { $match: { deletedAt: null } },
      { $group: { _id: '$classification', count: { $sum: 1 } } }
    ];
    const counts = await Model.aggregate(pipeline);

    const byLevel = {};
    let total = 0;
    for (const level of CLASSIFICATION_LEVELS) {
      const entry = counts.find(c => c._id === level);
      byLevel[level] = entry ? entry.count : 0;
      total += byLevel[level];
    }
    // Count docs with null/missing classification as 'internal'
    const nullEntry = counts.find(c => c._id === null || c._id === undefined);
    if (nullEntry) {
      byLevel.internal = (byLevel.internal || 0) + nullEntry.count;
      total += nullEntry.count;
    }
    summary[modelName] = { ...byLevel, total };
  }

  responsePatterns.success(res, { summary, levels: CLASSIFICATION_LEVELS }, 'Classification summary retrieved');
}));

// GET /data-classification/:entityType/list — List entities with classification data for management UI
router.get('/:entityType/list', [
  readOperationsLimiter,
  auth(['VIEW_CLASSIFICATIONS']),
  param('entityType').isIn(CLASSIFIABLE_ENTITIES),
  validateRequest
], catchAsync(async (req, res) => {
  const { entityType } = req.params;
  const { classification, search, page = 1, limit = 50 } = req.query;
  const Model = mongoose.model(entityType);

  const nameField = { Product: 'productName', AssetDocument: 'title' }[entityType] || 'name';

  const filter = { deletedAt: null };
  if (classification) filter.classification = classification;
  if (search) filter[nameField] = searchRegex(search);

  const skip = (parseInt(page) - 1) * parseInt(limit);
  const [entities, total] = await Promise.all([
    Model.find(filter)
      .select(`${nameField} classification classifiedBy classifiedAt`)
      .populate('classifiedBy', 'name')
      .sort({ [nameField]: 1 })
      .skip(skip)
      .limit(parseInt(limit))
      .lean(),
    Model.countDocuments(filter)
  ]);

  const items = entities.map(e => ({
    _id: e._id,
    name: e[nameField] || e.name || String(e._id),
    classification: e.classification || 'internal',
    classifiedBy: e.classifiedBy?.name || null,
    classifiedAt: e.classifiedAt || null
  }));

  responsePatterns.success(res, {
    entityType,
    items,
    pagination: { page: parseInt(page), pages: Math.ceil(total / parseInt(limit)), total }
  }, 'Entity list retrieved');
}));

// GET /data-classification/:entityType/:entityId — Get classification of a single entity
router.get('/:entityType/:entityId', [
  readOperationsLimiter,
  auth(['VIEW_CLASSIFICATIONS']),
  param('entityType').isIn(CLASSIFIABLE_ENTITIES),
  param('entityId').isMongoId(),
  validateRequest
], catchAsync(async (req, res) => {
  const { entityType, entityId } = req.params;
  const Model = mongoose.model(entityType);
  const doc = await Model.findById(entityId)
    .select('classification classifiedBy classifiedAt')
    .populate('classifiedBy', 'name email')
    .lean();

  if (!doc) throw APIError.notFound(`${entityType} not found`);

  responsePatterns.success(res, {
    entityType,
    entityId,
    classification: doc.classification || 'internal',
    classifiedBy: doc.classifiedBy || null,
    classifiedAt: doc.classifiedAt || null
  }, 'Classification retrieved');
}));

// PUT /data-classification/:entityType/:entityId — Set classification on a single entity
router.put('/:entityType/:entityId', [
  writeOperationsLimiter,
  auth(['MANAGE_CLASSIFICATIONS']),
  param('entityType').isIn(CLASSIFIABLE_ENTITIES),
  param('entityId').isMongoId(),
  body('classification').isIn(CLASSIFICATION_LEVELS),
  validateRequest
], catchAsync(async (req, res) => {
  const { entityType, entityId } = req.params;
  const { classification } = req.body;
  const Model = mongoose.model(entityType);

  const doc = await Model.findOne({ _id: entityId, deletedAt: null });
  if (!doc) throw APIError.notFound(`${entityType} not found`);

  const before = {
    classification: doc.classification || 'internal',
    classifiedBy: doc.classifiedBy,
    classifiedAt: doc.classifiedAt
  };

  doc.classification = classification;
  doc.classifiedBy = req.user.id;
  doc.classifiedAt = new Date();
  await doc.save();

  const entityName = doc.productName || doc.title || doc.name || entityId;

  auditLog(req, {
    action: 'UPDATE',
    category: 'compliance',
    entityType,
    entityId: doc._id,
    entityName,
    before,
    after: { classification, classifiedBy: req.user.id, classifiedAt: doc.classifiedAt }
  });

  emitSecurityEvent(req, {
    eventType: 'CONFIGURATION_CHANGE',
    severity: before.classification !== classification ? 'warning' : 'info',
    description: `Data classification changed: ${entityType} "${entityName}" from ${before.classification} to ${classification}`,
    entityType,
    entityId: doc._id,
    entityName,
    details: { from: before.classification, to: classification }
  });

  responsePatterns.success(res, {
    entityType,
    entityId,
    classification,
    classifiedBy: req.user.id,
    classifiedAt: doc.classifiedAt
  }, `Classification updated to ${classification}`);
}));

// POST /data-classification/bulk — Bulk-set classification on multiple entities
router.post('/bulk', [
  writeOperationsLimiter,
  auth(['MANAGE_CLASSIFICATIONS']),
  body('classification').isIn(CLASSIFICATION_LEVELS),
  body('entities').isArray({ min: 1, max: 100 }),
  body('entities.*.entityType').isIn(CLASSIFIABLE_ENTITIES),
  body('entities.*.entityId').isMongoId(),
  validateRequest
], catchAsync(async (req, res) => {
  const { classification, entities } = req.body;
  const results = [];

  for (const { entityType, entityId } of entities) {
    const Model = mongoose.model(entityType);
    const doc = await Model.findOne({ _id: entityId, deletedAt: null });
    if (!doc) {
      results.push({ entityType, entityId, status: 'not_found' });
      continue;
    }

    const beforeClassification = doc.classification || 'internal';
    doc.classification = classification;
    doc.classifiedBy = req.user.id;
    doc.classifiedAt = new Date();
    await doc.save();

    auditLog(req, {
      action: 'UPDATE',
      category: 'compliance',
      entityType,
      entityId: doc._id,
      entityName: doc.productName || doc.title || doc.name || entityId,
      before: { classification: beforeClassification },
      after: { classification }
    });

    results.push({ entityType, entityId, status: 'updated', from: beforeClassification, to: classification });
  }

  responsePatterns.success(res, { results, updated: results.filter(r => r.status === 'updated').length }, 'Bulk classification complete');
}));

module.exports = router;
