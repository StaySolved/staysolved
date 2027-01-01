// server/routes/assetDocuments.js
// CRUD routes for asset-attached documents (manuals, specs, guides)

const express = require('express');
const router = express.Router();
const multer = require('multer');
const { param, body, validationResult } = require('express-validator');
const { CLASSIFICATION_LEVELS } = require('../config/classificationConfig');
const { auth } = require('../middleware/auth');
const { APIError, catchAsync } = require('../utils/APIError');
const responsePatterns = require('../utils/responseHelper');
const { createDocumentMulterConfig, processFileMetadata, deleteCloudinaryFile } = require('../utils/fileUtils');
const { readOperationsLimiter, writeOperationsLimiter } = require('../utils/rateLimitUtils');
const AssetDocument = require('../models/AssetDocument');
const Asset = require('../models/Asset');
const KnowledgeChunk = require('../models/KnowledgeChunk');
const knowledgeService = require('../services/knowledgeService');
const { KNOWLEDGE_CONFIG } = require('../config/aiChatConstants');
const { logger } = require('../utils/errorHandler');
const { auditLog } = require('../utils/auditLogger');
const { DEFAULT_PAGE_SIZE, DEFAULT_PAGE_SIZE_LARGE, MAX_PAGE_SIZE } = require('../constants/pagination');
const { searchRegex } = require('../utils/textSearch');
const { tagsFromForm } = require('../utils/validationRules');

const upload = multer(createDocumentMulterConfig());

// ==================== GET /documents/all ====================
// List ALL documents with optional filtering and pagination
router.get('/documents/all',
  readOperationsLimiter,
  auth(['VIEW_ASSET_TREE', 'VIEW_DOCUMENTS']),
  catchAsync(async (req, res) => {
    const { category, status, q, page = 1, limit = DEFAULT_PAGE_SIZE_LARGE } = req.query;
    const pageNum = Math.max(1, parseInt(page) || 1);
    const limitNum = Math.min(MAX_PAGE_SIZE, Math.max(1, parseInt(limit) || DEFAULT_PAGE_SIZE_LARGE));
    const skip = (pageNum - 1) * limitNum;

    const filter = { deletedAt: null };

    if (category) filter.category = category;
    if (status) filter.processingStatus = status;

    if (q && q.trim()) {
      const regex = searchRegex(q);
      filter.$or = [
        { title: regex },
        { description: regex },
        { 'file.originalName': regex }
      ];
    }

    const [documents, total] = await Promise.all([
      AssetDocument.find(filter)
        .populate('uploadedBy', 'name')
        .populate('assets', 'name')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limitNum)
        .lean(),
      AssetDocument.countDocuments(filter)
    ]);

    const filtered = documents;

    return responsePatterns.success(res, {
      documents: filtered,
      pagination: {
        page: pageNum,
        limit: limitNum,
        total,
        pages: Math.ceil(total / limitNum)
      }
    });
  })
);

// ==================== GET /assets/:assetId/documents ====================
router.get('/assets/:assetId/documents',
  readOperationsLimiter,
  auth(['VIEW_ASSET_TREE', 'VIEW_DOCUMENTS']),
  param('assetId').isMongoId(),
  catchAsync(async (req, res) => {
    // The rules above were declared but never checked
    const inputErrors = validationResult(req);
    if (!inputErrors.isEmpty()) {
      throw APIError.validation('Validation error', inputErrors.array());
    }

    const documents = await AssetDocument.find({
      assets: req.params.assetId,
      deletedAt: null
    })
    .populate('uploadedBy', 'name')
    .populate('assets', 'name')
    .sort({ createdAt: -1 });

    return responsePatterns.success(res, documents);
  })
);

