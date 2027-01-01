// server/routes/help.js - Help/How-To Articles API

const express = require('express');
const router = express.Router();
const multer = require('multer');
const { auth } = require('../middleware/auth');
const { readOperationsLimiter, writeOperationsLimiter } = require('../utils/rateLimitUtils');
const responsePatterns = require('../utils/responseHelper');
const { APIError, catchAsync } = require('../utils/APIError');
const { logger } = require('../utils/errorHandler');
const { validationResult, body, param, query } = require('express-validator');
const { auditLog } = require('../utils/auditLogger');
const HelpArticle = require('../models/HelpArticle');
const helpArticles = require('../services/helpArticleService');
const { HELP_CATEGORIES } = require('../constants/help');
const {
  createMulterConfig,
  processFileMetadata,
  deleteCloudinaryFile,
  isOwnUpload,
  cleanupUploadedFiles
} = require('../utils/fileUtils');
const { DEFAULT_PAGE_SIZE_SMALL } = require('../constants/pagination');

// Multer configuration for screenshot uploads
const upload = multer(createMulterConfig('staysolved-help', 'help-screenshot'));

// ==================== VALIDATION CHAINS ====================

const articleValidation = [
  body('title')
    .trim()
    .notEmpty().withMessage('Title is required')
    .isLength({ max: 200 }).withMessage('Title cannot exceed 200 characters'),
  body('category')
    .trim()
    .notEmpty().withMessage('Category is required')
    .isIn(HELP_CATEGORIES).withMessage('Invalid category'),
  body('overview')
    .trim()
    .notEmpty().withMessage('Overview is required'),
  body('slug')
    .optional()
    .trim()
    .matches(/^[a-z0-9-]+$/).withMessage('Slug can only contain lowercase letters, numbers, and hyphens'),
  body('pageRoute')
    .optional()
    .trim(),
  body('order')
    .optional()
    .isInt({ min: 0 }).withMessage('Order must be a non-negative integer'),
  body('steps')
    .optional()
    .isArray().withMessage('Steps must be an array'),
  body('steps.*.title')
    .optional()
    .trim()
    .notEmpty().withMessage('Step title is required'),
  body('steps.*.description')
    .optional()
    .trim()
    .notEmpty().withMessage('Step description is required'),
  body('tags')
    .optional()
    .isArray().withMessage('Tags must be an array'),
  body('allowedRoles')
    .optional()
    .isArray().withMessage('Allowed roles must be an array'),
  body('allowedRoles.*')
    .optional()
    .isMongoId().withMessage('Invalid role ID'),
  body('isPublished')
    .optional()
    .isBoolean().withMessage('isPublished must be a boolean'),
  // New fields for line guides
  body('context')
    .optional()
    .isIn(['app_help', 'line']).withMessage('Invalid context'),
  body('articleType')
    .optional()
    .isIn(['guide', 'troubleshooting', 'sop', 'maintenance', 'reference']).withMessage('Invalid article type'),
  body('lineIds')
    .optional()
    .isArray().withMessage('Line IDs must be an array'),
  body('lineIds.*')
    .optional()
    .isMongoId().withMessage('Invalid line ID')
];

// What only the app sets on an article: a request can't mark one as built-in or decide
// who a built-in article is for
const APP_ONLY = ['builtIn', 'builtInHash', 'changedByPlant', 'module', 'permissions', 'tour', 'createdBy', 'updatedBy', '_id'];
const fromBody = body => Object.fromEntries(Object.entries(body).filter(([key]) => !APP_ONLY.includes(key)));

// ==================== READING ====================
// A person sees the published articles for what they can use (services/helpArticleService.js)

/**
 * GET /api/help/search
 * Search as the person types, among the articles they may read
 */
router.get('/search', [
  auth(),
  readOperationsLimiter,
  query('q').optional().trim(),
  query('limit').optional().isInt({ min: 1, max: 50 }).toInt()
], catchAsync(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw APIError.validation('Invalid search parameters', errors.array());
  }

  const { q, limit = DEFAULT_PAGE_SIZE_SMALL } = req.query;
  const articles = await helpArticles.search(await helpArticles.readableBy(req.user), q, parseInt(limit));

  responsePatterns.success(res, {
    articles,
    count: articles.length,
    query: q || null
  }, 'Search completed successfully');
}));

/**
 * GET /api/help/categories
 * The Help Center's front page: each category with the articles the person may read
 */
