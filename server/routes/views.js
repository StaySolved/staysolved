// routes/views.js
// Views (services/viewService.js): how a person left a page, their own saved views, and
// the view a role opens a page on.
const express = require('express');
const router = express.Router();
const { auth } = require('../middleware/auth');
const { readOperationsLimiter, writeOperationsLimiter } = require('../utils/rateLimitUtils');
const responsePatterns = require('../utils/responseHelper');
const { catchAsync } = require('../utils/APIError');
const viewService = require('../services/viewService');

router.use(readOperationsLimiter);
const mine = [writeOperationsLimiter, auth()];

// What I have for a page: ?page=/issue-analytics
router.get('/', auth(), catchAsync(async (req, res) => {
  responsePatterns.success(res, await viewService.forPage(req.user, req.query.page), 'Views');
}));
// Keep a view of my own: { page, name, query }
router.post('/', mine, catchAsync(async (req, res) => {
  responsePatterns.created(res, await viewService.saveNamed(req.user, req.body || {}), 'View kept');
}));
router.delete('/:id', mine, catchAsync(async (req, res) => {
  await viewService.removeNamed(req.user, req.params.id);
  responsePatterns.success(res, null, 'View removed');
}));
// When one of my views is sent to me: { every: 'day' | 'week' | null, weekday?, hour? }
router.put('/:id/schedule', mine, catchAsync(async (req, res) => {
  responsePatterns.success(res, await viewService.setSchedule(req.user, req.params.id, req.body || {}), 'Kept');
}));
// How I left a page: { page, query }
router.put('/last', mine, catchAsync(async (req, res) => {
  await viewService.leave(req.user, req.body || {});
  responsePatterns.success(res, null, 'Kept');
}));

// The view a role opens a page on (whoever manages roles): { page, role, query } (query null: none)
router.get('/roles', auth(['MANAGE_ROLES']), catchAsync(async (req, res) => {
  responsePatterns.success(res, { defaults: await viewService.roleDefaults(req.query.page) }, 'Role views');
}));
router.put('/roles', [writeOperationsLimiter, auth(['MANAGE_ROLES'])], catchAsync(async (req, res) => {
  responsePatterns.success(res, await viewService.setRoleDefault(req.body || {}), 'Role view kept');
}));

module.exports = router;
