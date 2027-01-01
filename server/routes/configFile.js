// routes/configFile.js
// The plant's configuration as one file (services/configFileService.js): out, as a file to
// keep or to take to another install; and in, compared before anything changes. The starter
// sets are files of the same kind.
const express = require('express');
const router = express.Router();
const { auth } = require('../middleware/auth');
const { readOperationsLimiter, writeOperationsLimiter } = require('../utils/rateLimitUtils');
const responsePatterns = require('../utils/responseHelper');
const { APIError, catchAsync } = require('../utils/APIError');
const { auditLog } = require('../utils/auditLogger');
const configFileService = require('../services/configFileService');

router.use(readOperationsLimiter);

// The file, as a download
router.get('/', auth(['MANAGE_CONFIG_FILE']), catchAsync(async (req, res) => {
  const file = await configFileService.out();
  auditLog(req, { action: 'EXPORT_GENERATED', category: 'system', entityType: 'PlantConfiguration', entityName: file.plantName || 'plant', after: { roles: file.roles.length, checks: file.checks.length, lists: file.lists.length } });
  const name = `${(file.plantName || 'plant').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'plant'}-configuration.json`;
  res.set('Content-Disposition', `attachment; filename="${name}"`);
  res.type('application/json').send(JSON.stringify(file, null, 2));
}));

// The starter sets (server/starters): one for each of the five ways of running a plant, each a
// file of this kind that a new plant sets beside what it has and brings in like any other
router.get('/starters', auth(['MANAGE_CONFIG_FILE']), catchAsync(async (req, res) => {
  responsePatterns.success(res, { starters: require('../starters').list() }, 'Starter sets');
}));

router.get('/starters/:key', auth(['MANAGE_CONFIG_FILE']), catchAsync(async (req, res) => {
  const file = require('../starters').file(req.params.key);
  if (!file) throw APIError.notFound('There is no such starter set');
  responsePatterns.success(res, file, 'Starter set');
}));

// A file compared with what this plant has: { file }. Nothing changes.
router.post('/compare', [writeOperationsLimiter, auth(['MANAGE_CONFIG_FILE'])], catchAsync(async (req, res) => {
  responsePatterns.success(res, await configFileService.compare(req.body?.file), 'Compared');
}));

// Bring a file in: { file, mode: 'add' | 'replace', parts?: [...] }, signed with the person's
// password. What was added, changed and skipped is the answer, and is in the audit log.
router.post('/apply', [writeOperationsLimiter, auth(['MANAGE_CONFIG_FILE'])], catchAsync(async (req, res) => {
  await require('../middleware/electronicSignature').verifyElectronicSignature(req, 'configuration_import');
  const result = await configFileService.apply(req.body?.file, { mode: req.body?.mode, parts: req.body?.parts }, req.user);
  auditLog(req, {
    action: 'UPDATE', category: 'system', entityType: 'PlantConfiguration', entityName: req.body?.file?.plantName || 'a file',
    after: { mode: result.mode, done: result.done, skipped: result.skipped.length }, reason: req.body?.signature_reason
  });
  responsePatterns.success(res, result, 'Brought in');
}));

module.exports = router;