// ==================== POST /assets/:assetId/documents ====================
router.post('/assets/:assetId/documents',
  writeOperationsLimiter,
  auth(['MANAGE_ASSET_TREE', 'MANAGE_DOCUMENTS']),
  param('assetId').isMongoId(),
  body('classification').optional().isIn(CLASSIFICATION_LEVELS),
  upload.single('document'),
  catchAsync(async (req, res) => {
    // The rules above were declared but never checked
    const inputErrors = validationResult(req);
    if (!inputErrors.isEmpty()) {
      throw APIError.validation('Validation error', inputErrors.array());
    }

    // Verify asset exists
    const asset = await Asset.findOne({ _id: req.params.assetId, deletedAt: null });
    if (!asset) throw APIError.notFound('Asset not found');

    // Check document limit (counts all docs linked to this asset)
    const existingCount = await AssetDocument.countDocuments({
      assets: req.params.assetId,
      deletedAt: null
    });
    if (existingCount >= KNOWLEDGE_CONFIG.MAX_DOCUMENTS_PER_ASSET) {
      throw APIError.validation(
        `Maximum ${KNOWLEDGE_CONFIG.MAX_DOCUMENTS_PER_ASSET} documents per asset`
      );
    }

    if (!req.file) throw APIError.validation('Document file is required');

    const fileMetadata = processFileMetadata(req.file);

    const document = await AssetDocument.create({
      asset: req.params.assetId,
      assets: [req.params.assetId],
      title: req.body.title || req.file.originalname,
      description: req.body.description || '',
      category: req.body.category || 'manual',
      file: fileMetadata,
      uploadedBy: req.user.id,
      tags: tagsFromForm(req.body.tags),
      ...(req.body.classification && {
        classification: req.body.classification,
        classifiedBy: req.user.id,
        classifiedAt: new Date()
      })
    });

    auditLog(req, {
      action: 'CREATE',
      category: 'asset',
      entityType: 'AssetDocument',
      entityId: document._id,
      entityName: document.title,
      after: { title: document.title, category: document.category, assetId: req.params.assetId }
    });

    // Process document asynchronously (extract text → chunk → embed)
    setImmediate(async () => {
      try {
        await knowledgeService.processDocument(document._id);
      } catch (error) {
        logger.error('Background document processing failed', {
          documentId: document._id.toString(),
          error: error.message
        });
      }
    });

    const populated = await AssetDocument.findById(document._id)
      .populate('uploadedBy', 'name');

    return responsePatterns.created(res, populated, 'Document uploaded. Processing will begin shortly.');
  })
);

// ==================== DELETE /documents/:id ====================
router.delete('/documents/:id',
  writeOperationsLimiter,
  auth(['MANAGE_ASSET_TREE', 'MANAGE_DOCUMENTS']),
  param('id').isMongoId(),
  catchAsync(async (req, res) => {
    // The rules above were declared but never checked
    const inputErrors = validationResult(req);
    if (!inputErrors.isEmpty()) {
      throw APIError.validation('Validation error', inputErrors.array());
    }

    const document = await AssetDocument.findOne({ _id: req.params.id, deletedAt: null });
    if (!document) throw APIError.notFound('Document not found');

    const beforeSnapshot = document.toObject();

    // Delete Cloudinary file
    if (document.file?.cloudinaryId) {
      await deleteCloudinaryFile(document.file.cloudinaryId, 'asset-document');
    }

    // Delete knowledge chunks
    await knowledgeService.deleteDocumentChunks(document._id);

    // Soft delete the document
    document.deletedAt = new Date();
    document.deletedBy = req.user.id;
    await document.save();

    auditLog(req, {
      action: 'DELETE',
      category: 'asset',
      entityType: 'AssetDocument',
      entityId: document._id,
      entityName: beforeSnapshot.title,
      before: beforeSnapshot,
      after: null
    });

    return responsePatterns.success(res, null, 'Document deleted successfully');
  })
);

// ==================== POST /documents/:id/reprocess ====================
router.post('/documents/:id/reprocess',
  writeOperationsLimiter,
  auth(['MANAGE_ASSET_TREE', 'MANAGE_DOCUMENTS']),
  param('id').isMongoId(),
  catchAsync(async (req, res) => {
    // The rules above were declared but never checked
    const inputErrors = validationResult(req);
    if (!inputErrors.isEmpty()) {
      throw APIError.validation('Validation error', inputErrors.array());
    }

    const document = await AssetDocument.findOne({ _id: req.params.id, deletedAt: null });
    if (!document) throw APIError.notFound('Document not found');

    // Trigger reprocessing
    setImmediate(async () => {
      try {
        await knowledgeService.processDocument(document._id);
      } catch (error) {
        logger.error('Reprocessing failed', {
          documentId: document._id.toString(),
          error: error.message
        });
      }
    });

    return responsePatterns.success(res, null, 'Document reprocessing started');
  })
);

