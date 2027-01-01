// routes/plantSettings.js
// Plant-wide settings: the plant's name, timezone, shift hours and default language, its
// own words for lines, tooling, products and setup sheets, and which modules are on.
//
// GET  /api/plant-settings              any signed-in user (every screen needs them)
// PUT  /api/plant-settings/plant        MANAGE_PLANT_SETTINGS
// PUT  /api/plant-settings/terminology  MANAGE_PLANT_SETTINGS
// PUT  /api/plant-settings/modules      MANAGE_PLANT_SETTINGS

const express = require('express');
const router = express.Router();
const { body, validationResult } = require('express-validator');
const { auth } = require('../middleware/auth');
const { readOperationsLimiter, writeOperationsLimiter } = require('../utils/rateLimitUtils');
const responsePatterns = require('../utils/responseHelper');
const { APIError, catchAsync } = require('../utils/APIError');
const { logger } = require('../utils/errorHandler');
const { auditLog } = require('../utils/auditLogger');
const PlantSettings = require('../models/PlantSettings');
const plantSettingsService = require('../services/plantSettingsService');
const ruleService = require('../services/ruleService');
const { syncBuiltInArticles } = require('../services/helpArticleService');
const { TERM_KEYS, TERM_MAX_LENGTH, DEFAULT_TERMINOLOGY, AI_NAME_MAX_LENGTH, METHOD_NAMES } = require('../constants/terminology');
const registry = require('../modules');
const { isValidTimezone, isValidShifts, isValidWeekStart, MAX_SHIFTS } = require('../config/timezone.config');
const shiftService = require('../services/shiftService');
const { isValidLanguage } = require('../constants/languages');

/**
 * Settings as the client sees them: each module's effective state, and the registry: the
 * modules a plant is offered, every page with who may open it, and the menus (modules/index.js).
 */
// (the rules go out as the app follows them: what the plant set, or each rule's default)
const forClient = settings => ({ ...plantSettingsService.withEffectiveModules(settings), rules: ruleService.valuesFrom(settings), registry: registry.forClient() });

router.use(readOperationsLimiter);

// The checks on the plant's words, shared with a configuration file coming in
const { TERM_PATTERN, isValidTerminologyNames, cleanTerminologyNames } = require('../utils/terminologyWords');

// Messages name the field the way the Plant Settings page does, e.g. "Line (many)"
const FORM_LABELS = { singular: 'one', plural: 'many' };

const termValidators = TERM_KEYS.flatMap(key => ['singular', 'plural'].map((form) => {
  const label = `${DEFAULT_TERMINOLOGY[key].singular} (${FORM_LABELS[form]})`;
  // (a word left out altogether stays as it is; one that is sent needs both its forms)
  return body(`terminology.${key}.${form}`)
    .if((value, { req }) => req.body?.terminology?.[key] !== undefined)
    .isString().withMessage(`${label} is required`)
    .bail()
    .trim()
    .isLength({ min: 1, max: TERM_MAX_LENGTH }).withMessage(`${label} must be 1 to ${TERM_MAX_LENGTH} characters`)
    .bail()
    .matches(TERM_PATTERN).withMessage(`${label} can only contain letters, numbers, spaces and - ' & ( ) / .`);
}));

/** Tell every open screen to reload the settings (PlantSettingsContext listens for this). */
const broadcast = (req, settings) => {
  const io = req.app.locals.io;
  if (io) {
    io.emit('realtime:update', {
      type: 'plantSettings:updated',
      data: { settings }
    });
  }
};

/**
 * GET /api/plant-settings
 */
router.get('/', auth(), catchAsync(async (req, res) => {
  const settings = forClient(await PlantSettings.getSettings());
  // On the demo site: when its history ends, so a screen hides what that history refuses
  // (middleware/demoLock.js) instead of offering a button that answers "view only"
  if (settings.demoLocked) settings.demoHistoryBefore = await require('../middleware/demoLock').demoHistoryStart();
  responsePatterns.success(res, { settings }, 'Plant settings retrieved successfully');
}));

