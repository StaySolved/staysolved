// client/src/components/app/context/PlantSettingsContext.js
// Plant-wide settings for every screen: the plant's name, timezone, shift hours and default
// language, its own words for lines, tooling, products and setup sheets, and which
// modules are on.
// The timezone and shift hours also go to constants/facility.js, which date helpers read.
// Loads once after login, reloads when an admin saves (websocket), and falls
// back to the defaults until then.

// 1. React and React hooks
import React, { createContext, useContext, useEffect, useState, useCallback, useMemo } from 'react';

// 3. Third-party libraries
import { useTranslation } from 'react-i18next';

// 2. PropTypes
import PropTypes from 'prop-types';

// 5. API and utilities
import { api } from '../../../utils/apiClient';
import websocketClient from '../../../utils/websocketClient';

// 10. Local constants/config
import { TERM_KEYS, TERM_PLURALS, DEFAULT_TERMINOLOGY } from '../../../constants/terminology';
import { applyFacilitySettings, currentShifts, FACILITY_TIMEZONE, WEEK_STARTS_ON } from '../../../constants/facility';
import { DEFAULT_LANGUAGE, DEFAULT_AI_NAME, METHOD_NAMES, setNames, setTermVariables } from '../../../i18n';

// ==================== HELPERS ====================

// Lowercase for use inside a sentence, but keep acronyms ("CNC Mill" -> "CNC mill")
const toSentenceCase = (text) => text
  .split(' ')
  .map(word => (/[A-Z].*[A-Z]/.test(word) ? word : word.toLowerCase()))
  .join(' ');

const PLURAL_KEYS = TERM_PLURALS;
const TERM_VARIABLES = TERM_KEYS.map(key => ({ key, plural: PLURAL_KEYS[key] }));

const sameWords = (a, b) => a?.singular === b?.singular && a?.plural === b?.plural;

/**
 * The plant's words in a language: the plant's words in that language when an
 * admin gave them; in the plant's own language its own words; otherwise the language's
 * default word if the plant kept the default, else the plant's own word.
 */
const wordsIn = ({ terminology, terminologyNames, defaultLanguage }, language, i18n) => TERM_KEYS.reduce((acc, key) => {
  const own = terminology?.[key] || DEFAULT_TERMINOLOGY[key];
  const given = terminologyNames?.[language]?.[key];
  const languageDefault = i18n.getResource(language, 'common', `terms.${key}`);
  if (given) acc[key] = given;
  else if (language === defaultLanguage) acc[key] = own;
  else if (sameWords(own, DEFAULT_TERMINOLOGY[key]) && languageDefault) acc[key] = languageDefault;
  else acc[key] = own;
  return acc;
}, {});

/**
 * Flatten the stored words into the shape components use:
 *   terms.line / terms.lines                 -> "Line" / "Lines" (until the plant picks its words)
 *   terms.tooling / terms.toolings           -> "Tooling" / "Tooling" (plural form)
 *   terms.lower.line / terms.lower.lines -> "line" / "lines"
 */
const buildTerms = (terminology) => {
  const terms = { lower: {} };
  TERM_KEYS.forEach((key) => {
    const { singular, plural } = terminology?.[key] || DEFAULT_TERMINOLOGY[key];
    terms[key] = singular;
    terms[PLURAL_KEYS[key]] = plural;
    terms.lower[key] = toSentenceCase(singular);
    terms.lower[PLURAL_KEYS[key]] = toSentenceCase(plural);
  });
  return terms;
};

// ==================== CONTEXT ====================

const DEFAULT_PLANT = {
  plantName: '',
  timezone: FACILITY_TIMEZONE,
  shifts: currentShifts(),
  weekStartsOn: WEEK_STARTS_ON,
  defaultLanguage: DEFAULT_LANGUAGE
};

