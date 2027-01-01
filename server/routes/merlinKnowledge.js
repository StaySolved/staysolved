// routes/merlinKnowledge.js
// CRUD routes for MerlinKnowledge — editable system prompt sections for Merlin AI.
// Also: knowledge document upload/management (PDFs processed through the same pipeline as asset docs).

const express = require('express');
const router = express.Router();
const multer = require('multer');
const { auth } = require('../middleware/auth');
const { readOperationsLimiter, writeOperationsLimiter } = require('../utils/rateLimitUtils');

const responsePatterns = require('../utils/responseHelper');
const { APIError, catchAsync } = require('../utils/APIError');
const { logger } = require('../utils/errorHandler');
const { auditLog } = require('../utils/auditLogger');
const MerlinKnowledge = require('../models/MerlinKnowledge');
const AssetDocument = require('../models/AssetDocument');
const knowledgeService = require('../services/knowledgeService');
const { createDocumentMulterConfig, processFileMetadata, deleteCloudinaryFile } = require('../utils/fileUtils');
const { KNOWLEDGE_CONFIG } = require('../config/aiChatConstants');
const { validationResult, body, param } = require('express-validator');
const { listFilter, setActive } = require('../services/optionLists');
const { tagsFromForm } = require('../utils/validationRules');

const upload = multer(createDocumentMulterConfig());

// ============= VALIDATION CHAINS =============

const knowledgeValidation = [
  body('key')
    .trim()
    .notEmpty().withMessage('Key is required')
    .matches(/^[a-z0-9_]+$/).withMessage('Key can only contain lowercase letters, numbers, and underscores')
    .isLength({ min: 2, max: 50 }).withMessage('Key must be between 2 and 50 characters'),
  body('title')
    .trim()
    .notEmpty().withMessage('Title is required')
    .isLength({ min: 1, max: 100 }).withMessage('Title must be between 1 and 100 characters'),
  body('content')
    .notEmpty().withMessage('Content is required')
    .isLength({ max: 10000 }).withMessage('Content cannot exceed 10000 characters'),
  body('category')
    .notEmpty().withMessage('Category is required')
    .isIn(['operations', 'organization', 'diagnostics', 'guidelines'])
    .withMessage('Category must be one of: operations, organization, diagnostics, guidelines'),
  body('includeFor')
    .optional()
    .isArray().withMessage('includeFor must be an array'),
  body('order')
    .optional()
    .isInt({ min: 0 }).withMessage('Order must be a non-negative integer')
];

const updateValidation = [
  body('title')
    .optional()
    .trim()
    .isLength({ min: 1, max: 100 }).withMessage('Title must be between 1 and 100 characters'),
  body('content')
    .optional()
    .isLength({ max: 10000 }).withMessage('Content cannot exceed 10000 characters'),
  body('category')
    .optional()
    .isIn(['operations', 'organization', 'diagnostics', 'guidelines'])
    .withMessage('Category must be one of: operations, organization, diagnostics, guidelines'),
  body('includeFor')
    .optional()
    .isArray().withMessage('includeFor must be an array'),
  body('isActive')
    .optional()
    .isBoolean().withMessage('isActive must be a boolean'),
  body('order')
    .optional()
    .isInt({ min: 0 }).withMessage('Order must be a non-negative integer')
];

// ============= ROUTES =============

/**
 * GET /api/ai/knowledge
 * List all knowledge entries, optionally grouped by category
 */
router.get('/', [
  auth(['ACCESS_AI_CHAT']),
  readOperationsLimiter
], catchAsync(async (req, res) => {
  const { activeOnly, grouped } = req.query;

  // Every entry that isn't deleted, switched off or not; activeOnly leaves the ones
  // Merlin reads
  const entries = await MerlinKnowledge.find(listFilter(activeOnly))
    .populate('lastEditedBy', 'name')
    .sort({ category: 1, order: 1, title: 1 });

  let responseData;
  if (grouped === 'true') {
    // Group by category for the settings panel
    const grouped = {};
    entries.forEach(entry => {
      if (!grouped[entry.category]) grouped[entry.category] = [];
      grouped[entry.category].push(entry);
    });
    responseData = { entries, grouped };
  } else {
    responseData = { entries };
  }

  logger.info('Merlin knowledge entries retrieved', {
    userId: req.user.id,
    count: entries.length
  });

  responsePatterns.success(res, responseData, 'Knowledge entries retrieved');
}));