/**
 * PUT /api/plant-settings/plant
 * Body: { plantName, timezone: "America/Chicago", shifts?: [{ key?, name?, start: "06:00",
 *   end: "14:00", days?: [1..5], paidMinutes?: 450 }], weekStartsOn?: 0, defaultLanguage?: "es" }
 * A shift the plant has is sent with its key; one without a key is new and is given one.
 * Without shifts or defaultLanguage the saved ones are kept.
 */
router.put('/plant', [
  writeOperationsLimiter,
  auth(['MANAGE_PLANT_SETTINGS']),
  body('plantName')
    .optional({ values: 'null' })
    .isString().withMessage('Plant name must be text')
    .bail()
    .trim()
    .isLength({ max: PlantSettings.PLANT_NAME_MAX_LENGTH })
    .withMessage(`Plant name can be at most ${PlantSettings.PLANT_NAME_MAX_LENGTH} characters`),
  body('timezone').custom(isValidTimezone).withMessage('Pick a timezone from the list'),
  body('shifts').optional().custom(value => isValidShifts(value, { keyed: false }))
    .withMessage(`Give one to ${MAX_SHIFTS} shifts, each with a name, a start and an end time; shifts on the same day can't overlap, and a shift can't be paid for longer than it lasts`),
  // The first day of the plant's week: 0 = Sunday ... 6 = Saturday
  body('weekStartsOn').optional().custom(isValidWeekStart).withMessage('Pick the day the week starts on'),
  body('defaultLanguage').optional().custom(isValidLanguage).withMessage('Pick a language from the list')
], catchAsync(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw APIError.validation('Validation error', errors.array());
  }

  const before = await PlantSettings.getSettings();
  const plant = {
    plantName: req.body.plantName || '',
    timezone: req.body.timezone,
    ...(req.body.shifts && { shifts: await shiftService.toSave(req.body.shifts) }),
    ...(req.body.weekStartsOn !== undefined && { weekStartsOn: req.body.weekStartsOn }),
    ...(req.body.defaultLanguage && { defaultLanguage: req.body.defaultLanguage })
  };
  const saved = await PlantSettings.updatePlant(plant, req.user.id);
  plantSettingsService.clearCache();
  await plantSettingsService.getSettings(); // applies the new timezone and shifts now
  // The built-in Help articles follow the plant's default language for its words
  if (plant.defaultLanguage && plant.defaultLanguage !== before.defaultLanguage) await syncBuiltInArticles();
  const settings = forClient(saved);

  auditLog(req, {
    action: 'UPDATE',
    category: 'system',
    entityType: 'PlantSettings',
    entityId: settings._id,
    entityName: 'Plant',
    before: { plantName: before.plantName, timezone: before.timezone, shifts: before.shifts, weekStartsOn: before.weekStartsOn, defaultLanguage: before.defaultLanguage },
    after: plant
  });

  logger.info('Plant name, timezone and shifts updated', { userId: req.user.id, ...plant });

  broadcast(req, settings);
  responsePatterns.success(res, { settings }, 'Plant details saved');
}));

/**
 * PUT /api/plant-settings/terminology
 * Body: { terminology: { line: { singular, plural }, tooling: {...}, product: {...}, setupSheet: {...} },
 *         terminologyNames?: { es: { line: { singular, plural }, ... } } }
 */