// ==================== GET /documents/search ====================
// Search documents by title/description/originalName for the LinkDocumentModal
// NOTE: Must be defined BEFORE /documents/:id to avoid Express matching "search" as :id
router.get('/documents/search',
  readOperationsLimiter,
  auth(['VIEW_ASSET_TREE', 'VIEW_DOCUMENTS']),
  catchAsync(async (req, res) => {
    const { q, excludeAssetId, limit = DEFAULT_PAGE_SIZE } = req.query;

    const filter = { deletedAt: null };

    // Text search on title, description, and original filename
    if (q && q.trim()) {
      const regex = searchRegex(q);
      filter.$or = [
        { title: regex },
        { description: regex },
        { 'file.originalName': regex }
      ];
    }

    // Exclude documents already linked to a specific asset
    if (excludeAssetId) {
      filter.assets = { $ne: excludeAssetId };
    }

    const documents = await AssetDocument.find(filter)
      .populate('uploadedBy', 'name')
      .populate('assets', 'name')
      .sort({ createdAt: -1 })
      .limit(Math.min(parseInt(limit) || DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE))
      .lean();

    return responsePatterns.success(res, documents);
  })
);

// ==================== GET /documents/:id ====================
router.get('/documents/:id',
  readOperationsLimiter,
  auth(['VIEW_ASSET_TREE', 'VIEW_DOCUMENTS']),
  param('id').isMongoId(),
  catchAsync(async (req, res) => {
    // The rules above were declared but never checked
    const inputErrors = validationResult(req);
    if (!inputErrors.isEmpty()) {
      throw APIError.validation('Validation error', inputErrors.array());
    }

    const document = await AssetDocument.findOne({ _id: req.params.id, deletedAt: null })
      .populate('uploadedBy', 'name')
      .populate('asset', 'name path')
      .populate('assets', 'name path');
    if (!document) throw APIError.notFound('Document not found');

    return responsePatterns.success(res, document);
  })
);

// ==================== GET /documents/:id/page/:pageNumber ====================
// Render a specific PDF page as a PNG image.
// Used by the PageReferenceViewer to display cited pages.

// Simple in-memory LRU cache for rendered page images
const pageImageCache = new Map();
const { PAGE_CACHE_MAX, PAGE_CACHE_TTL_MS: PAGE_CACHE_TTL } = require('../constants/time');

function getCachedPageImage(key) {
  const entry = pageImageCache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.timestamp > PAGE_CACHE_TTL) {
    pageImageCache.delete(key);
    return null;
  }
  return entry.buffer;
}

function setCachedPageImage(key, buffer) {
  // Evict oldest if at capacity
  if (pageImageCache.size >= PAGE_CACHE_MAX) {
    const oldestKey = pageImageCache.keys().next().value;
    pageImageCache.delete(oldestKey);
  }
  pageImageCache.set(key, { buffer, timestamp: Date.now() });
}