router.get('/categories', [
  auth(),
  readOperationsLimiter
], catchAsync(async (req, res) => {
  const categories = await helpArticles.categoriesFor(await helpArticles.readableBy(req.user));

  responsePatterns.success(res, {
    categories
  }, 'Categories retrieved successfully');
}));

/**
 * GET /api/help/tour
 * The stops of the first-use tour for this person: the pages they can use, in order
 */
router.get('/tour', [
  auth(),
  readOperationsLimiter
], catchAsync(async (req, res) => {
  const stops = await helpArticles.tourFor(await helpArticles.readableBy(req.user), req.user);

  responsePatterns.success(res, { stops }, 'Tour retrieved successfully');
}));

/**
 * GET /api/help/articles
 * Get all published articles (filtered by user roles)
 */
router.get('/articles', [
  auth(),
  readOperationsLimiter,
  query('category').optional({ checkFalsy: true }).trim()
], catchAsync(async (req, res) => {
  // The rules above were declared but never checked
  const inputErrors = validationResult(req);
  if (!inputErrors.isEmpty()) {
    throw APIError.validation('Validation error', inputErrors.array());
  }

  const { category } = req.query;
  const filter = await helpArticles.readableBy(req.user);
  if (category) filter.category = category;

  const articles = (await HelpArticle.find(filter)
    .sort({ category: 1, order: 1 })
    .select('slug title category overview tags pageRoute order translations').lean()).map(helpArticles.forList);

  responsePatterns.success(res, {
    articles,
    count: articles.length
  }, 'Articles retrieved successfully');
}));

/**
 * GET /api/help/articles/:slug
 * Get single article by slug (with role check)
 */
router.get('/articles/:slug', [
  auth(),
  readOperationsLimiter,
  param('slug').trim().notEmpty().withMessage('Slug is required')
], catchAsync(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw APIError.validation('Invalid slug', errors.array());
  }

  const article = await HelpArticle.findOne({ ...(await helpArticles.readableBy(req.user)), slug: req.params.slug })
    .populate('createdBy', 'name')
    .populate('updatedBy', 'name');

  if (!article) {
    throw APIError.notFound('Help article not found');
  }

  responsePatterns.success(res, {
    article
  }, 'Article retrieved successfully');
}));

/**
 * GET /api/help/page/:route
 * Get help article for a specific page route (with role check)
 */
router.get('/page/*', [
  auth(),
  readOperationsLimiter
], catchAsync(async (req, res) => {
  // Get the route from the wildcard - everything after /page/
  const pageRoute = '/' + req.params[0];
  const article = await HelpArticle.findOne({ ...(await helpArticles.readableBy(req.user)), pageRoute })
    .sort({ order: 1 }).select('slug title overview translations');

  responsePatterns.success(res, {
    article: article || null,
    pageRoute
  }, article ? 'Article found for page' : 'No article found for this page');
}));

// ==================== ADMIN ROUTES ====================

/**
 * GET /api/help/admin/articles
 * Get all articles (including unpublished) - Admin only
 */
router.get('/admin/articles', [
  auth(['MANAGE_HELP_ARTICLES']),
  readOperationsLimiter,
  query('category').optional({ checkFalsy: true }).trim(),
  query('published').optional({ checkFalsy: true }).isBoolean().toBoolean(),
  query('context').optional({ checkFalsy: true }).isIn(['app_help', 'line'])
], catchAsync(async (req, res) => {
  // The rules above were declared but never checked
  const inputErrors = validationResult(req);
  if (!inputErrors.isEmpty()) {
    throw APIError.validation('Validation error', inputErrors.array());
  }

  const { category, published, context } = req.query;
  
  const filter = {};
  if (category) filter.category = category;
  // (an empty ?published= means no filter)
  if (published !== undefined && published !== '') filter.isPublished = published === true || published === 'true';
  if (context) filter.context = context;

  const articles = await HelpArticle.find(filter)
    .sort({ category: 1, order: 1 })
    .populate('createdBy', 'name')
    .populate('updatedBy', 'name')
    .populate('allowedRoles', 'name');

  responsePatterns.success(res, {
    articles,
    count: articles.length
  }, 'Admin articles retrieved successfully');
}));

/**
 * GET /api/help/admin/articles/:id
 * Get single article by ID - Admin only
 */