// The registry as the server sends it (server/modules/index.js): the modules a plant is
// offered, every page with its module and who may open it, and the menus. Empty until the
// plant's settings arrive: the client holds no copy of it.
const EMPTY_REGISTRY = { modules: [], pages: [], menus: {}, areas: [], alone: [] };

/** The settings before the server has answered */
export const UNLOADED_SETTINGS = {
  ...DEFAULT_PLANT,
  terminology: DEFAULT_TERMINOLOGY,
  modules: {},
  registry: EMPTY_REGISTRY,
  aiAvailable: false,
  demoMode: false,
  demoLocked: false,
  loaded: false,
  loadFailed: false
};

/**
 * What usePlantSettings() gives, from the settings as they are held. The provider uses it,
 * and so does a test that shows a screen in a plant of its own (testUtils/screen.js).
 */
export const plantSettingsValue = (settings, refreshPlantSettings = () => {}) => ({
  plantName: settings.plantName,
  timezone: settings.timezone,
  shifts: settings.shifts,
  weekStartsOn: settings.weekStartsOn,
  defaultLanguage: settings.defaultLanguage,
  terminology: settings.terminology,
  terminologyNames: settings.terminologyNames || {},
  // The plant's rules as the app follows them: { idleMinutes, cameBackDays, ... }
  rules: settings.rules || {},
  // The plant's look: { accent: '#rrggbb' | '', mode, logo }
  look: settings.look || { accent: '', mode: 'system', logo: '' },
  // What the plant calls the AI assistant
  aiName: settings.aiName || DEFAULT_AI_NAME,
  // Every name a sentence can use: { ai, sixs, kaizen }
  names: { ai: DEFAULT_AI_NAME, ...METHOD_NAMES, ...settings.names },
  terms: buildTerms(settings.terminology),
  modules: settings.modules,
  // The modules Plant Settings lists, every page, and the menus
  moduleList: settings.registry.modules,
  pages: settings.registry.pages,
  menus: settings.registry.menus,
  // The role form's rows (an area with its levels) and single ticks
  roleAreas: settings.registry.areas || [],
  aloneTicks: settings.registry.alone || [],
  aiAvailable: settings.aiAvailable,
  demoMode: settings.demoMode,
  // The demo site's lock: setup is view only (a meeting copy is demoMode without it)
  demoLocked: settings.demoLocked === true,
  // On the demo site, when its history ends: what was closed before it stays as it is
  demoHistoryBefore: settings.demoHistoryBefore || null,
  // A test copy of a plant's install (TestCopyBar)
  testCopy: settings.testCopy === true,
  about: settings.about || null,
  options: settings.options || {},
  loaded: settings.loaded,
  // The settings could not be read: the app has no pages to show until they can
  loadFailed: settings.loadFailed === true,
  // The core has no switch
  isModuleOn: (key) => key === 'core' || settings.modules[key] === true,
  refreshPlantSettings
});

const PlantSettingsContext = createContext(plantSettingsValue(UNLOADED_SETTINGS));

