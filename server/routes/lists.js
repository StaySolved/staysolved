// routes/lists.js
// The plant's lists (services/listService.js): the ones the app declares and the ones the
// plant adds. Every signed-in person reads them, because what they pick from follows them;
// each list says who changes it (the service refuses the others).
const express = require('express');
const router = express.Router();
const { auth } = require('../middleware/auth');
const { readOperationsLimiter, writeOperationsLimiter } = require('../utils/rateLimitUtils');
const responsePatterns = require('../utils/responseHelper');
const { catchAsync } = require('../utils/APIError');
const { auditLog } = require('../utils/auditLogger');
const listService = require('../services/listService');

router.use(readOperationsLimiter);
const write = [writeOperationsLimiter, auth()];
const logged = (req, action, entityName, after) => auditLog(req, { action, category: 'system', entityType: 'List', entityName, after });

router.get('/', auth(), catchAsync(async (req, res) => {
  responsePatterns.success(res, { lists: await listService.all(req.user) }, 'Lists');
}));

// A list the plant adds for itself: { name, names? }
router.post('/', write, catchAsync(async (req, res) => {
  const list = await listService.addList(req.body || {}, req.user);
  logged(req, 'CREATE', list.name, { list: list.key });
  responsePatterns.created(res, list, 'List added');
}));
router.put('/:list', write, catchAsync(async (req, res) => {
  const list = await listService.renameList(req.params.list, req.body || {}, req.user);
  logged(req, 'UPDATE', list.name, { list: list.key });
  responsePatterns.success(res, list, 'List renamed');
}));
router.delete('/:list', write, catchAsync(async (req, res) => {
  const { name } = await listService.listOf(req.params.list);
  const left = await listService.removeList(req.params.list, req.user);
  logged(req, 'DELETE', name, { list: req.params.list });
  responsePatterns.success(res, left, 'List removed');
}));

// Its entries: { name, names?, means? }
router.post('/:list/entries', write, catchAsync(async (req, res) => {
  const entry = await listService.add(req.params.list, req.body || {}, req.user);
  logged(req, 'CREATE', entry.name, { list: req.params.list, entry: entry.key, means: entry.means });
  responsePatterns.created(res, entry, 'Entry added');
}));
router.put('/:list/order', write, catchAsync(async (req, res) => {
  responsePatterns.success(res, { entries: await listService.reorder(req.params.list, req.body || {}, req.user) }, 'Order saved');
}));
router.put('/:list/entries/:id', write, catchAsync(async (req, res) => {
  const entry = await listService.change(req.params.list, req.params.id, req.body || {}, req.user);
  logged(req, 'UPDATE', entry.name, { list: req.params.list, entry: entry.key, means: entry.means, isActive: entry.isActive });
  responsePatterns.success(res, entry, 'Entry changed');
}));
router.delete('/:list/entries/:id', write, catchAsync(async (req, res) => {
  const left = await listService.remove(req.params.list, req.params.id, req.user);
  logged(req, 'DELETE', req.params.id, { list: req.params.list });
  responsePatterns.success(res, left, 'Entry removed');
}));

module.exports = router;
