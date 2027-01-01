// models/PlantSettings.js
// Plant-wide settings, one document per install.
//
// - terminology: the words users and Merlin see for lines, tooling, products
//   and setup sheets (defaults in constants/terminology.js).
// - modules: the admin's on/off choice per module (the modules and their defaults are
//   declared in modules/). A module that is not offered yet is always off.
// - plantName, timezone and shifts: the plant itself. Until an admin saves them the timezone
//   is server/.env's and the shifts are the three an install starts with
//   (config/timezone.config.js).
// - defaultLanguage: the language for people who haven't picked their own.
//
// Reading never writes: getSettings() returns the defaults until an admin saves.

const mongoose = require('mongoose');
const { TERM_KEYS, DEFAULT_TERMINOLOGY, TERM_MAX_LENGTH, DEFAULT_AI_NAME, AI_NAME_MAX_LENGTH, METHOD_NAMES } = require('../constants/terminology');
const { SWITCHES, isOffered } = require('../modules');
const {
  DEFAULT_TIMEZONE, DEFAULT_WEEK_STARTS_ON, STARTER_SHIFTS, isValidTimezone, isValidShifts, isValidWeekStart
} = require('../config/timezone.config');
const { DEFAULT_LANGUAGE, isValidLanguage } = require('../constants/languages');

const PLANT_NAME_MAX_LENGTH = 80;

const TermSchema = new mongoose.Schema({
  singular: { type: String, trim: true, required: true, maxlength: TERM_MAX_LENGTH },
  plural: { type: String, trim: true, required: true, maxlength: TERM_MAX_LENGTH }
}, { _id: false });

const TerminologySchema = new mongoose.Schema(
  TERM_KEYS.reduce((acc, key) => {
    acc[key] = { type: TermSchema, default: () => ({ ...DEFAULT_TERMINOLOGY[key] }) };
    return acc;
  }, {}),
  { _id: false }
);

// (apiTokens: read-only tokens that take the plant's numbers out, routes/out.js)
const OPTION_KEYS = ['anonymousSafetyReports', 'activityStats', 'apiTokens'];

