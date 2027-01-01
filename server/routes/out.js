// routes/out.js
// The plant's numbers out: a read-only way for a spreadsheet or a reporting
// tool to fetch what the pages show, as one person, with a token that ends by itself.
//   - Off until the plant switches it on (the plant's choice "apiTokens"); never on the demo.
//   - A token is made for a person by whoever holds MANAGE_API_TOKENS, shown once, kept as a
//     hash, with a last day (at most a year) and it can be taken back at any time.
//   - It opens only the addresses below, GET only, with that person's permissions today,
//     120 calls a minute, each call in the audit log. It is not a way into the rest of the API.
//   - Nothing here names a person.

const express = require('express');
const { refuseBeyondPerson } = require('../services/reachService');
const router = express.Router();
const { auth } = require('../middleware/auth');
const { readOperationsLimiter, writeOperationsLimiter, connectorLimiter } = require('../utils/rateLimitUtils');
const responsePatterns = require('../utils/responseHelper');
const { APIError, catchAsync } = require('../utils/APIError');
const { auditLog } = require('../utils/auditLogger');
const { notOnDemo } = require('../middleware/demoLock');
const { requireOption } = require('../services/plantSettingsService');
const { csvText } = require('../utils/csvText');
const connector = require('../services/connectorService');
const User = require('../models/User');

const whileOn = [
  notOnDemo,
  requireOption('apiTokens', 'Read-only tokens are switched off for this plant')
];

// ---------- The tokens (a signed-in person who manages them) ----------

const manage = [...whileOn, auth(['MANAGE_API_TOKENS'])];
const forList = token => ({
  _id: token._id, label: token.label, hint: token.hint, user: token.user ? { _id: token.user._id, name: token.user.name } : null,
  createdBy: token.createdBy?.name || '', createdAt: token.createdAt, lastUsedAt: token.lastUsedAt, expiresAt: token.expiresAt, revokedAt: token.revokedAt
});

router.get('/tokens', [readOperationsLimiter, ...manage], catchAsync(async (req, res) => {
  const [tokens, people] = await Promise.all([
    connector.listTokens('api'),
    User.find({ deletedAt: null, isDisplayAccount: { $ne: true } }).select('name').sort({ name: 1 }).lean()
  ]);
  responsePatterns.success(res, { tokens: tokens.map(forList), people, addresses: Object.keys(DATA).map(name => `/api/out/data/${name}`), maxDays: connector.MAX_API_TOKEN_DAYS });
}));

// { userId, label?, days }: the answer is the only time the token is shown
router.post('/tokens', [writeOperationsLimiter, ...manage], catchAsync(async (req, res) => {
  if (!/^[a-f0-9]{24}$/i.test(String(req.body?.userId || ''))) throw APIError.validation('Pick a person');
  const label = typeof req.body.label === 'string' ? req.body.label.trim().slice(0, 100) : '';
  // A token acts as its person: nobody makes one for someone who holds more than they do
  await refuseBeyondPerson(req, req.body.userId);
  const { token, record } = await connector.makeToken({ userId: req.body.userId, label, createdBy: req.user.id, kind: 'api', days: req.body.days });
  const [saved] = (await connector.listTokens('api')).filter(one => String(one._id) === String(record._id));
  auditLog(req, { action: 'CREATE', category: 'system', entityType: 'ApiToken', entityId: record._id, entityName: saved.user?.name || null, after: { user: String(record.user), label, expiresAt: record.expiresAt } });
  responsePatterns.created(res, { token, record: forList(saved) }, 'Token made. Copy it now: it is not shown again.');
}));

router.delete('/tokens/:id', [writeOperationsLimiter, ...manage], catchAsync(async (req, res) => {
  if (!/^[a-f0-9]{24}$/i.test(req.params.id)) throw APIError.notFound('Token not found');
  const record = await connector.revokeToken(req.params.id, req.user.id);
  auditLog(req, { action: 'DELETE', category: 'system', entityType: 'ApiToken', entityId: record._id, entityName: record.user?.name || null, after: { revokedAt: record.revokedAt } });
  responsePatterns.success(res, null, 'Token taken back');
}));

// ---------- The numbers (a token) ----------

/** The person the request's token acts as */
const tokenAuth = catchAsync(async (req, res, next) => {
  const [scheme, token] = String(req.headers.authorization || '').split(' ');
  if (scheme !== 'Bearer' || !token) {
    res.set('WWW-Authenticate', 'Bearer');
    throw APIError.unauthorized('A read-only token is required');
  }
  req.user = await connector.personForToken(token, 'api');
  next();
});

// Each address: the permission it asks for, what it gives, and (where it is a table) its
// rows and columns for a spreadsheet
const DATA = {
  numbers: {
    permission: 'VIEW_ANALYTICS',
    get: req => require('../services/numberService').numbers({ days: req.query.days }),
    table: data => ({ columns: ['key', 'says', 'unit', 'value', 'before', 'target', 'meets'], rows: data.numbers })
  },
  'line-year': {
    permission: 'VIEW_ANALYTICS',
    get: req => require('../services/lineYearService').year(req.query.lineId),
    table: data => ({ columns: Object.keys(data.months[0]), rows: data.months })
  },
  issues: {
    permission: 'VIEW_ANALYTICS',
    get: async (req) => {
      const { startDate, endDate, lineId, shift } = req.query;
      try {
        const { range, summary, byProblem, byRootCause, byLine, byShift } = await require('../services/issueAnalyticsService').getIssueAnalytics({ startDate, endDate, lineId, shift });
        return { range, summary, byProblem, byRootCause, byLine, byShift };
      } catch (error) {
        if (error instanceof RangeError) throw APIError.badRequest(error.message);
        throw error;
      }
    },
    table: data => ({ columns: ['label', 'count', 'share', 'cumulative'], rows: data.byProblem })
  },
  'checks-trends': {
    permission: 'VIEW_CHECKS',
    get: req => require('../services/checkService').trends({ kind: req.query.kind, weeks: req.query.weeks }),
    table: data => ({ columns: ['week', 'onTime', 'late', 'missed'], rows: data.weeks })
  },
  lines: {
    permission: 'VIEW_LINES',
    get: async () => ({ lines: await require('../models/Line').find({ deletedAt: null }).select('name').sort({ name: 1 }).lean() }),
    table: data => ({ columns: ['_id', 'name'], rows: data.lines })
  }
};

// GET /api/out/data/<name>, with ?format=csv for a spreadsheet
router.get('/data/:name', [...whileOn, tokenAuth, connectorLimiter], catchAsync(async (req, res) => {
  const source = Object.prototype.hasOwnProperty.call(DATA, req.params.name) ? DATA[req.params.name] : null;
  if (!source) throw APIError.notFound('There is no such address');
  if (!req.user.hasPermission(source.permission)) throw APIError.forbidden('This token\'s person may not see that');
  const data = await source.get(req);
  // Every read is on record: who, which address, with what
  auditLog(req, { action: 'VIEW', category: 'system', entityType: 'ApiTokenCall', entityId: req.user.tokenId, entityName: req.params.name, after: { query: req.query } });
  if (req.query.format === 'csv') {
    const { columns, rows } = source.table(data);
    return res.type('text/csv').send(csvText(columns, rows));
  }
  return responsePatterns.success(res, data, 'Read');
}));

module.exports = router;
