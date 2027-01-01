// routes/productManagement.js
// Products, and the families they sit in. A product goes on a line directly; the toolings
// that make it are optional (many lines run none). What goes with what is stored once, on
// the product (services/whatRuns.js has the look-ups the other way round).
const express = require('express');
const router = express.Router();
const { validationChains } = require('../utils/validationRules');
const { auth, authAny } = require('../middleware/auth');
const { genericLimiter } = require('../utils/rateLimitUtils');
const responsePatterns = require('../utils/responseHelper');
const { APIError, catchAsync } = require('../utils/APIError');
const { logger } = require('../utils/errorHandler');
const { auditLog } = require('../utils/auditLogger');
const { body } = require('express-validator');
const { namesRule } = require('../utils/namesRule');
const { CLASSIFICATION_LEVELS } = require('../config/classificationConfig');

const Product = require('../models/Product');
const ProductFamily = require('../models/ProductFamily');
const Stage = require('../models/Stage');
const Tooling = require('../models/Tooling');
const Line = require('../models/Line');

const {
  validateRequest,
  validateAssociatedEntities,
  buildSearchCriteria
} = require('../utils/assetCrudHelpers');
const { productRenamed } = require('../services/issueRefs');
const { namedListRoutes } = require('../utils/namedListRoutes');
const { importProducts } = require('../services/productImport');
const { stages } = require('../services/whatRuns');
const formService = require('../services/formService');
const { STAGE_KIND } = require('../constants/statusEnums');

// Apply rate limiting
router.use(genericLimiter);

const forAudit = product => ({
  productName: product.productName,
  associatedToolings: product.associatedToolings,
  associatedLines: product.associatedLines,
  family: product.family,
  stage: product.stage,
  revision: product.revision
});

// ==================== FAMILIES AND STAGES ====================
// Two short lists of the plant's own names (before the routes that take a product's id)

/** How many things name each item of a list, as a Map by id: products by `field`, toolings too where asked */
async function usedBy(field, withToolings = false) {
  const group = Model => Model.aggregate([{ $match: { [field]: { $ne: null } } }, { $group: { _id: `$${field}`, count: { $sum: 1 } } }]);
  const counts = new Map();
  for (const row of [...await group(Product), ...(withToolings ? await group(Tooling) : [])]) {
    counts.set(String(row._id), (counts.get(String(row._id)) || 0) + row.count);
  }
  return counts;
}

// The families products sit in. Removing one takes no product with it: its products are
// left in no family.
namedListRoutes(router, {
  path: '/families',
  Model: ProductFamily,
  what: 'family',
  key: 'families',
  countKey: 'products',
  viewers: ['MANAGE_PRODUCTS', 'VIEW_PRODUCTS'],
  managers: ['MANAGE_PRODUCTS'],
  counts: () => usedBy('family'),
  onRemove: async (family) => {
    const left = await Product.updateMany({ family: family._id }, { $set: { family: null } });
    return { productsLeftWithoutAFamily: left.modifiedCount };
  }
});

// The stages of a product or a tooling: being introduced (offered only for trial runs) or
// released. A stage that anything is at is not removed: taking it away would release, or
// hold back, what is at it without anyone saying so.
namedListRoutes(router, {
  path: '/stages',
  Model: Stage,
  what: 'stage',
  key: 'stages',
  countKey: 'inUse',
  viewers: ['MANAGE_PRODUCTS', 'VIEW_PRODUCTS', 'MANAGE_TOOLING', 'VIEW_TOOLING'],
  managers: ['MANAGE_PRODUCTS'],
  read: userId => stages(userId),
  counts: () => usedBy('stage', true),
  rules: [body('kind').isIn(STAGE_KIND.values).withMessage('A stage is one where a thing is being introduced, or one where it is released')],
  fields: ({ kind }) => ({ kind }),
  onRemove: async (stage) => {
    const [products, toolings] = await Promise.all([Product.countDocuments({ stage: stage._id }), Tooling.countDocuments({ stage: stage._id })]);
    if (products + toolings > 0) {
      throw APIError.conflict(`${products + toolings} thing${products + toolings === 1 ? ' is' : 's are'} at this stage. Move ${products + toolings === 1 ? 'it' : 'them'} to another stage first.`, { reason: 'STAGE_IN_USE', count: products + toolings });
    }
    return {};
  }
});

// ==================== PRODUCTS FROM A FILE ====================