router.get('/documents/:id/page/:pageNumber',
  readOperationsLimiter,
  auth(['VIEW_ASSET_TREE', 'VIEW_DOCUMENTS']),
  param('id').isMongoId(),
  param('pageNumber').isInt({ min: 1 }),
  catchAsync(async (req, res) => {
    // The rules above were declared but never checked
    const inputErrors = validationResult(req);
    if (!inputErrors.isEmpty()) {
      throw APIError.validation('Validation error', inputErrors.array());
    }

    const document = await AssetDocument.findOne({ _id: req.params.id, deletedAt: null });
    if (!document) throw APIError.notFound('Document not found');

    if (document.file?.mimeType !== 'application/pdf') {
      throw APIError.validation('Page rendering is only supported for PDF documents');
    }

    const pageNumber = parseInt(req.params.pageNumber);
    if (document.totalPages && pageNumber > document.totalPages) {
      throw APIError.validation(`Page ${pageNumber} exceeds document total (${document.totalPages} pages)`);
    }

    // Check cache
    const cacheKey = `${req.params.id}:${pageNumber}`;
    const cached = getCachedPageImage(cacheKey);
    if (cached) {
      res.set('Content-Type', 'image/png');
      res.set('Cache-Control', 'public, max-age=3600');
      res.set('X-Cache', 'HIT');
      return res.send(cached);
    }

    // Download and render
    const pageRenderer = require('../services/documentProcessing/pageRenderer');
    const url = document.file?.cloudinaryUrl || document.file?.url;
    if (!url) throw APIError.notFound('Document file URL not found');

    const buffer = await require('../utils/fileStorage').readStoredFile(url);

    const imageBuffer = await pageRenderer.renderPage(buffer, pageNumber, 2);

    // Cache the result
    setCachedPageImage(cacheKey, imageBuffer);

    res.set('Content-Type', 'image/png');
    res.set('Cache-Control', 'public, max-age=3600');
    res.set('X-Cache', 'MISS');
    return res.send(imageBuffer);
  })
);

// ==================== GET /documents/:id/status ====================
// Polling endpoint for processing progress
router.get('/documents/:id/status',
  readOperationsLimiter,
  auth(['VIEW_ASSET_TREE', 'VIEW_DOCUMENTS']),
  param('id').isMongoId(),
  catchAsync(async (req, res) => {
    // The rules above were declared but never checked
    const inputErrors = validationResult(req);
    if (!inputErrors.isEmpty()) {
      throw APIError.validation('Validation error', inputErrors.array());
    }

    const document = await AssetDocument.findOne(
      { _id: req.params.id, deletedAt: null },
      'processingStatus processingError processingProgress totalPages chunkCount processingMetrics processingVersion'
    );
    if (!document) throw APIError.notFound('Document not found');

    return responsePatterns.success(res, document);
  })
);

// ==================== POST /documents/reprocess-all ====================
// Bulk reprocess all documents with the v2 pipeline
router.post('/documents/reprocess-all',
  writeOperationsLimiter,
  auth(['MANAGE_ASSET_TREE', 'MANAGE_DOCUMENTS']),
  catchAsync(async (req, res) => {
    const docs = await AssetDocument.find({
      deletedAt: null,
      processingVersion: { $ne: 2 },
      'file.mimeType': { $in: KNOWLEDGE_CONFIG.ALLOWED_MIME_TYPES }
    }).select('_id title');

    if (docs.length === 0) {
      return responsePatterns.success(res, { queued: 0 }, 'All documents already at latest processing version');
    }

    // Queue for background sequential processing
    setImmediate(async () => {
      for (const doc of docs) {
        try {
          await knowledgeService.processDocument(doc._id);
          // Delay between documents to respect rate limits
          await new Promise(r => setTimeout(r, 2000));
        } catch (error) {
          logger.error('Bulk reprocess failed for document', {
            documentId: doc._id.toString(),
            title: doc.title,
            error: error.message
          });
        }
      }
      logger.info('Bulk reprocessing completed', { totalDocuments: docs.length });
    });

    return responsePatterns.success(res, { queued: docs.length }, `Reprocessing ${docs.length} document(s) in background`);
  })
);

