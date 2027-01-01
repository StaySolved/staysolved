// utils/namedListRoutes.js
// The four routes of a short list of the plant's own names: the families products sit in,
// the places a tooling can be while it is out, the stages of a product or a tooling.
// List (each with how many things use it), add, rename, remove. One name once, whatever
// the capitals. The module that owns the list says who may read and who may change it,
// what else an item holds, how its use is counted and what a removal does to what uses it.

const { body, param } = require('express-validator');
const { auth, authAny } = require('../middleware/auth');
const responsePatterns = require('./responseHelper');
const { APIError, catchAsync } = require('./APIError');
const { auditLog } = require('./auditLogger');
const { namesRule } = require('./namesRule');
const { validateRequest } = require('./assetCrudHelpers');
const { writeOperationsLimiter } = require('./rateLimitUtils');

/**
 * @param {import('express').Router} router
 * @param {object} list
 * @param {string} list.path - e.g. '/families' (mounted before the routes that take an id)
 * @param {import('mongoose').Model} list.Model - with `name` (unique), names, softDelete
 * @param {string} list.what - the word for one item in messages: "family", "status", "stage"
 * @param {string} list.key - the key of the list in the answer: "families"
 * @param {string} list.countKey - the key of an item's count in the answer: "products"
 * @param {string[]} list.viewers - permissions of which one is enough to read it
 * @param {string[]} list.managers - permissions needed to change it
 * @param {(userId: string) => Promise<object[]>} [list.read] - the items, in order (default: by name)
 * @param {() => Promise<Map<string, number>>} list.counts - how many things use each, by id
 * @param {import('express-validator').ValidationChain[]} [list.rules] - for what else an item holds
 * @param {(body: object) => object} [list.fields] - what else an item holds, from the request
 * @param {(item: object, userId: string) => Promise<object>} list.onRemove - what a removal
 *   does to what uses the item (or throws to refuse); what it returns is the answer
 */
function namedListRoutes(router, { path, Model, what, key, countKey, viewers, managers, read, counts, rules = [], fields = () => ({}), onRemove }) {
  const entityType = Model.modelName;
  const Word = `${what.charAt(0).toUpperCase()}${what.slice(1)}`;
  const itemRules = [
    body('name').trim().isLength({ min: 1, max: 50 }).withMessage(`A ${what} needs a name of up to 50 characters`),
    ...rules,
    namesRule,
    validateRequest
  ];
  const idRule = param('itemId').isMongoId().withMessage(`Invalid ${what} ID`);
  const refuseIfNamed = async (name, exceptId) => {
    const existing = await Model.findOne({ name, ...(exceptId && { _id: { $ne: exceptId } }) }).collation({ locale: 'en', strength: 2 });
    if (existing) throw APIError.conflict(`A ${what} with this name already exists`);
  };
  const items = userId => (read ? read(userId) : Model.find({}).select('-__v').sort({ name: 1 }).lean());
  const found = async (id) => {
    const item = await Model.findById(id);
    if (!item) throw APIError.notFound(`${Word} not found`);
    return item;
  };

  router.get(path, authAny(viewers), catchAsync(async (req, res) => {
    const [list, used] = await Promise.all([items(req.user.id), counts()]);
    responsePatterns.success(res, {
      [key]: list.map(item => ({ ...item, [countKey]: used.get(String(item._id)) || 0 }))
    }, `${Word} list retrieved successfully`);
  }));

  router.post(path, [writeOperationsLimiter, auth(managers), ...itemRules], catchAsync(async (req, res) => {
    // (reading the list first writes what the plant starts with, where it starts with any)
    const before = await items(req.user.id);
    await refuseIfNamed(req.body.name);
    const item = new Model({ name: req.body.name, ...fields(req.body), ...(Model.schema.path('order') && { order: before.length }), addedBy: req.user.id });
    item.setNames(req.body.names);
    await item.save();
    auditLog(req, { action: 'CREATE', category: 'asset', entityType, entityId: item._id, entityName: item.name, after: { name: item.name, ...fields(req.body) } });
    responsePatterns.created(res, item, `${Word} created successfully`);
  }));

  router.put(`${path}/:itemId`, [writeOperationsLimiter, auth(managers), idRule, ...itemRules], catchAsync(async (req, res) => {
    const item = await found(req.params.itemId);
    await refuseIfNamed(req.body.name, item._id);
    const before = { name: item.name, ...fields(item) };
    item.name = req.body.name;
    Object.assign(item, fields(req.body));
    item.setNames(req.body.names);
    await item.save();
    auditLog(req, { action: 'UPDATE', category: 'asset', entityType, entityId: item._id, entityName: item.name, before, after: { name: item.name, ...fields(req.body) } });
    responsePatterns.success(res, item, `${Word} updated successfully`);
  }));

  router.delete(`${path}/:itemId`, [writeOperationsLimiter, auth(managers), idRule, validateRequest], catchAsync(async (req, res) => {
    const item = await found(req.params.itemId);
    const left = await onRemove(item, req.user.id);
    await item.softDelete(req.user.id);
    auditLog(req, { action: 'DELETE', category: 'asset', entityType, entityId: item._id, entityName: item.name, before: { name: item.name, ...left } });
    responsePatterns.success(res, left, `${Word} deleted successfully`);
  }));
}

module.exports = { namedListRoutes };