// Products from a spreadsheet's rows: each is checked and answered by itself (added, already
// there, or refused with a reason). With check: true nothing is saved.
const MAX_IMPORT_ROWS = 2000;
router.post('/import', [
  auth(['MANAGE_PRODUCTS']),
  body('rows').isArray({ min: 1, max: MAX_IMPORT_ROWS }).withMessage(`rows must hold 1 to ${MAX_IMPORT_ROWS} rows`),
  body('rows.*').isObject().withMessage('A row is an object'),
  ...['name', 'revision', 'family', 'stage', 'lines', 'toolings'].map(column =>
    body(`rows.*.${column}`).optional({ nullable: true }).isString().withMessage(`${column} is text`).isLength({ max: 600 }).withMessage(`${column} is too long`)),
  body('check').optional().isBoolean().withMessage('check is true or false'),
  validateRequest
], catchAsync(async (req, res) => {
  const save = req.body.check !== true && req.body.check !== 'true';
  const rows = req.body.rows.map((row, i) => ({ ...row, line: Number.isInteger(row.line) ? row.line : i + 2 }));
  const result = await importProducts(rows, { save, userId: req.user.id });
  if (save && result.added > 0) {
    auditLog(req, {
      action: 'CREATE',
      category: 'asset',
      entityType: 'Product',
      entityName: 'Products brought in from a file',
      after: { added: result.added, alreadyThere: result.same, refused: result.refused }
    });
  }
  responsePatterns.success(res, result, save ? 'Products brought in' : 'File checked');
}));

// ==================== PRODUCTS ====================

// What a product's form sends beside its name: a family (or none), a stage (or none) and a revision
const productRules = [
  ...validationChains.createOrUpdateProduct,
  body('family').optional({ nullable: true }).isMongoId().withMessage('Invalid family'),
  body('stage').optional({ nullable: true }).isMongoId().withMessage('Invalid stage'),
  body('revision').optional({ nullable: true }).isString().withMessage('A revision is text').trim().isLength({ max: 30 }).withMessage('A revision is up to 30 characters'),
  body('classification').optional().isIn(CLASSIFICATION_LEVELS),
  namesRule,
  validateRequest
];

/** The lines, toolings, family and stage a product names must exist */
async function checkWhatItNames({ associatedToolings, associatedLines, family, stage }) {
  await validateAssociatedEntities(associatedToolings, Tooling, 'tooling');
  await validateAssociatedEntities(associatedLines, Line, 'line');
  if (family && !(await ProductFamily.exists({ _id: family }))) throw APIError.validation('That family was not found');
  if (stage && !(await Stage.exists({ _id: stage }))) throw APIError.validation('That stage was not found');
}

// The limits the plant's products have, by name: what a check's reading can follow.
// Whoever writes checks reads it too.
router.get('/limits', authAny(['MANAGE_PRODUCTS', 'VIEW_PRODUCTS', 'MANAGE_CHECKS']), catchAsync(async (req, res) => {
  responsePatterns.success(res, { limits: await require('../services/limitService').names() }, 'Limits');
}));

// A product's own limits, stored here once: { limits: [{ key?, name, unit?, min?, max?, warnMin?, warnMax? }] }
router.put('/:productId/limits', auth(['MANAGE_PRODUCTS']), catchAsync(async (req, res) => {
  const limits = await require('../services/limitService').save(req.params.productId, req.body?.limits);
  auditLog(req, { action: 'UPDATE', category: 'asset', entityType: 'Product', entityId: req.params.productId, after: { limits: limits.map(limit => limit.name) } });
  responsePatterns.success(res, { limits }, 'Limits saved');
}));

// Get all products
router.get('/',
  authAny(['MANAGE_PRODUCTS', 'VIEW_PRODUCTS']),
  catchAsync(async (req, res) => {
    const searchCriteria = await buildSearchCriteria(req.query, 'productName', [
      { model: Tooling, nameField: 'name', associationField: 'associatedToolings', queryParam: 'tooling' },
      { model: Line, nameField: 'name', associationField: 'associatedLines', queryParam: 'line' }
    ]);

    const products = await Product.find(searchCriteria)
      .sort({ createdAt: -1 })
      .populate('associatedToolings', 'name names')
      .populate('associatedLines', 'name names')
      .populate('family', 'name names')
      .populate('stage', 'name names kind')
      .populate('addedBy', 'name')
      .lean();

    const filtered = products;

    logger.info('Products retrieved successfully', {
      userId: req.user.id,
      totalResults: filtered.length
    });

    responsePatterns.success(res, {
      products: filtered,
      totalProducts: filtered.length,
      message: `${filtered.length} products loaded`
    }, 'Products retrieved successfully');
}));

// Add a new product
router.post('/', [auth(['MANAGE_PRODUCTS']), ...productRules], catchAsync(async (req, res) => {
  const { productName, associatedToolings = [], associatedLines = [], family = null, stage = null, revision = '' } = req.body;

  // Check only active products for name conflict
  const existingProduct = await Product.findOne({ productName, deletedAt: null });
  if (existingProduct) {
    throw APIError.conflict('Product already exists');
  }
  await checkWhatItNames({ associatedToolings, associatedLines, family, stage });

  const product = new Product({
    productName,
    associatedToolings,
    associatedLines,
    family: family || null,
    stage: stage || null,
    revision: revision || '',
    // The plant's own fields, and the form's fields it made needed
    answers: await formService.onSave('product', req.body, { by: req.user.id }),
    addedBy: req.user.id,
    ...(req.body.classification && {
      classification: req.body.classification,
      classifiedBy: req.user.id,
      classifiedAt: new Date()
    })
  });
  product.setNames(req.body.names);
  await product.save();

  logger.info('Product created successfully', {
    userId: req.user.id,
    productId: product._id,
    productName: product.productName
  });

  auditLog(req, {
    action: 'CREATE',
    category: 'asset',
    entityType: 'Product',
    entityId: product._id,
    entityName: product.productName,
    after: forAudit(product)
  });

  responsePatterns.created(res, product, 'Product created successfully');
}));