// ==================== POST /documents/:id/link ====================
// Link an existing document to additional assets
router.post('/documents/:id/link',
  writeOperationsLimiter,
  auth(['MANAGE_ASSET_TREE', 'MANAGE_DOCUMENTS']),
  param('id').isMongoId(),
  body('assetIds').isArray({ min: 1 }).withMessage('assetIds must be a non-empty array'),
  body('assetIds.*').isMongoId().withMessage('Each assetId must be a valid ID'),
  catchAsync(async (req, res) => {
    // The rules above were declared but never checked
    const inputErrors = validationResult(req);
    if (!inputErrors.isEmpty()) {
      throw APIError.validation('Validation error', inputErrors.array());
    }

    const document = await AssetDocument.findOne({ _id: req.params.id, deletedAt: null });
    if (!document) throw APIError.notFound('Document not found');

    const { assetIds } = req.body;

    // Validate all assets exist
    const assets = await Asset.find({ _id: { $in: assetIds }, deletedAt: null }).select('_id name');
    if (assets.length !== assetIds.length) {
      throw APIError.validation('One or more assets not found');
    }

    // $addToSet to avoid duplicates
    await AssetDocument.updateOne(
      { _id: document._id },
      { $addToSet: { assets: { $each: assetIds } } }
    );

    // Update KnowledgeChunks — add linked assets + names
    const assetNames = assets.map(a => a.name);
    await KnowledgeChunk.updateMany(
      { document: document._id },
      {
        $addToSet: {
          linkedAssets: { $each: assetIds },
          linkedAssetNames: { $each: assetNames }
        }
      }
    );

    const updated = await AssetDocument.findById(document._id)
      .populate('uploadedBy', 'name')
      .populate('assets', 'name');

    auditLog(req, {
      action: 'UPDATE',
      category: 'asset',
      entityType: 'AssetDocument',
      entityId: document._id,
      entityName: document.title,
      after: { linkedAssetIds: assetIds, totalAssets: updated.assets.length }
    });

    logger.info('Document linked to assets', {
      documentId: document._id.toString(),
      linkedAssetIds: assetIds,
      totalAssets: updated.assets.length
    });

    return responsePatterns.success(res, updated, `Document linked to ${assets.length} asset(s)`);
  })
);

// ==================== DELETE /documents/:id/link/:assetId ====================
// Unlink a document from a specific asset (document persists for other assets)
router.delete('/documents/:id/link/:assetId',
  writeOperationsLimiter,
  auth(['MANAGE_ASSET_TREE', 'MANAGE_DOCUMENTS']),
  param('id').isMongoId(),
  param('assetId').isMongoId(),
  catchAsync(async (req, res) => {
    // The rules above were declared but never checked
    const inputErrors = validationResult(req);
    if (!inputErrors.isEmpty()) {
      throw APIError.validation('Validation error', inputErrors.array());
    }

    const document = await AssetDocument.findOne({ _id: req.params.id, deletedAt: null })
      .populate('assets', 'name');
    if (!document) throw APIError.notFound('Document not found');

    const assetId = req.params.assetId;

    // Check if the asset is actually linked
    const isLinked = document.assets.some(a => a._id.toString() === assetId);
    if (!isLinked) {
      throw APIError.validation('Asset is not linked to this document');
    }

    // Find the asset name for chunk cleanup
    const assetToRemove = document.assets.find(a => a._id.toString() === assetId);
    const assetName = assetToRemove?.name || '';

    // Remove from document assets array
    await AssetDocument.updateOne(
      { _id: document._id },
      { $pull: { assets: assetId } }
    );

    // Also clean up the legacy `asset` field if it matches
    if (document.asset && document.asset.toString() === assetId) {
      await AssetDocument.updateOne(
        { _id: document._id },
        { $set: { asset: null } }
      );
    }

    // Update KnowledgeChunks — remove this asset
    await KnowledgeChunk.updateMany(
      { document: document._id },
      {
        $pull: {
          linkedAssets: assetId,
          linkedAssetNames: assetName
        }
      }
    );

    const updated = await AssetDocument.findById(document._id)
      .populate('uploadedBy', 'name')
      .populate('assets', 'name');

    auditLog(req, {
      action: 'UPDATE',
      category: 'asset',
      entityType: 'AssetDocument',
      entityId: document._id,
      entityName: document.title,
      after: { unlinkedAssetId: assetId, remainingAssets: updated.assets.length }
    });

    logger.info('Document unlinked from asset', {
      documentId: document._id.toString(),
      unlinkedAssetId: assetId,
      remainingAssets: updated.assets.length
    });

    return responsePatterns.success(res, updated, 'Document unlinked from asset');
  })
);

module.exports = router;
