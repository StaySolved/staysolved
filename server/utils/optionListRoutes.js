// utils/optionListRoutes.js
// The routes of an option list that issues pick from: root causes, actions taken, the
// reasons an issue is set aside. Each is a list of the plant's (config/lists.js), read and
// written through services/listService.js. These routes are the addresses Issue
// Configuration and the forms use; an option is answered as
// { _id, key, label, description, names, order, isActive }.
const { auth } = require('../middleware/auth');
const { readOperationsLimiter, writeOperationsLimiter } = require('./rateLimitUtils');
const responsePatterns = require('./responseHelper');
const { APIError, catchAsync } = require('./APIError');
const { auditLog } = require('./auditLogger');
const { validationResult, body, param } = require('express-validator');
const { namesRule } = require('./namesRule');
const listService = require('../services/listService');
const ListEntry = require('../models/ListEntry');
const { refuseDeleteIfUsed, alreadyExists } = require('../services/optionLists');

const optionRules = [
  body('key').trim().notEmpty().withMessage('Key is required')
    .matches(/^[a-z0-9_]+$/).withMessage('Key can only contain lowercase letters, numbers, and underscores')
    .isLength({ min: 2, max: 50 }).withMessage('Key must be between 2 and 50 characters'),
  body('label').trim().notEmpty().withMessage('Label is required')
    .isLength({ min: 1, max: 100 }).withMessage('Label must be between 1 and 100 characters'),
  body('description').optional().trim().isLength({ max: 500 }).withMessage('Description cannot exceed 500 characters'),
  body('order').optional().isInt({ min: 0 }).withMessage('Order must be a positive integer')
];
const checked = (req) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) throw APIError.validation('Validation error', errors.array());
};
const asOption = entry => ({ _id: entry._id, key: entry.key, label: entry.name, description: entry.description || '', ...(entry.names && { names: entry.names }), order: entry.order, isActive: entry.isActive });

/**
 * The routes of one of the two lists.
 * @param {import('express').Router} router
 * @param {object} list - path ('/root-causes'), list (the list's key), field (the key of
 *   the options in an answer), what ("root cause"), Word ("Root cause"), entity (audit log),
 *   used (which issues use an entry), permission (who changes the list)
 */
function optionListRoutes(router, { path, list, field, what, Word, entity, used, permission }) {
  const manage = auth([permission]);
  const options = async all => (await listService.entries(list, { all })).map(entry => asOption({ ...entry, names: entry.names && Object.keys(entry.names).length ? entry.names : undefined, isActive: entry.switchedOffAt == null }));

  // Everyone signed in reads them: the resolve form offers the active ones
  router.get(path, [auth(), readOperationsLimiter], catchAsync(async (req, res) => {
    responsePatterns.success(res, { [field]: await options(req.query.activeOnly !== 'true'), message: `${Word}s fetched successfully` });
  }));

  router.post(path, [manage, writeOperationsLimiter, ...optionRules, namesRule], catchAsync(async (req, res) => {
    checked(req);
    const { key, label, description, order, names } = req.body;
    // One that was deactivated is to be activated, not added a second time
    const existing = await ListEntry.findOne({ list, key: key.toLowerCase() });
    if (existing) throw alreadyExists(existing, what);
    const made = asOption(await listService.add(list, { key, name: label, description, names, ...(order !== undefined && { order: Number(order) }) }, req.user));
    auditLog(req, { action: 'CREATE', category: 'quality', entityType: entity, entityId: made._id, entityName: made.label, after: { key: made.key, label: made.label, description: made.description } });
    responsePatterns.created(res, made, `${Word} added successfully`);
  }));

  // Several at once: [{ key, label, description? }]; the ones whose key is there already are skipped
  router.post(`${path}/bulk`, [
    manage, writeOperationsLimiter,
    body(field).isArray({ min: 1, max: 100 }).withMessage(`Send 1 to 100 ${what}s`),
    body(`${field}.*.key`).trim().notEmpty().matches(/^[a-z0-9_]+$/).isLength({ min: 2, max: 50 }).withMessage('Each needs a key of lowercase letters, numbers and underscores'),
    body(`${field}.*.label`).trim().notEmpty().isLength({ min: 1, max: 100 }).withMessage('Each needs a label of up to 100 characters')
  ], catchAsync(async (req, res) => {
    checked(req);
    const sent = [...new Map(req.body[field].map(item => [String(item.key).toLowerCase().trim(), item])).values()];
    const there = new Set((await ListEntry.find({ list }).setOptions({ includeDeleted: true }).select('key name').lean()).flatMap(entry => [entry.key, entry.name.toLowerCase()]));
    const fresh = sent.filter(item => !there.has(String(item.key).toLowerCase().trim()) && !there.has(String(item.label).trim().toLowerCase()));
    if (!fresh.length) throw APIError.conflict(`All ${what}s already exist`);
    const made = [];
    for (const item of fresh) made.push(asOption(await listService.add(list, { key: item.key, name: item.label, description: item.description }, req.user)));
    auditLog(req, { action: 'CREATE', category: 'quality', entityType: entity, entityName: `Bulk import (${made.length} ${what}s)`, after: { created: made.length, keys: made.map(option => option.key) } });
    responsePatterns.created(res, { created: made.length, skipped: sent.length - made.length, [field]: made }, `${made.length} ${what}s added successfully`);
  }));

  router.put(`${path}/:id`, [
    manage, writeOperationsLimiter, param('id').isMongoId().withMessage(`Invalid ${what} ID`),
    body('label').optional().trim().isLength({ min: 1, max: 100 }).withMessage('Label must be between 1 and 100 characters'),
    body('description').optional().trim().isLength({ max: 500 }).withMessage('Description cannot exceed 500 characters'),
    body('order').optional().isInt({ min: 0 }).withMessage('Order must be a positive integer'),
    body('isActive').optional().isBoolean().withMessage('isActive must be true or false'),
    namesRule
  ], catchAsync(async (req, res) => {
    checked(req);
    const { label, description, order, isActive, names } = req.body;
    const changed = asOption(await listService.change(list, req.params.id, {
      ...(label !== undefined && { name: label }), ...(description !== undefined && { description }),
      ...(order !== undefined && { order: Number(order) }), ...(isActive !== undefined && { isActive: isActive === true || isActive === 'true' }),
      ...(names !== undefined && { names })
    }, req.user).catch((error) => { throw error.status === 404 ? APIError.notFound(`${Word} not found`) : error; }));
    auditLog(req, { action: 'UPDATE', category: 'quality', entityType: entity, entityId: changed._id, entityName: changed.label, after: { label: changed.label, description: changed.description, isActive: changed.isActive } });
    responsePatterns.success(res, changed, `${Word} updated successfully`);
  }));

  // Removed only while no issue uses it: their history needs its name
  router.delete(`${path}/:id`, [manage, writeOperationsLimiter, param('id').isMongoId().withMessage(`Invalid ${what} ID`)], catchAsync(async (req, res) => {
    checked(req);
    const entry = await ListEntry.findOne({ _id: req.params.id, list });
    if (!entry) throw APIError.notFound(`${Word} not found`);
    await refuseDeleteIfUsed(used(entry), what);
    await listService.remove(list, entry._id, req.user);
    auditLog(req, { action: 'DELETE', category: 'quality', entityType: entity, entityId: entry._id, entityName: entry.name, before: { key: entry.key, label: entry.name } });
    responsePatterns.success(res, null, `${Word} deleted successfully`);
  }));
}

module.exports = { optionListRoutes };
