// server/routes/documents.js
// Document Control module — standalone document management routes

const express = require('express');
const router = express.Router();
const multer = require('multer');
const { param, body, validationResult } = require('express-validator');
const { auth } = require('../middleware/auth');
const { APIError, catchAsync } = require('../utils/APIError');
const responsePatterns = require('../utils/responseHelper');
const { createDocumentMulterConfig, createMulterConfig, processFileMetadata, deleteCloudinaryFile, cleanupUploadedFiles, isOwnUpload } = require('../utils/fileUtils');
const { readOperationsLimiter, writeOperationsLimiter } = require('../utils/rateLimitUtils');
const AssetDocument = require('../models/AssetDocument');
const Asset = require('../models/Asset');
const KnowledgeChunk = require('../models/KnowledgeChunk');
const knowledgeService = require('../services/knowledgeService');
const { KNOWLEDGE_CONFIG } = require('../config/aiChatConstants');
const { logger } = require('../utils/errorHandler');
const { auditLog } = require('../utils/auditLogger');
const { DEFAULT_PAGE_SIZE, DEFAULT_PAGE_SIZE_SMALL, DEFAULT_PAGE_SIZE_LARGE, MAX_PAGE_SIZE } = require('../constants/pagination');
const { searchRegex } = require('../utils/textSearch');
const { tagsFromForm } = require('../utils/validationRules');

const upload = multer(createDocumentMulterConfig());

// ==================== GET /documents/all ====================
// List ALL documents with optional filtering and pagination
router.get('/documents/all',
  readOperationsLimiter,
  auth(['VIEW_DOCUMENTS']),
  catchAsync(async (req, res) => {
    const { category, status, reviewStatus, contentType, q, page = 1, limit = DEFAULT_PAGE_SIZE_LARGE, showAllVersions } = req.query;
    const pageNum = Math.max(1, parseInt(page) || 1);
    const limitNum = Math.min(MAX_PAGE_SIZE, Math.max(1, parseInt(limit) || DEFAULT_PAGE_SIZE_LARGE));
    const skip = (pageNum - 1) * limitNum;

    const filter = { deletedAt: null };

    // By default only show latest versions (use $ne false so existing docs without the field still match)
    if (showAllVersions !== 'true') {
      filter.isLatestVersion = { $ne: false };
    }

    if (category) filter.category = category;
    if (status) filter.processingStatus = status;
    if (reviewStatus) filter.reviewStatus = reviewStatus;
    if (contentType) filter.contentType = contentType;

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

    return responsePatterns.success(res, {
      documents,
      pagination: {
        page: pageNum,
        limit: limitNum,
        total,
        pages: Math.ceil(total / limitNum)
      }
    });
  })
);

// ==================== GET /documents/overdue ====================
// Documents past review date
router.get('/documents/overdue',
  readOperationsLimiter,
  auth(['VIEW_DOCUMENTS']),
  catchAsync(async (req, res) => {
    const documents = await AssetDocument.find({
      deletedAt: null,
      isLatestVersion: { $ne: false },
      reviewDate: { $lt: new Date() }
    })
    .populate('uploadedBy', 'name')
    .populate('assets', 'name')
    .sort({ reviewDate: 1 })
    .lean();

    return responsePatterns.success(res, documents);
  })
);