// ============================================================================
// KNOWLEDGE DOCUMENTS — PDF/document uploads processed through the RAG pipeline
// Reuses the same processing pipeline as asset documents (extract → chunk → embed)
// IMPORTANT: These /documents routes must be defined BEFORE /:id to avoid conflicts
// ============================================================================

/**
 * GET /api/ai/knowledge/documents
 * List all knowledge-scope documents
 */
router.get('/documents', [
  auth(['ACCESS_AI_CHAT']),
  readOperationsLimiter
], catchAsync(async (req, res) => {
  const documents = await AssetDocument.find({
    scope: 'knowledge',
    deletedAt: null
  })
  .populate('uploadedBy', 'name')
  .sort({ createdAt: -1 });

  return responsePatterns.success(res, documents);
}));

/**
 * POST /api/ai/knowledge/documents
 * Upload a knowledge document (PDF, TXT, MD)
 */
router.post('/documents', [
  auth(['MANAGE_AI_CHAT']),
  writeOperationsLimiter,
  upload.single('document')
], catchAsync(async (req, res) => {
  // Check document limit
  const existingCount = await AssetDocument.countDocuments({
    scope: 'knowledge',
    deletedAt: null
  });
  if (existingCount >= KNOWLEDGE_CONFIG.MAX_KNOWLEDGE_DOCUMENTS) {
    throw APIError.validation(
      `Maximum ${KNOWLEDGE_CONFIG.MAX_KNOWLEDGE_DOCUMENTS} knowledge documents allowed`
    );
  }

  if (!req.file) throw APIError.validation('Document file is required');

  const fileMetadata = processFileMetadata(req.file);

  const document = await AssetDocument.create({
    asset: null,
    scope: 'knowledge',
    title: req.body.title || req.file.originalname,
    description: req.body.description || '',
    category: req.body.category || 'manual',
    file: fileMetadata,
    uploadedBy: req.user.id,
    tags: tagsFromForm(req.body.tags)
  });

  // Process document asynchronously (extract text → chunk → embed)
  setImmediate(async () => {
    try {
      await knowledgeService.processDocument(document._id);
    } catch (error) {
      logger.error('Background knowledge document processing failed', {
        documentId: document._id.toString(),
        error: error.message
      });
    }
  });

  const populated = await AssetDocument.findById(document._id)
    .populate('uploadedBy', 'name');

  auditLog(req, {
    action: 'CREATE',
    category: 'system',
    entityType: 'AssetDocument',
    entityId: document._id,
    entityName: document.title,
    after: { title: document.title, category: document.category, scope: 'knowledge' }
  });

  logger.info('Knowledge document uploaded', {
    userId: req.user.id,
    documentId: document._id.toString(),
    title: document.title
  });

  return responsePatterns.created(res, populated, 'Document uploaded. Processing will begin shortly.');
}));

/**
 * DELETE /api/ai/knowledge/documents/:id
 * Soft-delete a knowledge document + remove chunks + Cloudinary file
 */
router.delete('/documents/:id', [
  auth(['MANAGE_AI_CHAT']),
  writeOperationsLimiter,
  param('id').isMongoId()
], catchAsync(async (req, res) => {
  // The rules above were declared but never checked
  const inputErrors = validationResult(req);
  if (!inputErrors.isEmpty()) {
    throw APIError.validation('Validation error', inputErrors.array());
  }

  const document = await AssetDocument.findOne({
    _id: req.params.id,
    scope: 'knowledge',
    deletedAt: null
  });
  if (!document) throw APIError.notFound('Knowledge document not found');

  const beforeSnapshot = document.toObject();

  // Delete Cloudinary file
  if (document.file?.cloudinaryId) {
    await deleteCloudinaryFile(document.file.cloudinaryId, 'asset-document');
  }

  // Delete knowledge chunks
  await knowledgeService.deleteDocumentChunks(document._id);

  // Soft delete
  document.deletedAt = new Date();
  document.deletedBy = req.user.id;
  await document.save();

  auditLog(req, {
    action: 'DELETE',
    category: 'system',
    entityType: 'AssetDocument',
    entityId: document._id,
    entityName: beforeSnapshot.title,
    before: beforeSnapshot,
    after: null
  });

  logger.info('Knowledge document deleted', {
    userId: req.user.id,
    documentId: document._id.toString()
  });

  return responsePatterns.success(res, null, 'Knowledge document deleted successfully');
}));