router.put('/terminology', [
  writeOperationsLimiter,
  auth(['MANAGE_PLANT_SETTINGS']),
  ...termValidators,
  // What the plant calls the AI assistant (optional: left out, it stays as it is)
  // The plant's own names for 6S and Kaizen (optional, like the assistant's)
  ...Object.keys(METHOD_NAMES).map(key => body(`names.${key}`).optional({ values: 'falsy' }).isString().trim().isLength({ min: 1, max: AI_NAME_MAX_LENGTH }).matches(TERM_PATTERN)
    .withMessage(`A name has up to ${AI_NAME_MAX_LENGTH} letters, numbers and spaces`)),
  body('aiName').optional({ values: 'falsy' }).isString().trim().isLength({ min: 1, max: AI_NAME_MAX_LENGTH }).matches(TERM_PATTERN)
    .withMessage(`The assistant's name has up to ${AI_NAME_MAX_LENGTH} letters, numbers and spaces`),
  body('terminologyNames').custom(isValidTerminologyNames).withMessage('Words in other languages can only contain letters, numbers, spaces and - \' & ( ) / .')
], catchAsync(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw APIError.validation('Validation error', errors.array());
  }

  const before = await PlantSettings.getSettings();
  // A word that is not sent stays as it is (an older page knows fewer words than the app has)
  const terminology = TERM_KEYS.reduce((acc, key) => {
    const sent = req.body.terminology[key];
    acc[key] = sent ? { singular: sent.singular, plural: sent.plural } : before.terminology[key];
    return acc;
  }, {});

  const terminologyNames = req.body.terminologyNames && cleanTerminologyNames(req.body.terminologyNames);
  const settings = forClient(await PlantSettings.updateTerminology(terminology, req.user.id, terminologyNames, req.body.aiName, req.body.names || {}));
  plantSettingsService.clearCache();
  // The built-in Help articles say "line" where the plant does
  await syncBuiltInArticles();

  auditLog(req, {
    action: 'UPDATE',
    category: 'system',
    entityType: 'PlantSettings',
    entityId: settings._id,
    entityName: 'Plant Wording',
    before: { terminology: before.terminology, terminologyNames: before.terminologyNames, names: before.names },
    after: { terminology: settings.terminology, terminologyNames: settings.terminologyNames, names: settings.names }
  });

  logger.info('Plant wording updated', { userId: req.user.id });

  broadcast(req, settings);

  responsePatterns.success(res, { settings }, 'Plant wording saved');
}));

/**
 * PUT /api/plant-settings/modules
 * Body: { modules: { kaizen: true, pm: false, ... } } (only modules a plant is offered)
 */
/**
 * GET /api/plant-settings/rules
 * The plant's rules with their values and limits (services/ruleService.js)
 */
router.get('/rules', auth(['MANAGE_PLANT_SETTINGS']), catchAsync(async (req, res) => {
  responsePatterns.success(res, { rules: await ruleService.all() }, 'Rules');
}));

/**
 * PUT /api/plant-settings/rules
 * { rules: { [key]: a whole number within the rule's limits, or true/false } }
 */
router.put('/rules', [writeOperationsLimiter, auth(['MANAGE_PLANT_SETTINGS'])], catchAsync(async (req, res) => {
  const { before, after } = await ruleService.save(req.body?.rules, req.user.id);
  auditLog(req, { action: 'UPDATE', category: 'system', entityType: 'PlantSettings', entityName: 'Rules', before: { rules: before }, after: { rules: after } });
  responsePatterns.success(res, { rules: await ruleService.all() }, 'Rules saved');
}));

/**
 * PUT /api/plant-settings/options
 * Plant-wide choices: { options: { anonymousSafetyReports?: boolean, activityStats?: boolean, apiTokens?: boolean } }
 */
router.put('/options', [
  writeOperationsLimiter,
  auth(['MANAGE_PLANT_SETTINGS']),
  body('options').isObject().withMessage('options must be an object'),
  body('options').custom((options) => {
    const bad = Object.entries(options).filter(([key, value]) => !PlantSettings.OPTION_KEYS.includes(key) || typeof value !== 'boolean');
    if (bad.length) throw new Error(`Unknown choice or not true/false: ${bad.map(([key]) => key).join(', ')}`);
    return true;
  })
], catchAsync(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw APIError.validation('Validation error', errors.array());
  }
  const before = await PlantSettings.getSettings();
  const settings = forClient(await PlantSettings.updateOptions(req.body.options, req.user.id));
  plantSettingsService.clearCache();
  auditLog(req, {
    action: 'UPDATE', category: 'system', entityType: 'PlantSettings', entityId: settings._id, entityName: 'Plant Choices',
    before: { options: before.options }, after: { options: settings.options }
  });
  responsePatterns.success(res, { settings }, 'Saved');
}));