export const PlantSettingsProvider = ({ children, isAuthenticated = false }) => {
  const [settings, setSettings] = useState(UNLOADED_SETTINGS);

  const applySettings = useCallback((next) => {
    if (!next) return;
    if (next.timezone) applyFacilitySettings(next);
    setSettings(prev => ({
      plantName: typeof next.plantName === 'string' ? next.plantName : prev.plantName,
      timezone: next.timezone || prev.timezone,
      // As applied just above: the plant's own shifts, or the defaults
      shifts: next.timezone ? currentShifts() : prev.shifts,
      weekStartsOn: Number.isInteger(next.weekStartsOn) ? next.weekStartsOn : prev.weekStartsOn,
      defaultLanguage: next.defaultLanguage || prev.defaultLanguage,
      terminology: next.terminology || prev.terminology,
      terminologyNames: next.terminologyNames || prev.terminologyNames || {},
      modules: next.modules || prev.modules,
      registry: next.registry || prev.registry,
      aiAvailable: typeof next.aiAvailable === 'boolean' ? next.aiAvailable : prev.aiAvailable,
      demoMode: typeof next.demoMode === 'boolean' ? next.demoMode : prev.demoMode,
      demoLocked: typeof next.demoLocked === 'boolean' ? next.demoLocked : prev.demoLocked === true,
      demoHistoryBefore: next.demoHistoryBefore !== undefined ? next.demoHistoryBefore : prev.demoHistoryBefore || null,
      // A test copy of a plant's install: says TEST on every page (TestCopyBar)
      testCopy: typeof next.testCopy === 'boolean' ? next.testCopy : prev.testCopy === true,
      about: next.about || prev.about || null,
      options: next.options || prev.options || {},
      rules: next.rules || prev.rules || {},
      look: next.look || prev.look,
      aiName: next.aiName || prev.aiName,
      names: next.names || prev.names,
      loaded: true,
      loadFailed: false
    }));
  }, []);

  // Every sentence that names the AI assistant says the plant's name for it
  useEffect(() => { setNames({ ai: settings.aiName, ...settings.names }); }, [settings.aiName, settings.names]);

  // Every sentence can say the plant's words ({{Station}}, {{stations}}) in the person's
  // language, without each screen passing them
  const { i18n: i18nInUse } = useTranslation();
  useEffect(() => {
    const apply = () => setTermVariables(buildTerms(wordsIn(settings, i18nInUse.language, i18nInUse)), TERM_VARIABLES);
    apply();
    i18nInUse.on('languageChanged', apply);
    return () => i18nInUse.off('languageChanged', apply);
  }, [settings.terminology, settings.terminologyNames, settings.defaultLanguage, i18nInUse]); // eslint-disable-line react-hooks/exhaustive-deps

  const refreshPlantSettings = useCallback(async () => {
    try {
      const response = await api.plantSettings.get();
      applySettings(response?.data?.settings);
    } catch (err) {
      // Keep the defaults; every screen still works with them
      console.error('Failed to load plant settings:', err);
      setSettings(prev => ({ ...prev, loaded: true, loadFailed: !prev.registry.pages.length }));
    }
  }, [applySettings]);

  useEffect(() => {
    if (isAuthenticated) refreshPlantSettings();
  }, [isAuthenticated, refreshPlantSettings]);

  useEffect(() => {
    if (!isAuthenticated) return undefined;
    const handleUpdate = (update) => {
      if (update?.type === 'plantSettings:updated') {
        applySettings(update.data?.settings);
      }
    };
    websocketClient.on('realtime:update', handleUpdate);
    return () => websocketClient.off('realtime:update', handleUpdate);
  }, [isAuthenticated, applySettings]);

  const value = useMemo(() => plantSettingsValue(settings, refreshPlantSettings), [settings, refreshPlantSettings]);

  return (
    <PlantSettingsContext.Provider value={value}>
      {children}
    </PlantSettingsContext.Provider>
  );
};

PlantSettingsProvider.propTypes = {
  children: PropTypes.node.isRequired,
  isAuthenticated: PropTypes.bool
};

// ==================== HOOKS ====================

/** Full plant settings: { plantName, timezone, shifts, weekStartsOn, defaultLanguage, terminology, terms, modules, moduleList, pages, menus, aiAvailable, demoMode, demoLocked, loaded, loadFailed, isModuleOn, refreshPlantSettings } */
export const usePlantSettings = () => useContext(PlantSettingsContext);

/** The plant's words in the person's language, e.g. `const terms = usePlantTerms(); terms.lines` */
export const usePlantTerms = () => {
  const { terminology, terminologyNames, defaultLanguage } = useContext(PlantSettingsContext);
  const { i18n } = useTranslation();
  const language = i18n.language;
  return useMemo(
    () => buildTerms(wordsIn({ terminology, terminologyNames, defaultLanguage }, language, i18n)),
    [terminology, terminologyNames, defaultLanguage, language, i18n]
  );
};

export default PlantSettingsContext;