const PlantSettingsSchema = new mongoose.Schema({
  _singleton: {
    type: Boolean,
    default: true,
    unique: true
  },

  terminology: {
    type: TerminologySchema,
    default: () => ({})
  },

  // The words in other languages: { es: { line: { singular, plural }, ... } }.
  // Any word missing falls back on the client (the language's default word when the
  // plant never changed its words, else the plant's own). Checked in routes/plantSettings.js.
  terminologyNames: {
    type: mongoose.Schema.Types.Mixed,
    default: undefined
  },

  // Only the modules the admin has set; missing keys use the defaults
  modules: {
    type: Map,
    of: Boolean,
    default: () => new Map()
  },

  plantName: {
    type: String,
    trim: true,
    maxlength: PLANT_NAME_MAX_LENGTH,
    default: ''
  },

  // IANA name, e.g. "America/Chicago". Unset = the server default.
  timezone: {
    type: String,
    validate: { validator: v => v == null || isValidTimezone(v), message: 'Unknown timezone' }
  },

  // The first day of the plant's week, 0 = Sunday ... 6 = Saturday. Unset = Monday.
  weekStartsOn: {
    type: Number,
    validate: { validator: v => v == null || isValidWeekStart(v), message: 'The week starts on a day from 0 (Sunday) to 6 (Saturday)' }
  },

  // The plant's shifts, in its order: each { key, name?,
  // start: "HH:MM", end: "HH:MM", days: [0-6] (Sunday = 0), paidMinutes? }. A shift's key is
  // given by services/shiftService.js and never changes. Unset = the three an install starts with.
  shifts: {
    type: [new mongoose.Schema({ key: String, name: String, start: String, end: String, days: [Number], paidMinutes: Number }, { _id: false })],
    default: undefined,
    validate: { validator: v => v == null || v.length === 0 || isValidShifts(v.map(s => (s.toObject ? s.toObject() : s))), message: 'Shifts need a key, valid times and must not overlap' }
  },

  // Choices an admin makes for the whole plant, both off unless set:
  // - anonymousSafetyReports: a safety incident can be reported without signing in
  // - activityStats: per-person time in the app and report and fix numbers for admins
  // - apiTokens: read-only tokens that let a spreadsheet fetch the plant's numbers (routes/out.js)
  options: {
    anonymousSafetyReports: { type: Boolean, default: false },
    activityStats: { type: Boolean, default: false },
    apiTokens: { type: Boolean, default: false }
  },

  // What the plant calls the AI assistant (a word like the others; "Merlin" until it is set)
  aiName: { type: String, trim: true, maxlength: AI_NAME_MAX_LENGTH },
  // The plant's own names for the improvement methods, where it has them: { sixs: '5S' }
  methodNames: { type: mongoose.Schema.Types.Mixed, default: undefined },

  // The plant's rules, where it set one (config/rules.js has each rule and its default;
  // services/ruleService.js reads and writes them): { [rule key]: a number or true/false }
  rules: { type: mongoose.Schema.Types.Mixed, default: undefined },

  // The plant's look (services/lookService.js): one accent colour as "#rrggbb" ('' for the
  // app's own), light or dark by default ('system': the same as the device), and a logo
  // (the address the file storage gave it)
  look: {
    accent: { type: String, default: '' },
    mode: { type: String, enum: ['system', 'light', 'dark'], default: 'system' },
    logo: { type: String, default: '' }
  },

  // The plant's targets for its numbers (config/numbers.js; services/numberService.js):
  // { [number key]: a number }
  targets: { type: mongoose.Schema.Types.Mixed, default: undefined },

  // Tells this install's data apart from another plant's if they are ever combined
  plantId: { type: String, default: () => require('crypto').randomUUID() },

  // The language for people who haven't picked their own, e.g. "es". Unset = English.
  defaultLanguage: {
    type: String,
    validate: { validator: v => v == null || isValidLanguage(v), message: 'Unknown language' }
  },

  lastModifiedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  }
}, {
  timestamps: true
});

/**
 * Fill any missing words with the defaults.
 */
const withDefaultTerms = (terminology = {}) => TERM_KEYS.reduce((acc, key) => {
  acc[key] = {
    singular: terminology[key]?.singular || DEFAULT_TERMINOLOGY[key].singular,
    plural: terminology[key]?.plural || DEFAULT_TERMINOLOGY[key].plural
  };
  return acc;
}, {});

/**
 * The admin's module choices merged with the defaults. A module that is not offered is off,
 * whatever was saved. (Merlin also needs an AI key; services/plantSettingsService.js applies that.)
 */
const withDefaultModules = (saved = {}) => SWITCHES.reduce((acc, m) => {
  acc[m.key] = isOffered(m.key) && (typeof saved[m.key] === 'boolean' ? saved[m.key] : m.defaultOn);
  return acc;
}, {});

/**
 * Get the settings as a plain object. Does not create the document.
 */
