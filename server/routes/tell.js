// routes/tell.js
// Who is told (services/tellService.js): the rules the plant writes, what was sent, and
// what a person was told in the app.
const express = require('express');
const router = express.Router();
const { auth } = require('../middleware/auth');
const { readOperationsLimiter, writeOperationsLimiter } = require('../utils/rateLimitUtils');
const responsePatterns = require('../utils/responseHelper');
const { catchAsync } = require('../utils/APIError');
const { auditLog } = require('../utils/auditLogger');
const tellService = require('../services/tellService');

router.use(readOperationsLimiter);
const manage = [writeOperationsLimiter, auth(['MANAGE_TELL_RULES'])];

// What I was told in the app, and how many I have not read
router.get('/mine', auth(), catchAsync(async (req, res) => {
  responsePatterns.success(res, await tellService.mine(req.user.id, { limit: req.query.limit }), 'Notices');
}));
router.post('/mine/seen', [writeOperationsLimiter, auth()], catchAsync(async (req, res) => {
  await tellService.seen(req.user.id);
  responsePatterns.success(res, null, 'Read');
}));
// How I am told: { app?: boolean, email?: boolean }
router.put('/mine/choice', [writeOperationsLimiter, auth()], catchAsync(async (req, res) => {
  responsePatterns.success(res, { tell: await tellService.myChoice(req.user.id, req.body) }, 'Kept');
}));

// The rules, the events a rule can be for, and the plant's own channels that are set up
router.get('/rules', auth(['MANAGE_TELL_RULES']), catchAsync(async (req, res) => {
  responsePatterns.success(res, {
    rules: await tellService.rules(), events: tellService.events(), choices: await tellService.choices(),
    plantChannels: await require('../services/channelService').ready().then(() => require('../services/alertService').channels()), email: require('../services/emailService').isEnabled === true
  }, 'Rules');
}));
router.post('/rules', manage, catchAsync(async (req, res) => {
  const rule = await tellService.saveRule(null, req.body || {}, req.user);
  auditLog(req, { action: 'CREATE', category: 'system', entityType: 'TellRule', entityId: rule._id, entityName: rule.name, after: { event: rule.event, channels: rule.channels } });
  responsePatterns.created(res, rule, 'Rule added');
}));
router.put('/rules/:id', manage, catchAsync(async (req, res) => {
  const rule = await tellService.saveRule(req.params.id, req.body || {}, req.user);
  auditLog(req, { action: 'UPDATE', category: 'system', entityType: 'TellRule', entityId: rule._id, entityName: rule.name, after: { event: rule.event, channels: rule.channels, isActive: rule.switchedOffAt == null } });
  responsePatterns.success(res, rule, 'Rule saved');
}));
router.delete('/rules/:id', manage, catchAsync(async (req, res) => {
  await tellService.removeRule(req.params.id);
  auditLog(req, { action: 'DELETE', category: 'system', entityType: 'TellRule', entityId: req.params.id });
  responsePatterns.success(res, null, 'Rule removed');
}));

// Who is on call for each trade, this week and next (anyone signed in reads it); a
// supervisor says who: { trade, week, person }
router.get('/on-call', auth(), catchAsync(async (req, res) => {
  const people = req.user.hasPermission('MANAGE_ON_CALL')
    ? await require('../models/User').find({ deletedAt: null, isDisplayAccount: { $ne: true } }).select('name trades').sort({ name: 1 }).lean()
    : [];
  responsePatterns.success(res, { ...(await tellService.onCall()), people }, 'On call');
}));
router.put('/on-call', [writeOperationsLimiter, auth(['MANAGE_ON_CALL'])], catchAsync(async (req, res) => {
  const set = await tellService.setOnCall(req.body || {}, req.user);
  auditLog(req, { action: 'UPDATE', category: 'system', entityType: 'OnCall', entityId: req.body?.trade, after: { week: req.body?.week, person: set?.person?.name || null } });
  responsePatterns.success(res, await tellService.onCall(), 'On call saved');
}));

// The plant's own channels: whether each is set, where from, and its value masked. Setting
// one points the server at an address, so it has a permission of its own.
router.get('/channels', auth(['MANAGE_TELL_CHANNELS']), catchAsync(async (req, res) => {
  responsePatterns.success(res, { channels: await require('../services/channelService').status() }, 'Channels');
}));
// { url } / { url, secret } / { token, chat }; every box empty: the app holds nothing for it
router.put('/channels/:name', [writeOperationsLimiter, auth(['MANAGE_TELL_CHANNELS'])], catchAsync(async (req, res) => {
  const channels = await require('../services/channelService').save(req.params.name, req.body || {}, req.user);
  auditLog(req, { action: 'UPDATE', category: 'system', entityType: 'ChannelSettings', entityName: req.params.name, after: { set: channels.find(one => one.name === req.params.name)?.from === 'app' } });
  responsePatterns.success(res, { channels }, 'Channel saved');
}));
// Send a test to one channel and say whether it went
router.post('/channels/:name/test', [writeOperationsLimiter, auth(['MANAGE_TELL_CHANNELS'])], catchAsync(async (req, res) => {
  responsePatterns.success(res, await require('../services/alertService').test(req.params.name, req.user.name), 'Test sent');
}));

// What was sent: to whom, by which channel, what failed (?failed=true)
router.get('/sent', auth(['MANAGE_TELL_RULES']), catchAsync(async (req, res) => {
  responsePatterns.success(res, { notices: await tellService.sent({ failed: req.query.failed === 'true', limit: req.query.limit }) }, 'Sent');
}));

module.exports = router;