// ==================== GET /documents/search ====================
// Search documents by title/description/originalName
// NOTE: Must be defined BEFORE /documents/:id to avoid Express matching "search" as :id
router.get('/documents/search',
  readOperationsLimiter,
  auth(['VIEW_DOCUMENTS']),
  catchAsync(async (req, res) => {
    const { q, excludeAssetId, limit = DEFAULT_PAGE_SIZE } = req.query;

    const filter = { deletedAt: null, isLatestVersion: { $ne: false } };

    if (q && q.trim()) {
      const regex = searchRegex(q);
      filter.$or = [
        { title: regex },
        { description: regex },
        { 'file.originalName': regex }
      ];
    }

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

// ==================== POST /documents/reprocess-all ====================
// Bulk reprocess all documents with the v2 pipeline
router.post('/documents/reprocess-all',
  writeOperationsLimiter,
  auth(['MANAGE_DOCUMENTS']),
  catchAsync(async (req, res) => {
    const docs = await AssetDocument.find({
      deletedAt: null,
      processingVersion: { $ne: 2 },
      'file.mimeType': { $in: KNOWLEDGE_CONFIG.ALLOWED_MIME_TYPES }
    }).select('_id title');

    if (docs.length === 0) {
      return responsePatterns.success(res, { queued: 0 }, 'All documents already at latest processing version');
    }

    setImmediate(async () => {
      for (const doc of docs) {
        try {
          await knowledgeService.processDocument(doc._id);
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

// ==================== POST / ====================
// Standalone upload (no asset required)
router.post('/',
  writeOperationsLimiter,
  auth(['MANAGE_DOCUMENTS']),
  upload.single('document'),
  catchAsync(async (req, res) => {
    if (!req.file) throw APIError.validation('Document file is required');

    const fileMetadata = processFileMetadata(req.file);

    // Parse optional assetIds from FormData (JSON string)
    let assetIds = [];
    if (req.body.assetIds) {
      try {
        assetIds = JSON.parse(req.body.assetIds);
        if (!Array.isArray(assetIds)) assetIds = [];
      } catch { assetIds = []; }
    }

    if (assetIds.length > 0) {
      const validAssets = await Asset.find({ _id: { $in: assetIds }, deletedAt: null }).select('_id');
      if (validAssets.length !== assetIds.length) {
        throw APIError.validation('One or more selected assets not found');
      }
    }

    const document = await AssetDocument.create({
      asset: null,
      assets: assetIds,
      title: req.body.title || req.file.originalname,
      description: req.body.description || '',
      category: req.body.category || 'manual',
      reviewDate: req.body.reviewDate || null,
      file: fileMetadata,
      uploadedBy: req.user.id,
      tags: tagsFromForm(req.body.tags)
    });

    auditLog(req, {
      action: 'CREATE',
      category: 'system',
      entityType: 'AssetDocument',
      entityId: document._id,
      entityName: document.title,
      after: { title: document.title, category: document.category, scope: 'standalone', assetCount: assetIds.length }
    });

    setImmediate(async () => {
      try {
        await knowledgeService.processDocument(document._id);
        // After processing, link asset names to knowledge chunks
        if (assetIds.length > 0) {
          const assetNames = (await Asset.find({ _id: { $in: assetIds } }).select('name').lean()).map(a => a.name);
          await KnowledgeChunk.updateMany(
            { document: document._id },
            { $addToSet: { linkedAssets: { $each: assetIds }, linkedAssetNames: { $each: assetNames } } }
          );
        }
      } catch (error) {
        logger.error('Background document processing failed', {
          documentId: document._id.toString(),
          error: error.message
        });
      }
    });

    const populated = await AssetDocument.findById(document._id)
      .populate('uploadedBy', 'name')
      .populate('assets', 'name');

    return responsePatterns.created(res, populated, 'Document uploaded. Processing will begin shortly.');
  })
);

// ==================== GET /assets/:assetId/documents ====================
router.get('/assets/:assetId/documents',
  readOperationsLimiter,
  auth(['VIEW_DOCUMENTS']),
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
  auth(['MANAGE_DOCUMENTS']),
  param('assetId').isMongoId(),
  upload.single('document'),
  catchAsync(async (req, res) => {
    // The rules above were declared but never checked
    const inputErrors = validationResult(req);
    if (!inputErrors.isEmpty()) {
      throw APIError.validation('Validation error', inputErrors.array());
    }

    const asset = await Asset.findOne({ _id: req.params.assetId, deletedAt: null });
    if (!asset) throw APIError.notFound('Asset not found');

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
      reviewDate: req.body.reviewDate || null,
      file: fileMetadata,
      uploadedBy: req.user.id,
      tags: tagsFromForm(req.body.tags)
    });

    auditLog(req, {
      action: 'CREATE',
      category: 'system',
      entityType: 'AssetDocument',
      entityId: document._id,
      entityName: document.title,
      after: { title: document.title, category: document.category, assetId: req.params.assetId }
    });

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

// ==================== PATCH /documents/:id ====================
// Update document metadata
router.patch('/documents/:id',
  writeOperationsLimiter,
  auth(['MANAGE_DOCUMENTS']),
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

    const allowed = ['title', 'description', 'category', 'reviewDate', 'tags'];
    allowed.forEach(field => {
      if (req.body[field] !== undefined) document[field] = req.body[field];
    });
    await document.save(); // triggers pre-save for reviewStatus computation

    auditLog(req, {
      action: 'UPDATE',
      category: 'system',
      entityType: 'AssetDocument',
      entityId: document._id,
      entityName: document.title,
      before: beforeSnapshot,
      after: document.toObject()
    });

    const populated = await AssetDocument.findById(document._id)
      .populate('uploadedBy', 'name')
      .populate('assets', 'name');

    return responsePatterns.success(res, populated, 'Document updated');
  })
);

// ==================== GET /documents/:id ====================
// The plant's roles, for saying whose people must read a document
router.get('/documents/roles', readOperationsLimiter, auth(['MANAGE_DOCUMENTS']), catchAsync(async (req, res) => {
  const roles = await require('../models/Role').find({ deletedAt: null }).select('name').sort({ name: 1 }).lean();
  return responsePatterns.success(res, { roles }, 'Roles');
}));

// What the person still has to read: the versions in use their role must read
router.get('/documents/to-read', readOperationsLimiter, auth(['VIEW_DOCUMENTS']), catchAsync(async (req, res) => {
  return responsePatterns.success(res, { documents: await require('../services/documentReadService').toRead(req.user) }, 'To read');
}));

router.get('/documents/:id',
  readOperationsLimiter,
  auth(['VIEW_DOCUMENTS']),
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

// ==================== DELETE /documents/:id ====================
router.delete('/documents/:id',
  writeOperationsLimiter,
  auth(['MANAGE_DOCUMENTS']),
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

    if (document.file?.cloudinaryId) {
      await deleteCloudinaryFile(document.file.cloudinaryId, 'asset-document');
    }

    // Clean up screenshots for authored docs
    if (document.contentType === 'authored' && document.steps?.length) {
      for (const step of document.steps) {
        if (step.screenshot?.cloudinaryId) {
          await deleteCloudinaryFile(step.screenshot.cloudinaryId, 'doc-screenshot-deletion');
        }
      }
    }

    await knowledgeService.deleteDocumentChunks(document._id);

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

    return responsePatterns.success(res, null, 'Document deleted successfully');
  })
);

// ==================== POST /documents/:id/reprocess ====================
router.post('/documents/:id/reprocess',
  writeOperationsLimiter,
  auth(['MANAGE_DOCUMENTS']),
  param('id').isMongoId(),
  catchAsync(async (req, res) => {
    // The rules above were declared but never checked
    const inputErrors = validationResult(req);
    if (!inputErrors.isEmpty()) {
      throw APIError.validation('Validation error', inputErrors.array());
    }

    const document = await AssetDocument.findOne({ _id: req.params.id, deletedAt: null });
    if (!document) throw APIError.notFound('Document not found');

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

// ==================== POST /documents/:id/revision ====================
// Upload a new revision of an existing document
router.post('/documents/:id/revision',
  writeOperationsLimiter,
  auth(['MANAGE_DOCUMENTS']),
  param('id').isMongoId(),
  upload.single('document'),
  catchAsync(async (req, res) => {
    // The rules above were declared but never checked
    const inputErrors = validationResult(req);
    if (!inputErrors.isEmpty()) {
      throw APIError.validation('Validation error', inputErrors.array());
    }

    const parentDoc = await AssetDocument.findOne({ _id: req.params.id, deletedAt: null });
    if (!parentDoc) throw APIError.notFound('Document not found');
    if (!req.file) throw APIError.validation('Document file is required');

    // Find the root of the version chain
    const rootId = parentDoc.parentDocument || parentDoc._id;

    const fileMetadata = processFileMetadata(req.file);
    const waits = await require('../services/documentReadService').approvalNeeded();

    const newVersion = await AssetDocument.create({
      asset: parentDoc.asset,
      assets: [...parentDoc.assets.map(a => a._id || a)],
      scope: parentDoc.scope,
      title: req.body.title || parentDoc.title,
      description: req.body.description || parentDoc.description,
      category: parentDoc.category,
      reviewDate: req.body.reviewDate || parentDoc.reviewDate,
      file: fileMetadata,
      uploadedBy: req.user.id,
      tags: [...parentDoc.tags],
      parentDocument: rootId,
      version: parentDoc.version + 1,
      // (where the plant's rule asks for approval, it waits, and the version before stays in use)
      isLatestVersion: !waits,
      approval: { waiting: waits },
      mustRead: [...(parentDoc.mustRead || [])]
    });

    // Mark the previous version as not latest, unless the new one waits for approval
    if (!waits) {
      await AssetDocument.updateOne(
        { _id: parentDoc._id },
        { $set: { isLatestVersion: false } }
      );
    }

    // Delete old version's knowledge chunks and process new version
    setImmediate(async () => {
      try {
        if (!waits) await knowledgeService.deleteDocumentChunks(parentDoc._id);
        await knowledgeService.processDocument(newVersion._id);
      } catch (error) {
        logger.error('Revision processing failed', {
          documentId: newVersion._id.toString(),
          error: error.message
        });
      }
    });

    const populated = await AssetDocument.findById(newVersion._id)
      .populate('uploadedBy', 'name')
      .populate('assets', 'name');

    auditLog(req, {
      action: 'CREATE',
      category: 'system',
      entityType: 'AssetDocument',
      entityId: newVersion._id,
      entityName: newVersion.title,
      after: { title: newVersion.title, version: newVersion.version, parentDocument: rootId, previousVersionId: parentDoc._id }
    });

    logger.info('Document revision created', {
      rootId: rootId.toString(),
      newVersionId: newVersion._id.toString(),
      version: newVersion.version
    });

    return responsePatterns.created(res, populated, `Revision v${newVersion.version} uploaded. Processing will begin shortly.`);
  })
);

// ==================== Approval, who must read, read and understood ====================
const documentReads = require('../services/documentReadService');

// A revision that waits is approved: it is the one in use from now
router.post('/documents/:id/approve', writeOperationsLimiter, auth(['APPROVE_DOCUMENTS']), catchAsync(async (req, res) => {
  const { approved, before } = await documentReads.approve(req.params.id, req.user);
  setImmediate(async () => {
    try {
      if (before) await knowledgeService.deleteDocumentChunks(before._id);
    } catch (error) {
      logger.error('Approved revision processing failed', { documentId: String(approved._id), error: error.message });
    }
  });
  auditLog(req, { action: 'UPDATE', category: 'system', entityType: 'AssetDocument', entityId: approved._id, entityName: approved.title, after: { approved: true, version: approved.version } });
  return responsePatterns.success(res, approved, 'Approved: this version is the one in use');
}));

// { roles: [role ids] }: whose people must read it
router.put('/documents/:id/must-read', writeOperationsLimiter, auth(['MANAGE_DOCUMENTS']), catchAsync(async (req, res) => {
  return responsePatterns.success(res, await documentReads.setMustRead(req.params.id, req.body?.roles), 'Saved');
}));

// The person read and understood the version in use
router.post('/documents/:id/read', writeOperationsLimiter, auth(['VIEW_DOCUMENTS']), catchAsync(async (req, res) => {
  return responsePatterns.success(res, await documentReads.read(req.params.id, req.user), 'Read and understood');
}));

// Who read a version
router.get('/documents/:id/readers', readOperationsLimiter, auth(['VIEW_DOCUMENTS']), catchAsync(async (req, res) => {
  return responsePatterns.success(res, { readers: await documentReads.readers(req.params.id) }, 'Readers');
}));

// ==================== GET /documents/:id/versions ====================
// Get all versions of a document
router.get('/documents/:id/versions',
  readOperationsLimiter,
  auth(['VIEW_DOCUMENTS']),
  param('id').isMongoId(),
  catchAsync(async (req, res) => {
    // The rules above were declared but never checked
    const inputErrors = validationResult(req);
    if (!inputErrors.isEmpty()) {
      throw APIError.validation('Validation error', inputErrors.array());
    }

    const doc = await AssetDocument.findOne({ _id: req.params.id, deletedAt: null });
    if (!doc) throw APIError.notFound('Document not found');

    const rootId = doc.parentDocument || doc._id;

    const versions = await AssetDocument.find({
      $or: [
        { _id: rootId },
        { parentDocument: rootId }
      ],
      deletedAt: null
    })
    .populate('uploadedBy', 'name')
    .sort({ version: -1 })
    .lean();

    return responsePatterns.success(res, versions);
  })
);

// ==================== GET /documents/:id/page/:pageNumber ====================
// Render a specific PDF page as a PNG image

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
  if (pageImageCache.size >= PAGE_CACHE_MAX) {
    const oldestKey = pageImageCache.keys().next().value;
    pageImageCache.delete(oldestKey);
  }
  pageImageCache.set(key, { buffer, timestamp: Date.now() });
}

router.get('/documents/:id/page/:pageNumber',
  readOperationsLimiter,
  auth(['VIEW_DOCUMENTS']),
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

    const cacheKey = `${req.params.id}:${pageNumber}`;
    const cached = getCachedPageImage(cacheKey);
    if (cached) {
      res.set('Content-Type', 'image/png');
      res.set('Cache-Control', 'public, max-age=3600');
      res.set('X-Cache', 'HIT');
      return res.send(cached);
    }

    const pageRenderer = require('../services/documentProcessing/pageRenderer');
    const url = document.file?.cloudinaryUrl || document.file?.url;
    if (!url) throw APIError.notFound('Document file URL not found');

    const buffer = await require('../utils/fileStorage').readStoredFile(url);

    const imageBuffer = await pageRenderer.renderPage(buffer, pageNumber, 2);

    setCachedPageImage(cacheKey, imageBuffer);

    res.set('Content-Type', 'image/png');
    res.set('Cache-Control', 'public, max-age=3600');
    res.set('X-Cache', 'MISS');
    return res.send(imageBuffer);
  })
);

// ==================== GET /documents/:id/status ====================
router.get('/documents/:id/status',
  readOperationsLimiter,
  auth(['VIEW_DOCUMENTS']),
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

// ==================== POST /documents/:id/link ====================
router.post('/documents/:id/link',
  writeOperationsLimiter,
  auth(['MANAGE_DOCUMENTS']),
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

    const assets = await Asset.find({ _id: { $in: assetIds }, deletedAt: null }).select('_id name');
    if (assets.length !== assetIds.length) {
      throw APIError.validation('One or more assets not found');
    }

    await AssetDocument.updateOne(
      { _id: document._id },
      { $addToSet: { assets: { $each: assetIds } } }
    );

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
      category: 'system',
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
router.delete('/documents/:id/link/:assetId',
  writeOperationsLimiter,
  auth(['MANAGE_DOCUMENTS']),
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

    const isLinked = document.assets.some(a => a._id.toString() === assetId);
    if (!isLinked) {
      throw APIError.validation('Asset is not linked to this document');
    }

    const assetToRemove = document.assets.find(a => a._id.toString() === assetId);
    const assetName = assetToRemove?.name || '';

    await AssetDocument.updateOne(
      { _id: document._id },
      { $pull: { assets: assetId } }
    );

    if (document.asset && document.asset.toString() === assetId) {
      await AssetDocument.updateOne(
        { _id: document._id },
        { $set: { asset: null } }
      );
    }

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
      category: 'system',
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

// ==================== AUTHORED DOCUMENT ROUTES ====================

const screenshotUpload = multer(createMulterConfig('staysolved-documents', 'doc-screenshot'));

// Helper: extract user's role IDs from request (same pattern as help.js)
const getUserRoleIds = (req) => {
  const roleIds = [];
  if (req.user?.dynamicRole?._id) roleIds.push(req.user.dynamicRole._id);
  if (req.user?.additionalRoles?.length) {
    req.user.additionalRoles.forEach(role => {
      if (role?._id) roleIds.push(role._id);
    });
  }
  return roleIds;
};

// Helper: build role-based access filter
const buildRoleAccessFilter = (userRoleIds = []) => ({
  $or: [
    { allowedRoles: { $size: 0 } },
    { allowedRoles: { $exists: false } },
    { allowedRoles: { $in: userRoleIds } }
  ]
});

// ==================== POST /documents/authored ====================
// Create an authored (rich-text) document
router.post('/documents/authored',
  writeOperationsLimiter,
  auth(['MANAGE_DOCUMENTS']),
  catchAsync(async (req, res) => {
    const { title, description, category, overview, steps, additionalContent,
            lineIds, tags, isPublished, reviewDate } = req.body;

    if (!title || !title.trim()) throw APIError.validation('Title is required');

    const document = await AssetDocument.create({
      contentType: 'authored',
      title: title.trim(),
      description: description || '',
      category: category || 'sop',
      overview: overview || '',
      steps: steps || [],
      additionalContent: additionalContent || '',
      lineIds: lineIds || [],
      tags: tags || [],
      isPublished: isPublished !== false,
      reviewDate: reviewDate || null,
      uploadedBy: req.user.id,
      file: null,
      assets: [],
      scope: 'asset'
    });

    auditLog(req, {
      action: 'CREATE',
      category: 'system',
      entityType: 'AssetDocument',
      entityId: document._id,
      entityName: document.title,
      after: { title: document.title, category: document.category, contentType: 'authored', isPublished: document.isPublished }
    });

    const populated = await AssetDocument.findById(document._id)
      .populate('uploadedBy', 'name')
      .populate('lineIds', 'name');

    return responsePatterns.created(res, populated, 'Authored document created');
  })
);

// ==================== PATCH /documents/:id/authored ====================
// Update an authored document's content
router.patch('/documents/:id/authored',
  writeOperationsLimiter,
  auth(['MANAGE_DOCUMENTS']),
  param('id').isMongoId(),
  catchAsync(async (req, res) => {
    // The rules above were declared but never checked
    const inputErrors = validationResult(req);
    if (!inputErrors.isEmpty()) {
      throw APIError.validation('Validation error', inputErrors.array());
    }

    const document = await AssetDocument.findOne({ _id: req.params.id, deletedAt: null });
    if (!document) throw APIError.notFound('Document not found');
    if (document.contentType !== 'authored') {
      throw APIError.validation('This endpoint is only for authored documents');
    }

    const beforeSnapshot = document.toObject();

    const allowed = ['title', 'description', 'category', 'overview', 'steps',
                     'additionalContent', 'lineIds', 'tags', 'isPublished', 'reviewDate'];
    allowed.forEach(field => {
      if (req.body[field] !== undefined) document[field] = req.body[field];
    });
    await document.save();

    auditLog(req, {
      action: 'UPDATE',
      category: 'system',
      entityType: 'AssetDocument',
      entityId: document._id,
      entityName: document.title,
      before: beforeSnapshot,
      after: document.toObject()
    });

    const populated = await AssetDocument.findById(document._id)
      .populate('uploadedBy', 'name')
      .populate('lineIds', 'name')
      .populate('assets', 'name');

    return responsePatterns.success(res, populated, 'Document updated');
  })
);

// ==================== POST /documents/:id/screenshot ====================
// Upload a screenshot for an authored document step
router.post('/documents/:id/screenshot',
  writeOperationsLimiter,
  auth(['MANAGE_DOCUMENTS']),
  param('id').isMongoId(),
  screenshotUpload.single('screenshot'),
  catchAsync(async (req, res) => {
    // The rules above were declared but never checked
    const inputErrors = validationResult(req);
    if (!inputErrors.isEmpty()) {
      throw APIError.validation('Validation error', inputErrors.array());
    }

    if (!req.file) throw APIError.validation('Screenshot file is required');

    const document = await AssetDocument.findOne({ _id: req.params.id, deletedAt: null });
    if (!document) {
      await cleanupUploadedFiles([req.file], 'doc-screenshot-not-found');
      throw APIError.notFound('Document not found');
    }

    const fileData = processFileMetadata(req.file);

    return responsePatterns.success(res, {
      screenshot: {
        url: fileData.cloudinaryUrl || fileData.url,
        cloudinaryId: fileData.cloudinaryId,
        alt: req.body.alt || ''
      }
    }, 'Screenshot uploaded');
  })
);

// ==================== DELETE /documents/screenshot/:cloudinaryId ====================
// Delete a screenshot from Cloudinary
router.delete('/documents/screenshot/:cloudinaryId',
  writeOperationsLimiter,
  auth(['MANAGE_DOCUMENTS']),
  param('cloudinaryId').trim().notEmpty(),
  catchAsync(async (req, res) => {
    // The rules above were declared but never checked
    const inputErrors = validationResult(req);
    if (!inputErrors.isEmpty()) {
      throw APIError.validation('Validation error', inputErrors.array());
    }

    // Only a document's screenshot: never another kind of stored file
    if (!isOwnUpload(req.params.cloudinaryId, 'staysolved-documents', 'doc-screenshot')) throw APIError.validation('That is not a document screenshot');
    const success = await deleteCloudinaryFile(req.params.cloudinaryId, 'doc-screenshot-deletion');
    if (!success) throw APIError.operationFailed('Failed to delete screenshot');

    return responsePatterns.success(res, {}, 'Screenshot deleted');
  })
);

// ==================== GET /documents/line/:lineId ====================
// Get documents (authored + file-based) for a specific line
router.get('/documents/line/:lineId',
  readOperationsLimiter,
  auth(['VIEW_DOCUMENTS']),
  param('lineId').isMongoId(),
  catchAsync(async (req, res) => {
    // The rules above were declared but never checked
    const inputErrors = validationResult(req);
    if (!inputErrors.isEmpty()) {
      throw APIError.validation('Validation error', inputErrors.array());
    }

    const { lineId } = req.params;
    const { type } = req.query;
    const userRoleIds = getUserRoleIds(req);
    const roleFilter = buildRoleAccessFilter(userRoleIds);

    const filter = {
      deletedAt: null,
      isPublished: true,
      isLatestVersion: { $ne: false },
      $and: [
        roleFilter,
        { $or: [
          { lineIds: lineId },
          { lineIds: { $size: 0 }, contentType: 'authored' }
        ]}
      ]
    };

    if (type) filter.category = type;

    const articles = await AssetDocument.find(filter)
      .populate('uploadedBy', 'name')
      .sort({ category: 1, title: 1 })
      .select('title description category contentType overview tags lineIds createdAt')
      .lean();

    // Group by category
    const grouped = articles.reduce((acc, article) => {
      const cat = article.category || 'other';
      if (!acc[cat]) acc[cat] = [];
      acc[cat].push(article);
      return acc;
    }, {});

    return responsePatterns.success(res, {
      articles,
      grouped,
      count: articles.length,
      lineId
    });
  })
);

// ==================== GET /documents/line/:lineId/search ====================
// Search documents within a line
router.get('/documents/line/:lineId/search',
  readOperationsLimiter,
  auth(['VIEW_DOCUMENTS']),
  param('lineId').isMongoId(),
  catchAsync(async (req, res) => {
    // The rules above were declared but never checked
    const inputErrors = validationResult(req);
    if (!inputErrors.isEmpty()) {
      throw APIError.validation('Validation error', inputErrors.array());
    }

    const { lineId } = req.params;
    const { q, limit = DEFAULT_PAGE_SIZE_SMALL } = req.query;
    const userRoleIds = getUserRoleIds(req);
    const roleFilter = buildRoleAccessFilter(userRoleIds);

    const baseFilter = {
      deletedAt: null,
      isPublished: true,
      isLatestVersion: { $ne: false },
      $and: [
        roleFilter,
        { $or: [
          { lineIds: lineId },
          { lineIds: { $size: 0 }, contentType: 'authored' }
        ]}
      ]
    };

    let articles;
    if (q && q.trim()) {
      const regex = searchRegex(q);
      const searchFilter = {
        deletedAt: null,
        isPublished: true,
        isLatestVersion: { $ne: false },
        $and: [
          roleFilter,
          { $or: [{ lineIds: lineId }, { lineIds: { $size: 0 }, contentType: 'authored' }] },
          { $or: [{ title: regex }, { description: regex }, { overview: regex }, { 'steps.title': regex }] }
        ]
      };
      articles = await AssetDocument.find(searchFilter)
        .sort({ title: 1 })
        .limit(parseInt(limit))
        .select('title description category contentType overview tags lineIds')
        .lean();
    } else {
      articles = await AssetDocument.find(baseFilter)
        .sort({ category: 1, title: 1 })
        .limit(parseInt(limit))
        .select('title description category contentType overview tags lineIds')
        .lean();
    }

    return responsePatterns.success(res, {
      articles,
      count: articles.length,
      query: q || null,
      lineId
    });
  })
);

module.exports = router;