// Update a product
router.put('/:productId', [auth(['MANAGE_PRODUCTS']), ...productRules], catchAsync(async (req, res) => {
  const { productId } = req.params;
  const { productName, associatedToolings = [], associatedLines = [] } = req.body;

  const product = await Product.findOne({ _id: productId, deletedAt: null });
  if (!product) {
    throw APIError.productNotFound('Product not found');
  }

  // Snapshot before state for audit
  const before = forAudit(product);

  const nameChanged = productName !== product.productName;
  const oldName = product.productName;

  if (nameChanged) {
    const existingProduct = await Product.findOne({
      productName,
      _id: { $ne: productId },
      deletedAt: null
    });

    if (existingProduct) {
      throw APIError.conflict('Product name already exists');
    }
  }
  await checkWhatItNames({ associatedToolings, associatedLines, family: req.body.family, stage: req.body.stage });

  product.productName = productName;
  product.associatedToolings = associatedToolings;
  product.associatedLines = associatedLines;
  // Left out: the family, the stage and the revision stay as they are
  if (req.body.family !== undefined) product.family = req.body.family || null;
  if (req.body.stage !== undefined) product.stage = req.body.stage || null;
  if (req.body.revision !== undefined) product.revision = req.body.revision || '';
  product.answers = await formService.onSave('product', req.body, {
    was: product.toObject().answers,
    by: req.user.id,
    values: { family: product.family, stage: product.stage, revision: product.revision, associatedToolings }
  });
  if (req.body.classification) {
    product.classification = req.body.classification;
    product.classifiedBy = req.user.id;
    product.classifiedAt = new Date();
  }

  try {
    product.setNames(req.body.names);
    await product.save();

    // Quality holds name it the new way; reports still group it as one
    if (nameChanged) await productRenamed(product._id, oldName, product.productName);

    logger.info('Product updated successfully', {
      userId: req.user.id,
      productId: product._id,
      updatedFields: Object.keys(req.body)
    });

    auditLog(req, {
      action: 'UPDATE',
      category: 'asset',
      entityType: 'Product',
      entityId: product._id,
      entityName: product.productName,
      before,
      after: forAudit(product)
    });

    responsePatterns.success(res, product, 'Product updated successfully');
  } catch (error) {
    if (error.name === 'ValidationError') {
      throw APIError.validation('Invalid values provided');
    }
    throw error;
  }
}));

// Retire a product, or bring it back. A retired product leaves every list people pick from;
// the holds and reports that name it keep it.
const setRetired = retired => catchAsync(async (req, res) => {
  const product = await Product.findById(req.params.productId);
  if (!product) throw APIError.productNotFound('Product not found');
  const was = Boolean(product.switchedOffAt);
  if (was !== retired) {
    product.switchedOffAt = retired ? new Date() : null;
    product.switchedOffBy = retired ? req.user.id : null;
    await product.save();
    auditLog(req, { action: 'UPDATE', category: 'asset', entityType: 'Product', entityId: product._id, entityName: product.productName, before: { retired: was }, after: { retired } });
  }
  responsePatterns.success(res, product, retired ? 'Product retired' : 'Product brought back');
});
router.post('/:productId/retire', auth(['MANAGE_PRODUCTS']), setRetired(true));
router.post('/:productId/bring-back', auth(['MANAGE_PRODUCTS']), setRetired(false));

// Delete a product (soft delete)
router.delete('/:productId',
  auth(['MANAGE_PRODUCTS']),
  catchAsync(async (req, res) => {
    const { productId } = req.params;

    const product = await Product.findOne({ _id: productId, deletedAt: null });
    if (!product) {
      throw APIError.productNotFound('Product not found');
    }

    // A product that a quality hold names stays: the hold needs its name. It is retired instead.
    const held = await require('../models/Hold').countDocuments({ $or: [{ affectedProducts: product._id }, { 'productDispositions.product': product._id }] });
    if (held > 0) {
      throw new APIError({
        status: 409,
        code: 'LINE_HAS_HISTORY',
        message: `${held} quality report${held === 1 ? ' names' : 's name'} '${product.productName}', so it can't be deleted: the history needs its name. Retire it instead.`,
        details: { count: held, name: product.productName }
      });
    }

    // Soft delete the product
    await product.softDelete(req.user.id);

    logger.info('Product deleted successfully', {
      userId: req.user.id,
      productId: productId,
      productName: product.productName
    });

    auditLog(req, {
      action: 'DELETE',
      category: 'asset',
      entityType: 'Product',
      entityId: product._id,
      entityName: product.productName,
      before: forAudit(product)
    });

    responsePatterns.success(res, null, 'Product deleted successfully');
}));

module.exports = router;
