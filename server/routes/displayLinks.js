// routes/displayLinks.js
// Links for wall displays. A link signs one display account in with no password and no
// keyboard (POST /api/auth/display), so a screen on the wall comes back by itself after a
// power cut. The sign-in only reads. A link is shown once, kept as a hash, and can be
// taken back; it is one kind of the tokens services/connectorService.js keeps.
const express = require('express');
const { refuseBeyondPerson } = require('../services/reachService');
const router = express.Router();
const { auth } = require('../middleware/auth');
const { readOperationsLimiter, writeOperationsLimiter } = require('../utils/rateLimitUtils');
const responsePatterns = require('../utils/responseHelper');
const { APIError, catchAsync } = require('../utils/APIError');
const { auditLog } = require('../utils/auditLogger');
const { notOnDemo } = require('../middleware/demoLock');
const connector = require('../services/connectorService');
const User = require('../models/User');

const manage = [
  notOnDemo,
  auth(['MANAGE_DISPLAY_LINKS'])
];
const forList = token => ({
  _id: token._id, label: token.label, hint: token.hint, user: token.user ? { _id: token.user._id, name: token.user.name } : null,
  createdBy: token.createdBy?.name || '', createdAt: token.createdAt, lastUsedAt: token.lastUsedAt, revokedAt: token.revokedAt
});

// { links, accounts: the display accounts a link can be made for, areas: what a display can be narrowed to }
router.get('/', [readOperationsLimiter, ...manage], catchAsync(async (req, res) => {
  const [links, accounts, areas] = await Promise.all([
    connector.listTokens('display'),
    User.find({ deletedAt: null, isDisplayAccount: true }).select('name').sort({ name: 1 }).lean(),
    require('../models/Asset').find({ role: 'area' }).inUse().select('name names').sort({ name: 1 }).lean()
  ]);
  responsePatterns.success(res, { links: links.map(forList), accounts, areas }, 'Display links');
}));

// { userId, label? }: the answer is the only time the link's token is shown
router.post('/', [writeOperationsLimiter, ...manage], catchAsync(async (req, res) => {
  if (!/^[a-f0-9]{24}$/i.test(String(req.body?.userId || ''))) throw APIError.validation('Pick a display account');
  const label = typeof req.body.label === 'string' ? req.body.label.trim().slice(0, 100) : '';
  // A token acts as its person: nobody makes one for someone who holds more than they do
  await refuseBeyondPerson(req, req.body.userId);
  const { token, record } = await connector.makeToken({ userId: req.body.userId, label, createdBy: req.user.id, kind: 'display' });
  const [saved] = (await connector.listTokens('display')).filter(one => String(one._id) === String(record._id));
  auditLog(req, { action: 'CREATE', category: 'system', entityType: 'DisplayLink', entityId: record._id, entityName: saved.user?.name || null, after: { user: String(record.user), label } });
  responsePatterns.created(res, { token, record: forList(saved) }, 'Link made. Copy it now: it is not shown again.');
}));

router.delete('/:id', [writeOperationsLimiter, ...manage], catchAsync(async (req, res) => {
  const mine = /^[a-f0-9]{24}$/i.test(req.params.id) && (await connector.listTokens('display')).some(one => String(one._id) === req.params.id);
  if (!mine) throw APIError.notFound('Link not found');
  const record = await connector.revokeToken(req.params.id, req.user.id);
  auditLog(req, { action: 'DELETE', category: 'system', entityType: 'DisplayLink', entityId: record._id, entityName: record.user?.name || null, after: { revokedAt: record.revokedAt } });
  responsePatterns.success(res, null, 'Link taken back');
}));

module.exports = router;