/**
 * POST /api/ai/knowledge/documents/:id/reprocess
 * Re-trigger processing pipeline for a knowledge document
 */
router.post('/documents/:id/reprocess', [
  auth(['MANAGE_AI_CHAT']),
  writeOperationsLimiter,
  param('id').isMongoId()
], catchAsync(async (req, res) => {
  // The rules above were declared but never checked
  const inputErrors = validationResult(req);
  if (!inputErrors.isEmpty()) {
    throw APIError.validation('Validation error', inputErrors.array());
  }

  const document = await AssetDocument.findOne({
    _id: req.params.id,
    scope: 'knowledge',
    deletedAt: null
  });
  if (!document) throw APIError.notFound('Knowledge document not found');

  setImmediate(async () => {
    try {
      await knowledgeService.processDocument(document._id);
    } catch (error) {
      logger.error('Knowledge document reprocessing failed', {
        documentId: document._id.toString(),
        error: error.message
      });
    }
  });

  return responsePatterns.success(res, null, 'Document reprocessing started');
}));

/**
 * GET /api/ai/knowledge/documents/:id/status
 * Polling endpoint for processing progress
 */
router.get('/documents/:id/status', [
  auth(['ACCESS_AI_CHAT']),
  readOperationsLimiter,
  param('id').isMongoId()
], catchAsync(async (req, res) => {
  // The rules above were declared but never checked
  const inputErrors = validationResult(req);
  if (!inputErrors.isEmpty()) {
    throw APIError.validation('Validation error', inputErrors.array());
  }

  const document = await AssetDocument.findOne({
    _id: req.params.id,
    scope: 'knowledge',
    deletedAt: null
  }).select('processingStatus processingError processingProgress totalPages chunkCount extractedTextLength');

  if (!document) throw APIError.notFound('Knowledge document not found');

  return responsePatterns.success(res, document);
}));

// ============================================================================
// TEXT-BASED KNOWLEDGE ENTRY ROUTES (by ID)
// ============================================================================

/**
 * GET /api/ai/knowledge/:id
 * Get single entry
 */
router.get('/:id', [
  auth(['ACCESS_AI_CHAT']),
  readOperationsLimiter,
  param('id').isMongoId().withMessage('Invalid entry ID')
], catchAsync(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw APIError.validation('Validation error', errors.array());
  }

  const entry = await MerlinKnowledge.findById(req.params.id)
    .populate('lastEditedBy', 'name');

  if (!entry) {
    throw APIError.notFound('Knowledge entry not found');
  }

  responsePatterns.success(res, { entry }, 'Knowledge entry retrieved');
}));

/**
 * POST /api/ai/knowledge
 * Create a new knowledge entry
 */
router.post('/', [
  auth(['MANAGE_AI_CHAT']),
  writeOperationsLimiter,
  ...knowledgeValidation
], catchAsync(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw APIError.validation('Validation error', errors.array());
  }

  const { key, title, content, category, includeFor, order } = req.body;

  // Check for duplicate key
  const existing = await MerlinKnowledge.findOne({ key });
  if (existing) {
    throw APIError.conflict(`Knowledge entry with key "${key}" already exists`);
  }

  const entry = await MerlinKnowledge.create({
    key,
    title,
    content,
    category,
    includeFor: includeFor || [],
    order: order || 0,
    lastEditedBy: req.user.id
  });

  auditLog(req, {
    action: 'CREATE',
    category: 'system',
    entityType: 'MerlinKnowledge',
    entityId: entry._id,
    entityName: entry.title,
    after: { key: entry.key, title: entry.title, category: entry.category }
  });

  // Invalidate the AI service knowledge cache
  try {
    const aiService = require('../services/aiService');
    aiService.invalidateKnowledgeCache();
  } catch (e) { /* ignore if service not ready */ }

  logger.info('Merlin knowledge entry created', {
    userId: req.user.id,
    key: entry.key,
    category: entry.category
  });

  responsePatterns.success(res, { entry }, 'Knowledge entry created', 201);
}));

/**
 * PUT /api/ai/knowledge/:id
 * Update a knowledge entry
 */