router.get('/admin/articles/:id', [
  auth(['MANAGE_HELP_ARTICLES']),
  readOperationsLimiter,
  param('id').isMongoId().withMessage('Invalid article ID')
], catchAsync(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw APIError.validation('Invalid article ID', errors.array());
  }

  const article = await HelpArticle.findById(req.params.id)
    .populate('createdBy', 'name')
    .populate('updatedBy', 'name')
    .populate('allowedRoles', 'name');

  if (!article) {
    throw APIError.notFound('Help article not found');
  }

  responsePatterns.success(res, {
    article
  }, 'Article retrieved successfully');
}));

/**
 * POST /api/help/admin/articles
 * Create new help article - Admin only
 */
router.post('/admin/articles', [
  auth(['MANAGE_HELP_ARTICLES']),
  writeOperationsLimiter,
  ...articleValidation
], catchAsync(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw APIError.validation('Invalid article data', errors.array());
  }

  const articleData = {
    ...fromBody(req.body),
    createdBy: req.user.id
  };

  // Generate slug from title if not provided
  if (!articleData.slug && articleData.title) {
    articleData.slug = articleData.title
      .toLowerCase()
      .replace(/[^a-z0-9\s-]/g, '')
      .replace(/\s+/g, '-')
      .replace(/-+/g, '-')
      .trim();
  }

  const article = new HelpArticle(articleData);
  await article.save();

  logger.info('Help article created', {
    articleId: article._id,
    slug: article.slug,
    createdBy: req.user.id
  });

  responsePatterns.success(res, {
    article
  }, 'Article created successfully', 201);
}));

// Before '/admin/articles/:id', which would otherwise take "reorder" for an id
/**
 * PUT /api/help/admin/articles/reorder
 * Reorder articles within a category - Admin only
 */
router.put('/admin/articles/reorder', [
  auth(['MANAGE_HELP_ARTICLES']),
  writeOperationsLimiter,
  body('category').trim().notEmpty().withMessage('Category is required'),
  body('articleIds').isArray({ min: 1 }).withMessage('Article IDs array is required'),
  body('articleIds.*').isMongoId().withMessage('Invalid article ID')
], catchAsync(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw APIError.validation('Invalid reorder data', errors.array());
  }

  const { category, articleIds } = req.body;

  // Update order for each article
  const bulkOps = articleIds.map((id, index) => ({
    updateOne: {
      filter: { _id: id, category },
      update: { $set: { order: index } }
    }
  }));

  await HelpArticle.bulkWrite(bulkOps);

  logger.info('Help articles reordered', {
    category,
    articleCount: articleIds.length,
    reorderedBy: req.user.id
  });

  responsePatterns.success(res, {}, 'Articles reordered successfully');
}));

/**
 * PUT /api/help/admin/articles/:id
 * Update help article - Admin only
 */
router.put('/admin/articles/:id', [
  auth(['MANAGE_HELP_ARTICLES']),
  writeOperationsLimiter,
  param('id').isMongoId().withMessage('Invalid article ID'),
  ...articleValidation
], catchAsync(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw APIError.validation('Invalid article data', errors.array());
  }

  const article = await HelpArticle.findById(req.params.id);
  if (!article) {
    throw APIError.notFound('Help article not found');
  }

  // A built-in article whose words were changed is the plant's from now on: the app no
  // longer updates it. Publishing, hiding and limiting it to roles don't count as a change.
  const before = helpArticles.contentOf(article);
  Object.assign(article, fromBody(req.body), { updatedBy: req.user.id });
  if (article.builtIn && helpArticles.contentOf(article) !== before) article.changedByPlant = true;
  await article.save();

  logger.info('Help article updated', {
    articleId: article._id,
    slug: article.slug,
    updatedBy: req.user.id
  });

  responsePatterns.success(res, {
    article
  }, 'Article updated successfully');
}));

/**
 * DELETE /api/help/admin/articles/:id
 * Delete help article - Admin only
 */