router.put('/modules', [
  writeOperationsLimiter,
  auth(['MANAGE_PLANT_SETTINGS']),
  body('modules').isObject().withMessage('modules must be an object'),
  body('modules').custom((modules) => {
    const unknown = Object.keys(modules).filter(key => !registry.isOffered(key));
    if (unknown.length) throw new Error(`Unknown module, or one that is not offered: ${unknown.join(', ')}`);
    const notBoolean = Object.entries(modules).filter(([, value]) => typeof value !== 'boolean');
    if (notBoolean.length) throw new Error(`Module values must be true or false: ${notBoolean.map(([key]) => key).join(', ')}`);
    return true;
  })
], catchAsync(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw APIError.validation('Validation error', errors.array());
  }

  const before = await PlantSettings.getSettings();
  const settings = forClient(await PlantSettings.updateModules(req.body.modules, req.user.id));
  plantSettingsService.clearCache();

  auditLog(req, {
    action: 'UPDATE',
    category: 'system',
    entityType: 'PlantSettings',
    entityId: settings._id,
    entityName: 'Plant Modules',
    before: { modules: before.modules },
    after: { modules: settings.modules }
  });

  logger.info('Plant modules updated', { userId: req.user.id, modules: req.body.modules });

  broadcast(req, settings);

  responsePatterns.success(res, { settings }, 'Modules saved');
}));

/**
 * PUT /api/plant-settings/look
 * The plant's look: { accent?: '#rrggbb' | '', mode?: 'system' | 'light' | 'dark' }. A colour
 * that could not be read is refused.
 */
router.put('/look', [writeOperationsLimiter, auth(['MANAGE_PLANT_SETTINGS'])], catchAsync(async (req, res) => {
  const before = (await plantSettingsService.getSettings()).look;
  const look = await require('../services/lookService').save({ accent: req.body?.accent, mode: req.body?.mode }, req.user.id);
  auditLog(req, { action: 'UPDATE', category: 'system', entityType: 'PlantSettings', entityName: 'look', before: { look: before }, after: { look } });
  responsePatterns.success(res, { look }, 'Look saved');
}));

// The plant's logo: one picture, kept with the app's other files. An empty request takes it away.
const logoUpload = require('multer')(require('../utils/fileUtils').createMulterConfig('staysolved-plant', 'logo', { fileSize: require('../constants/fileLimits').MAX_IMAGE_SIZE, files: 1 }));
router.post('/logo', [writeOperationsLimiter, auth(['MANAGE_PLANT_SETTINGS']), logoUpload.single('logo')], catchAsync(async (req, res) => {
  if (!req.file) throw APIError.validation('Pick a picture');
  const look = await require('../services/lookService').save({ logo: req.file.path }, req.user.id);
  auditLog(req, { action: 'UPDATE', category: 'system', entityType: 'PlantSettings', entityName: 'logo', after: { logo: true } });
  responsePatterns.success(res, { look }, 'Logo saved');
}));
router.delete('/logo', [writeOperationsLimiter, auth(['MANAGE_PLANT_SETTINGS'])], catchAsync(async (req, res) => {
  const look = await require('../services/lookService').save({ logo: '' }, req.user.id);
  auditLog(req, { action: 'UPDATE', category: 'system', entityType: 'PlantSettings', entityName: 'logo', after: { logo: false } });
  responsePatterns.success(res, { look }, 'Logo removed');
}));

module.exports = router;