PlantSettingsSchema.statics.getSettings = async function() {
  const doc = await this.findOne({ _singleton: true }).lean();
  return {
    _id: doc?._id || null,
    terminology: withDefaultTerms(doc?.terminology),
    terminologyNames: doc?.terminologyNames || {},
    aiName: doc?.aiName || DEFAULT_AI_NAME,
    // Every name a sentence can use: { ai, sixs, kaizen }
    names: { ai: doc?.aiName || DEFAULT_AI_NAME, ...Object.fromEntries(Object.entries(METHOD_NAMES).map(([key, usual]) => [key, doc?.methodNames?.[key] || usual])) },
    modules: withDefaultModules(doc?.modules),
    plantName: doc?.plantName || '',
    timezone: isValidTimezone(doc?.timezone) ? doc.timezone : DEFAULT_TIMEZONE,
    shifts: doc?.shifts?.length && isValidShifts(doc.shifts) ? doc.shifts : STARTER_SHIFTS.map(shift => ({ ...shift })),
    weekStartsOn: isValidWeekStart(doc?.weekStartsOn) ? doc.weekStartsOn : DEFAULT_WEEK_STARTS_ON,
    options: OPTION_KEYS.reduce((acc, key) => { acc[key] = doc?.options?.[key] === true; return acc; }, {}),
    rules: doc?.rules || {},
    targets: doc?.targets || {},
    look: { accent: doc?.look?.accent || '', mode: doc?.look?.mode || 'system', logo: doc?.look?.logo || '' },
    defaultLanguage: isValidLanguage(doc?.defaultLanguage) ? doc.defaultLanguage : DEFAULT_LANGUAGE,
    updatedAt: doc?.updatedAt || null,
    lastModifiedBy: doc?.lastModifiedBy || null
  };
};

/**
 * Save the words. Creates the document on first save.
 */
PlantSettingsSchema.statics.updateTerminology = async function(terminology, userId, terminologyNames, aiName, methodNames = {}) {
  await this.findOneAndUpdate(
    { _singleton: true },
    { $set: { terminology: withDefaultTerms(terminology), ...(terminologyNames && { terminologyNames }), ...(aiName && { aiName }), ...Object.fromEntries(Object.keys(METHOD_NAMES).filter(key => methodNames[key]).map(key => [`methodNames.${key}`, methodNames[key]])), lastModifiedBy: userId } },
    { upsert: true, returnDocument: 'after', runValidators: true, setDefaultsOnInsert: true }
  );
  return this.getSettings();
};

PlantSettingsSchema.statics.OPTION_KEYS = OPTION_KEYS;

/** Save the plant-wide choices given (true or false each). */
PlantSettingsSchema.statics.updateOptions = async function(options, userId) {
  const $set = { lastModifiedBy: userId };
  for (const key of OPTION_KEYS) {
    if (typeof options[key] === 'boolean') $set[`options.${key}`] = options[key];
  }
  await this.findOneAndUpdate({ _singleton: true }, { $set }, { upsert: true, returnDocument: 'after', runValidators: true, setDefaultsOnInsert: true });
  return this.getSettings();
};

/** Save module choices. Only the modules a plant is offered are stored. */
PlantSettingsSchema.statics.updateModules = async function(modules, userId) {
  const $set = { lastModifiedBy: userId };
  for (const { key } of SWITCHES) {
    if (isOffered(key) && typeof modules[key] === 'boolean') $set[`modules.${key}`] = modules[key];
  }
  await this.findOneAndUpdate(
    { _singleton: true },
    { $set },
    { upsert: true, returnDocument: 'after', runValidators: true, setDefaultsOnInsert: true }
  );
  return this.getSettings();
};

/**
 * Save the plant's name, timezone and, when given, its shifts, the first day of its week and
 * its default language.
 * Creates the document on first save. The shifts come keyed from services/shiftService.js.
 */
PlantSettingsSchema.statics.updatePlant = async function({ plantName, timezone, shifts, weekStartsOn, defaultLanguage }, userId) {
  await this.findOneAndUpdate(
    { _singleton: true },
    { $set: { plantName, timezone, ...(shifts && { shifts }), ...(weekStartsOn !== undefined && { weekStartsOn }), ...(defaultLanguage && { defaultLanguage }), lastModifiedBy: userId } },
    { upsert: true, returnDocument: 'after', runValidators: true, setDefaultsOnInsert: true }
  );
  return this.getSettings();
};

PlantSettingsSchema.statics.PLANT_NAME_MAX_LENGTH = PLANT_NAME_MAX_LENGTH;

module.exports = mongoose.model('PlantSettings', PlantSettingsSchema);