router.delete('/admin/articles/:id', [
  auth(['MANAGE_HELP_ARTICLES']),
  writeOperationsLimiter,
  param('id').isMongoId().withMessage('Invalid article ID')
], catchAsync(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw APIError.validation('Invalid article ID', errors.array());
  }

  const article = await HelpArticle.findById(req.params.id);
  if (!article) {
    throw APIError.notFound('Help article not found');
  }

  // The next start would bring it back (services/helpArticleService.js)
  if (article.builtIn) {
    throw new APIError({
      status: 409,
      code: 'BUILT_IN_ARTICLE',
      message: 'This article comes with the app and can\'t be deleted. Unpublish it to hide it.'
    });
  }

  // Delete associated screenshots from Cloudinary
  const screenshotIds = article.steps
    .filter(step => step.screenshot?.cloudinaryId)
    .map(step => step.screenshot.cloudinaryId);

  for (const cloudinaryId of screenshotIds) {
    await deleteCloudinaryFile(cloudinaryId, 'help-article-deletion');
  }

  // Removed for good (its screenshots are already gone and its address can be used again);
  // the audit log keeps what it was. This called article.softDelete(), which the model
  // never had: the screenshots were deleted and then the request failed.
  const beforeSnapshot = article.toObject();
  await article.deleteOne();

  auditLog(req, {
    action: 'DELETE',
    category: 'system',
    entityType: 'HelpArticle',
    entityId: article._id,
    entityName: article.title,
    before: beforeSnapshot,
    after: null
  });

  logger.info('Help article deleted', {
    articleId: req.params.id,
    slug: article.slug,
    deletedBy: req.user.id
  });

  responsePatterns.success(res, {}, 'Article deleted successfully');
}));

/**
 * POST /api/help/admin/articles/:id/reset
 * The app's own version of a built-in article again, in place of the plant's changes
 */
router.post('/admin/articles/:id/reset', [
  auth(['MANAGE_HELP_ARTICLES']),
  writeOperationsLimiter,
  param('id').isMongoId().withMessage('Invalid article ID')
], catchAsync(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw APIError.validation('Invalid article ID', errors.array());
  }

  const article = await HelpArticle.findById(req.params.id);
  if (!article) {
    throw APIError.notFound('Help article not found');
  }

  const beforeSnapshot = article.toObject();
  const restored = await helpArticles.resetToBuiltIn(article);

  auditLog(req, {
    action: 'UPDATE',
    category: 'system',
    entityType: 'HelpArticle',
    entityId: article._id,
    entityName: restored.title,
    before: { title: beforeSnapshot.title, overview: beforeSnapshot.overview },
    after: { title: restored.title, overview: restored.overview, restored: true }
  });

  responsePatterns.success(res, { article: restored }, 'The app\'s version is back');
}));

/**
 * POST /api/help/admin/articles/:id/screenshot
 * Upload screenshot for article step - Admin only
 */
router.post('/admin/articles/:id/screenshot', [
  auth(['MANAGE_HELP_ARTICLES']),
  writeOperationsLimiter,
  param('id').isMongoId().withMessage('Invalid article ID'),
  upload.single('screenshot')
], catchAsync(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    await cleanupUploadedFiles(req.file ? [req.file] : [], 'help-screenshot-validation');
    throw APIError.validation('Invalid article ID', errors.array());
  }

  if (!req.file) {
    throw APIError.validation('Screenshot file is required');
  }

  const article = await HelpArticle.findById(req.params.id);
  if (!article) {
    await cleanupUploadedFiles([req.file], 'help-screenshot-article-not-found');
    throw APIError.notFound('Help article not found');
  }

  const screenshotData = processFileMetadata(req.file);

  logger.info('Help article screenshot uploaded', {
    articleId: article._id,
    cloudinaryId: screenshotData.cloudinaryId,
    uploadedBy: req.user.id
  });

  responsePatterns.success(res, {
    screenshot: {
      url: screenshotData.cloudinaryUrl || screenshotData.url,
      cloudinaryId: screenshotData.cloudinaryId,
      alt: req.body.alt || ''
    }
  }, 'Screenshot uploaded successfully');
}));

/**
 * DELETE /api/help/admin/screenshot/:cloudinaryId
 * Delete a screenshot from Cloudinary - Admin only
 */
router.delete('/admin/screenshot/:cloudinaryId', [
  auth(['MANAGE_HELP_ARTICLES']),
  writeOperationsLimiter,
  param('cloudinaryId').trim().notEmpty().withMessage('Cloudinary ID is required')
], catchAsync(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw APIError.validation('Invalid Cloudinary ID', errors.array());
  }

  const { cloudinaryId } = req.params;
  // Only a Help screenshot: never another kind of stored file
  if (!isOwnUpload(cloudinaryId, 'staysolved-help', 'help-screenshot')) throw APIError.validation('That is not a Help screenshot');
  const success = await deleteCloudinaryFile(cloudinaryId, 'help-screenshot-deletion');

  if (!success) {
    throw APIError.operationFailed('Failed to delete screenshot');
  }

  logger.info('Help article screenshot deleted', {
    cloudinaryId,
    deletedBy: req.user.id
  });

  responsePatterns.success(res, {}, 'Screenshot deleted successfully');
}));

module.exports = router;
