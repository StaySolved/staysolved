// routes/forms.js
// The plant's set-up of the app's forms (services/formService.js): which of a form's own
// fields are hidden or needed, and the plant's own fields on it. Every signed-in person
// reads it, because their forms follow it; the people who manage the plant's settings
// change it.
const express = require('express');
const router = express.Router();
const { auth } = require('../middleware/auth');
const { readOperationsLimiter, writeOperationsLimiter } = require('../utils/rateLimitUtils');
const responsePatterns = require('../utils/responseHelper');
const { catchAsync } = require('../utils/APIError');
const { auditLog } = require('../utils/auditLogger');
const formService = require('../services/formService');

router.use(readOperationsLimiter);

router.get('/', auth(), catchAsync(async (req, res) => {
  responsePatterns.success(res, { forms: await formService.all() }, 'Forms');
}));

// How many fields each form asks and how long people take to fill it (the set-up page)
router.get('/usage', auth(['MANAGE_PLANT_SETTINGS']), catchAsync(async (req, res) => {
  responsePatterns.success(res, { forms: await formService.usage() }, 'How the forms are used');
}));

// What a "person" field and a "thing" field offer. Anyone who fills a form picks from
// them, so anyone signed in reads them: names only.
router.get('/people', auth(), catchAsync(async (req, res) => {
  responsePatterns.success(res, { people: await formService.people() }, 'People');
}));

router.get('/things', auth(), catchAsync(async (req, res) => {
  responsePatterns.success(res, { things: await formService.things() }, 'Things');
}));

router.put('/:form', [writeOperationsLimiter, auth(['MANAGE_PLANT_SETTINGS'])], catchAsync(async (req, res) => {
  const before = await formService.get(req.params.form);
  const form = await formService.save(req.params.form, req.body || {}, req.user.id);
  auditLog(req, { action: 'UPDATE', category: 'system', entityType: 'FormSetup', entityId: null, entityName: form.key, before, after: form });
  responsePatterns.success(res, { form }, 'Form saved');
}));

module.exports = router;
