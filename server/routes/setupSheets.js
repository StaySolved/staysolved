// server/routes/setupSheets.js
// A line's settings (services/setupSheetService.js): the settings of each kind of line,
// the setup sheet a line is on, a value changed at the line, the standard, a sheet's
// history and copying one sheet's values to another. Mounted at /api.
//   VIEW_PARAMETERS    see settings
//   EDIT_PARAMETERS    change a value at the line (a deviation), and set it back
//   MANAGE_PARAMETERS  keep the settings list and the standard

const express = require('express');
const router = express.Router();
const { body, param, query } = require('express-validator');
const { auth } = require('../middleware/auth');
const { readOperationsLimiter, writeOperationsLimiter } = require('../utils/rateLimitUtils');
const responsePatterns = require('../utils/responseHelper');
const { catchAsync } = require('../utils/APIError');
const { validateRequest } = require('../utils/assetCrudHelpers');
const { auditLog } = require('../utils/auditLogger');
const { emitRealTimeUpdate } = require('../utils/realTimeUpdates');
const setupSheetService = require('../services/setupSheetService');

const lineRule = param('lineId').isMongoId().withMessage('Invalid line');
const idOrNone = field => body(field).optional({ nullable: true }).custom(value => value === '' || /^[a-f0-9]{24}$/i.test(String(value))).withMessage(`Invalid ${field}`);

/** Tell the line's window that its settings changed */
const tell = (req, lineId) => emitRealTimeUpdate(req.app.locals.io, 'SETUP_SHEET_CHANGED', { lineId }, `line_${lineId}`);

// ---------- The kinds of line and their settings ----------

router.get('/setup-sheets/kinds', [readOperationsLimiter, auth(['VIEW_PARAMETERS'])], catchAsync(async (req, res) => {
  responsePatterns.success(res, { kinds: await setupSheetService.kinds(), types: setupSheetService.SETTING_TYPES }, 'Kinds of line and their settings');
}));

router.put('/setup-sheets/kinds/:typeId', [
  writeOperationsLimiter, auth(['MANAGE_PARAMETERS']), param('typeId').isMongoId().withMessage('Invalid kind of line'), validateRequest
], catchAsync(async (req, res) => {
  const kind = await setupSheetService.saveKind(req.params.typeId, req.body || {}, req.user.id);
  auditLog(req, { action: 'UPDATE', category: 'asset', entityType: 'AssetType', entityId: kind._id, entityName: kind.name, after: { sheetBy: kind.sheetBy, settings: kind.settings.filter(field => !field.retired).map(field => field.name) } });
  responsePatterns.success(res, { kind }, 'Settings saved');
}));

// ---------- A line's sheet ----------

// What the line is on now, or another of its sheets (?tooling=&product=; empty for none)
router.get('/lines/:lineId/setup-sheet', [
  readOperationsLimiter, auth(['VIEW_PARAMETERS']), lineRule,
  query('tooling').optional({ checkFalsy: true }).isMongoId().withMessage('Invalid tooling'),
  query('product').optional({ checkFalsy: true }).isMongoId().withMessage('Invalid product'),
  validateRequest
], catchAsync(async (req, res) => {
  const which = {};
  if ('tooling' in req.query) which.tooling = req.query.tooling || null;
  if ('product' in req.query) which.product = req.query.product || null;
  responsePatterns.success(res, await setupSheetService.read(req.params.lineId, which), 'Settings');
}));

// Change the standard: { tooling?, product?, answers: { [setting key]: value }, reason }
router.put('/lines/:lineId/setup-sheet/standard', [
  writeOperationsLimiter, auth(['MANAGE_PARAMETERS']), lineRule, idOrNone('tooling'), idOrNone('product'), validateRequest
], catchAsync(async (req, res) => {
  const sheet = await setupSheetService.setStandard(req.params.lineId, req.body || {}, req.user.id);
  tell(req, req.params.lineId);
  responsePatterns.success(res, sheet, 'Standard saved');
}));

// Change a value at the line: { field, value, reason }
router.post('/lines/:lineId/setup-sheet/deviations', [
  writeOperationsLimiter, auth(['EDIT_PARAMETERS']), lineRule,
  body('field').isString().withMessage('Say which setting'), validateRequest
], catchAsync(async (req, res) => {
  const sheet = await setupSheetService.deviate(req.params.lineId, req.body, req.user.id);
  tell(req, req.params.lineId);
  responsePatterns.success(res, sheet, 'Changed at the line');
}));

// Set it back to the standard
router.delete('/lines/:lineId/setup-sheet/deviations/:field', [
  writeOperationsLimiter, auth(['EDIT_PARAMETERS']), lineRule, validateRequest
], catchAsync(async (req, res) => {
  const sheet = await setupSheetService.setBack(req.params.lineId, req.params.field, req.user.id);
  tell(req, req.params.lineId);
  responsePatterns.success(res, sheet, 'Set back to the standard');
}));

// Make what is set at the line the standard
router.post('/lines/:lineId/setup-sheet/deviations/:field/make-standard', [
  writeOperationsLimiter, auth(['MANAGE_PARAMETERS']), lineRule, validateRequest
], catchAsync(async (req, res) => {
  const sheet = await setupSheetService.makeStandard(req.params.lineId, req.params.field, req.user.id);
  tell(req, req.params.lineId);
  responsePatterns.success(res, sheet, 'Made the standard');
}));

// Copy another sheet's values in: { from: sheet id, tooling?, product? }
router.post('/lines/:lineId/setup-sheet/copy', [
  writeOperationsLimiter, auth(['MANAGE_PARAMETERS']), lineRule,
  body('from').isMongoId().withMessage('Pick the sheet to copy from'), idOrNone('tooling'), idOrNone('product'), validateRequest
], catchAsync(async (req, res) => {
  const sheet = await setupSheetService.copy(req.params.lineId, req.body, req.user.id);
  tell(req, req.params.lineId);
  responsePatterns.success(res, sheet, 'Values copied');
}));

// ---------- History ----------

router.get('/setup-sheets/:sheetId/history', [
  readOperationsLimiter, auth(['VIEW_PARAMETERS']), param('sheetId').isMongoId().withMessage('Invalid sheet'), validateRequest
], catchAsync(async (req, res) => {
  responsePatterns.success(res, { changes: await setupSheetService.history(req.params.sheetId) }, 'History');
}));

module.exports = router;
