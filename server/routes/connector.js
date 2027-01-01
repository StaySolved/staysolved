// routes/connector.js
// The Claude connector's tokens (services/connectorService.js): an administrator makes a
// token for one person, sees it once, and can revoke it. Mounted at /api/connector, behind
// the claude_connector module switch.

const express = require('express');
const { refuseBeyondPerson } = require('../services/reachService');
const router = express.Router();
const { validationResult, body, param } = require('express-validator');
const { auth } = require('../middleware/auth');
const { readOperationsLimiter, writeOperationsLimiter } = require('../utils/rateLimitUtils');
const responsePatterns = require('../utils/responseHelper');
const { APIError, catchAsync } = require('../utils/APIError');
const { auditLog } = require('../utils/auditLogger');
const connector = require('../services/connectorService');
const User = require('../models/User');

const checked = (req) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) throw APIError.validation('Validation error', errors.array());
};

/** A token as the list shows it: who it acts as, never the token or its hash */
const forList = token => ({
  _id: token._id,
  label: token.label,
  hint: token.hint,
  user: token.user ? { _id: token.user._id, name: token.user.name } : null,
  createdBy: token.createdBy?.name || null,
  createdAt: token.createdAt,
  lastUsedAt: token.lastUsedAt,
  revokedAt: token.revokedAt
});

// GET /api/connector/tokens
router.get('/tokens', [
  auth(['MANAGE_CONNECTOR_TOKENS']),
  readOperationsLimiter
], catchAsync(async (req, res) => {
  const tokens = await connector.listTokens();
  responsePatterns.success(res, {
    tokens: tokens.map(forList),
    // What the administrator tells people the connector can read
    tools: connector.TOOLS.map(tool => ({ name: tool.name, title: tool.title }))
  });
}));

// GET /api/connector/people: who a token can be made for (name and role, nothing else)
router.get('/people', [
  auth(['MANAGE_CONNECTOR_TOKENS']),
  readOperationsLimiter
], catchAsync(async (req, res) => {
  const users = await User.find({}).select('name dynamicRole').populate('dynamicRole', 'name').sort({ name: 1 }).lean();
  responsePatterns.success(res, {
    people: users.map(user => ({ _id: user._id, name: user.name, role: user.dynamicRole?.name || '' }))
  });
}));

// POST /api/connector/tokens: the answer is the only time the token is shown
router.post('/tokens', [
  auth(['MANAGE_CONNECTOR_TOKENS']),
  writeOperationsLimiter,
  body('userId').isMongoId().withMessage('Pick a person'),
  body('label').optional().trim().isLength({ max: 100 }).withMessage('Label cannot exceed 100 characters')
], catchAsync(async (req, res) => {
  checked(req);
  // A token acts as its person: nobody makes one for someone who holds more than they do
  await refuseBeyondPerson(req, req.body.userId);
  const { token, record } = await connector.makeToken({ userId: req.body.userId, label: req.body.label, createdBy: req.user.id });
  const [saved] = (await connector.listTokens()).filter(t => String(t._id) === String(record._id));

  auditLog(req, {
    action: 'CREATE',
    category: 'system',
    entityType: 'ConnectorToken',
    entityId: record._id,
    entityName: saved.user?.name || null,
    after: { user: String(record.user), label: record.label }
  });

  responsePatterns.created(res, { token, record: forList(saved) }, 'Token made. Copy it now: it is not shown again.');
}));

// DELETE /api/connector/tokens/:id: revoke
router.delete('/tokens/:id', [
  auth(['MANAGE_CONNECTOR_TOKENS']),
  writeOperationsLimiter,
  param('id').isMongoId().withMessage('Invalid token ID')
], catchAsync(async (req, res) => {
  checked(req);
  const record = await connector.revokeToken(req.params.id, req.user.id);

  auditLog(req, {
    action: 'DELETE',
    category: 'system',
    entityType: 'ConnectorToken',
    entityId: record._id,
    entityName: record.user?.name || null,
    after: { revokedAt: record.revokedAt }
  });

  responsePatterns.success(res, null, 'Token revoked');
}));

module.exports = router;
