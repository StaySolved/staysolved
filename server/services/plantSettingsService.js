// services/plantSettingsService.js
// Cached read of PlantSettings for code that runs often (Merlin's prompts, the
// module check on every API request).
// The cache is cleared whenever the settings are saved through the API.
// Each load also applies the plant's timezone and shift hours (config/timezone.config.js),
// so every server process picks up a change within CACHE_TTL_MS.

const PlantSettings = require('../models/PlantSettings');
const { DEFAULT_TERMINOLOGY, DEFAULT_AI_NAME, METHOD_NAMES } = require('../constants/terminology');
const { SOURCE_URL } = require('../constants/app');
const { SWITCHES, isOffered } = require('../modules');
const { logger } = require('../utils/errorHandler');
const { applyFacilitySettings } = require('../config/timezone.config');
const { isDemoMode, isDemoLocked } = require('../config/demoMode');
const APP_VERSION = require('../package.json').version;

const CACHE_TTL_MS = 60 * 1000;
let cache = { settings: null, loadedAt: 0 };

/** True when at least one AI provider has an API key (Merlin can answer). */
function isAIAvailable() {
  try {
    const { llmRouter } = require('./llm');
    return llmRouter.getRegisteredProviders().length > 0;
  } catch (error) {
    return false;
  }
}

/**
 * The settings with each module's effective state: the admin's choice, and for
 * modules that need AI (Merlin) only when an AI key is set. Adds aiAvailable, and
 * demoMode on the demo site, where Merlin shows recorded answers instead of
 * calling an AI (services/demoService.js).
 */
function withEffectiveModules(settings) {
  const aiAvailable = isAIAvailable();
  const demoMode = isDemoMode();
  const modules = { ...settings.modules };
  for (const m of SWITCHES) {
    if (m.requiresAI && !aiAvailable && !demoMode) modules[m.key] = false;
    // Never on the demo site, whatever was saved (the Claude connector)
    if (m.neverInDemo && demoMode) modules[m.key] = false;
  }
  // For the app's About window: the version running and where its source is. This
  // project's repository, unless GITHUB_URL says otherwise (a plant that changes the code
  // points it at its own copy)
  const about = { version: APP_VERSION, sourceUrl: process.env.GITHUB_URL || SOURCE_URL };
  // The shifts in force (the plant's own, or the defaults), for every screen that names them
  const shifts = require('../config/timezone.config').getShifts();
  // (a test copy says TEST on every page: config/testCopy.js)
  // (demoLocked: the demo site, where setup is view only; a meeting copy is demoMode without it)
  return { ...settings, shifts, modules, aiAvailable, demoMode, demoLocked: isDemoLocked(), about, testCopy: require('../config/testCopy').isTestCopy() };
}

async function getSettings() {
  // The saved settings are cached; which modules are on is worked out on each read, so an
  // AI provider registered after the first read (startup, tests) turns Merlin on at once
  if (cache.settings && Date.now() - cache.loadedAt < CACHE_TTL_MS) return withEffectiveModules(cache.settings);
  try {
    const saved = await PlantSettings.getSettings();
    if (applyFacilitySettings(saved)) {
      logger.info('Plant timezone and shifts in use', { timezone: saved.timezone, shifts: saved.shifts.map(shift => `${shift.key} ${shift.start}-${shift.end}`) });
    }
    cache = { settings: saved, loadedAt: Date.now() };
    return withEffectiveModules(saved);
  } catch (error) {
    logger.warn('Plant settings unavailable, using defaults', { error: error.message });
    const modules = SWITCHES.reduce((acc, m) => { acc[m.key] = isOffered(m.key) && m.defaultOn; return acc; }, {});
    return withEffectiveModules({ terminology: DEFAULT_TERMINOLOGY, modules });
  }
}

/** Whether a module is on right now (cached, so cheap to call per request). */
async function isModuleOn(key) {
  const { modules } = await getSettings();
  return modules[key] === true;
}

/** A plant-wide choice (PlantSettings.options): true only when an admin switched it on. */
async function isOptionOn(key) {
  return (await getSettings()).options?.[key] === true;
}

/** Route guard: 403 while the plant hasn't switched this on. */
const requireOption = (key, message) => async (req, res, next) => {
  try {
    if (await isOptionOn(key)) return next();
    return res.status(403).json({ status: 'error', code: 'OPTION_OFF', message, details: { option: key } });
  } catch (error) {
    return next(error);
  }
};

async function getTerminology() {
  return (await getSettings()).terminology;
}

function clearCache() {
  cache = { settings: null, loadedAt: 0 };
}

/**
 * Prompt section telling Merlin the plant's name and which words it uses.
 * Returns '' when the plant has no name and uses the default words.
 */
async function buildTerminologyPromptSection() {
  const { terminology: terms, plantName, aiName, names = {} } = await getSettings();
  const sections = [];
  // The plant's own name for the assistant, where it gave one
  if (aiName && aiName !== DEFAULT_AI_NAME) {
    sections.push(`\n## Your Name\nAt this plant you are called "${aiName}". Use that name for yourself, never "${DEFAULT_AI_NAME}".`);
  }
  if (plantName) {
    sections.push(`\n## This Plant\nThe plant is called "${plantName}".`);
  }
  // Its own names for the improvement methods
  const renamed = Object.entries(METHOD_NAMES).filter(([key, usual]) => names[key] && names[key] !== usual);
  if (renamed.length) sections.push(`\n## Plant Names\n${renamed.map(([key, usual]) => `This plant calls ${usual} "${names[key]}". Use that name.`).join('\n')}`);
  const lines = Object.keys(DEFAULT_TERMINOLOGY)
    .filter(key => terms[key].singular !== DEFAULT_TERMINOLOGY[key].singular
      || terms[key].plural !== DEFAULT_TERMINOLOGY[key].plural)
    .map(key => `- ${DEFAULT_TERMINOLOGY[key].singular} (plural ${DEFAULT_TERMINOLOGY[key].plural}) is called "${terms[key].singular}" (plural "${terms[key].plural}")`);
  if (lines.length > 0) {
    sections.push(`\n## Plant Wording\nThis plant uses its own words. Data fields and tool names keep the standard names, but always use the plant's words when you talk to people:\n${lines.join('\n')}`);
  }
  return sections.join('\n');
}

/**
 * Prompt section telling Merlin which language to answer in: the person's own language,
 * else the plant's default. '' for English. Data from tools stays as it is stored.
 * @param {string|null} userLanguage
 */
async function buildLanguagePromptSection(userLanguage) {
  const language = userLanguage || (await getSettings()).defaultLanguage || 'en';
  if (language === 'en' || language.startsWith('en-')) return '';
  let name = language;
  try { name = new Intl.DisplayNames(['en'], { type: 'language' }).of(language) || language; } catch { /* keep the code */ }
  return `\n## Language\nThis person uses ${name} (${language}). Write your whole answer in ${name}, including headings and the safety notice. Names that come from the data (lines, problems, root causes, people) stay as the data gives them; use a name's ${name} version when the data includes one. Keep numbers, dates and units as they are.`;
}

module.exports = {
  getSettings,
  buildLanguagePromptSection,
  isModuleOn,
  isOptionOn,
  requireOption,
  withEffectiveModules,
  getTerminology,
  clearCache,
  buildTerminologyPromptSection
};