router.put('/:id', [
  auth(['MANAGE_AI_CHAT']),
  writeOperationsLimiter,
  param('id').isMongoId().withMessage('Invalid entry ID'),
  ...updateValidation
], catchAsync(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw APIError.validation('Validation error', errors.array());
  }

  const entry = await MerlinKnowledge.findById(req.params.id);
  if (!entry) {
    throw APIError.notFound('Knowledge entry not found');
  }

  const beforeSnapshot = entry.toObject();

  // Update allowed fields
  const allowedFields = ['title', 'content', 'category', 'includeFor', 'order'];
  allowedFields.forEach(field => {
    if (req.body[field] !== undefined) {
      entry[field] = req.body[field];
    }
  });
  // Switched off, Merlin stops reading it; it stays in the list and can be switched on again
  setActive(entry, req.body.isActive, req.user.id);
  entry.lastEditedBy = req.user.id;

  await entry.save();

  auditLog(req, {
    action: 'UPDATE',
    category: 'system',
    entityType: 'MerlinKnowledge',
    entityId: entry._id,
    entityName: entry.title,
    before: beforeSnapshot,
    after: entry.toObject()
  });

  // Invalidate the AI service knowledge cache
  try {
    const aiService = require('../services/aiService');
    aiService.invalidateKnowledgeCache();
  } catch (e) { /* ignore if service not ready */ }

  logger.info('Merlin knowledge entry updated', {
    userId: req.user.id,
    key: entry.key,
    entryId: entry._id
  });

  responsePatterns.success(res, { entry }, 'Knowledge entry updated');
}));

/**
 * DELETE /api/ai/knowledge/:id
 * Soft delete a knowledge entry
 */
router.delete('/:id', [
  auth(['MANAGE_AI_CHAT']),
  writeOperationsLimiter,
  param('id').isMongoId().withMessage('Invalid entry ID')
], catchAsync(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw APIError.validation('Validation error', errors.array());
  }

  const entry = await MerlinKnowledge.findById(req.params.id);
  if (!entry) {
    throw APIError.notFound('Knowledge entry not found');
  }

  const beforeSnapshot = entry.toObject();

  entry.deletedAt = new Date();
  entry.deletedBy = req.user.id;
  entry.lastEditedBy = req.user.id;
  await entry.save();

  auditLog(req, {
    action: 'DELETE',
    category: 'system',
    entityType: 'MerlinKnowledge',
    entityId: entry._id,
    entityName: entry.title,
    before: beforeSnapshot,
    after: null
  });

  // Invalidate the AI service knowledge cache
  try {
    const aiService = require('../services/aiService');
    aiService.invalidateKnowledgeCache();
  } catch (e) { /* ignore if service not ready */ }

  logger.info('Merlin knowledge entry deleted', {
    userId: req.user.id,
    key: entry.key,
    entryId: entry._id
  });

  responsePatterns.success(res, { entry }, 'Knowledge entry deleted');
}));

/**
 * POST /api/ai/knowledge/seed
 * Seed default knowledge entries. Idempotent — uses upsert on key,
 * but only sets content on insert (won't overwrite user edits).
 */
router.post('/seed', [
  auth(['MANAGE_AI_CHAT']),
  writeOperationsLimiter
], catchAsync(async (req, res) => {
  const defaultEntries = require('../seeds/merlinKnowledge');

  const results = { created: 0, skipped: 0, entries: [] };

  for (const entry of defaultEntries) {
    const existing = await MerlinKnowledge.findOne({ key: entry.key });
    if (existing) {
      results.skipped++;
      results.entries.push({ key: entry.key, status: 'skipped (already exists)' });
    } else {
      const created = await MerlinKnowledge.create({
        ...entry,
        lastEditedBy: req.user.id
      });
      results.created++;
      results.entries.push({ key: created.key, status: 'created' });

      auditLog(req, {
        action: 'CREATE',
        category: 'system',
        entityType: 'MerlinKnowledge',
        entityId: created._id,
        entityName: created.title,
        after: { key: created.key, title: created.title, category: created.category, source: 'seed' }
      });
    }
  }

  // Invalidate the AI service knowledge cache
  try {
    const aiService = require('../services/aiService');
    aiService.invalidateKnowledgeCache();
  } catch (e) { /* ignore if service not ready */ }

  logger.info('Merlin knowledge seeded', {
    userId: req.user.id,
    created: results.created,
    skipped: results.skipped
  });

  responsePatterns.success(res, results, `Seeded ${results.created} entries (${results.skipped} skipped)`);
}));

module.exports = router;
