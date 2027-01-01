// client/src/i18n/index.js
// Languages. Every folder in src/locales is a language: its meta.json names it
// (in itself, e.g. "Español") and marks it beta until a native speaker has checked it;
// its other files hold one area each (common.json, issues.json, ...). English is the
// source and ships with the app; any other language loads the first time someone uses
// it. A line missing from a language shows in English, never blank.
//
// Adding a language needs no code: copy locales/en to locales/<code>, translate, and set
// meta.json. Which language a person sees is decided in context/LanguageContext.js.

// 3. Third-party libraries
import i18n from 'i18next';
import { TERM_KEYS, TERM_PLURALS, DEFAULT_TERMINOLOGY } from '../constants/terminology';
import { initReactI18next } from 'react-i18next';

export const DEFAULT_LANGUAGE = 'en';

// The choice of someone without an account of their own (the demo's shared accounts)
export const DEFAULT_AI_NAME = 'Merlin';
// The plant's own names for the improvement methods: {{sixs}} and {{kaizen}} in a sentence
export const METHOD_NAMES = { sixs: '6S', kaizen: 'Kaizen' };
// The plant's words as every sentence starts with them, until the plant's settings arrive
// (setTermVariables below): {{Station}}, {{Stations}}, {{station}}, {{stations}}
const capital = text => text.charAt(0).toUpperCase() + text.slice(1);
const inSentence = text => text.split(' ').map(word => (/[A-Z].*[A-Z]/.test(word) ? word : word.toLowerCase())).join(' ');
const DEFAULT_TERM_VARIABLES = Object.fromEntries(TERM_KEYS.flatMap((key) => {
  const { singular, plural } = DEFAULT_TERMINOLOGY[key];
  return [[capital(key), singular], [capital(TERM_PLURALS[key]), plural], [key, inSentence(singular)], [TERM_PLURALS[key], inSentence(plural)]];
}));
const STORAGE_KEY = 'staysolved.language';

// The build finds the files (Vite's import.meta.glob): names now, English now, the rest on
// demand. Each maps a path like ../locales/es/issues.json to its file, or to a loader of it.
const metaFiles = import.meta.glob('../locales/*/meta.json', { eager: true });
const englishFiles = import.meta.glob(['../locales/en/*.json', '!../locales/en/meta.json'], { eager: true });
const lazyFiles = import.meta.glob(['../locales/*/*.json', '!../locales/*/meta.json']);

const areaOf = path => path.split('/').pop().replace(/\.json$/, '');
const codeOf = path => path.split('/').slice(-2)[0];

/** The languages offered: [{ code, name, beta }], English first */
export const LANGUAGES = Object.entries(metaFiles)
  .map(([path, file]) => ({ code: codeOf(path), name: file.default.name, beta: !!file.default.beta }))
  .sort((a, b) => {
    if (a.code === DEFAULT_LANGUAGE) return -1;
    if (b.code === DEFAULT_LANGUAGE) return 1;
    return a.name.localeCompare(b.name);
  });

export const isAvailable = code => LANGUAGES.some(language => language.code === code);

i18n.use(initReactI18next).init({
  resources: {
    [DEFAULT_LANGUAGE]: Object.fromEntries(Object.entries(englishFiles).map(([path, file]) => [areaOf(path), file.default]))
  },
  lng: DEFAULT_LANGUAGE,
  fallbackLng: DEFAULT_LANGUAGE,
  defaultNS: 'common',
  partialBundledLanguages: true,
  initAsync: false,
  // React escapes what it renders
  // {{ai}} in any sentence is what the plant calls the AI assistant (setAiName below)
  interpolation: { escapeValue: false, defaultVariables: { ai: DEFAULT_AI_NAME, ...METHOD_NAMES, ...DEFAULT_TERM_VARIABLES } },
  react: { useSuspense: false }
});

const loaded = new Set([DEFAULT_LANGUAGE]);

/** Fetch a language's files once */
async function loadLanguage(code) {
  if (loaded.has(code)) return;
  const paths = Object.keys(lazyFiles).filter(path => codeOf(path) === code);
  await Promise.all(paths.map(async (path) => {
    const file = await lazyFiles[path]();
    i18n.addResourceBundle(code, areaOf(path), file.default || file, true, true);
  }));
  loaded.add(code);
}

/**
 * Show the app in this language (English when it isn't offered).
 * @returns {Promise<string>} the language now showing
 */
export async function applyLanguage(code) {
  const language = isAvailable(code) ? code : DEFAULT_LANGUAGE;
  try {
    await loadLanguage(language);
  } catch (err) {
    // Offline or a failed download: stay as we are rather than show nothing
    return i18n.language;
  }
  await i18n.changeLanguage(language);
  document.documentElement.lang = language;
  return language;
}

/** The first of the browser's languages the app offers, e.g. "es" for "es-MX" */
export function browserLanguage() {
  const wanted = (navigator.languages?.length ? navigator.languages : [navigator.language]).filter(Boolean);
  for (const tag of wanted) {
    const exact = LANGUAGES.find(language => language.code.toLowerCase() === tag.toLowerCase());
    if (exact) return exact.code;
    const base = LANGUAGES.find(language => language.code === tag.split('-')[0].toLowerCase());
    if (base) return base.code;
  }
  return null;
}

/** The language picked on this browser (the demo), or null. Storage may be blocked. */
export function storedLanguage() {
  try {
    const code = window.localStorage.getItem(STORAGE_KEY);
    return isAvailable(code) ? code : null;
  } catch (err) {
    return null;
  }
}

export function storeLanguage(code) {
  try {
    window.localStorage.setItem(STORAGE_KEY, code);
  } catch (err) {
    // Private windows: the choice lasts until the page closes
  }
}

/**
 * The plant's names for every sentence that says {{ai}}, {{sixs}} or {{kaizen}}. Called when
 * the plant's settings arrive; screens that are showing are drawn again with the names.
 */
export function setNames(names = {}) {
  const variables = i18n.options.interpolation.defaultVariables;
  const next = { ai: names.ai || DEFAULT_AI_NAME, ...Object.fromEntries(Object.entries(METHOD_NAMES).map(([key, usual]) => [key, names[key] || usual])) };
  if (Object.keys(next).every(key => variables[key] === next[key])) return;
  Object.assign(variables, next);
  const live = i18n.services?.interpolator?.options?.interpolation;
  if (live) live.defaultVariables = variables;
  i18n.emit('languageChanged', i18n.language);
}
/**
 * The plant's words for every sentence: for each word, {{Station}} and {{Stations}} as the
 * screens show them, {{station}} and {{stations}} inside a sentence. A screen that passes
 * its own value for one of these still wins. `terms` is what usePlantTerms() gives.
 */
export function setTermVariables(terms, keys) {
  const variables = i18n.options.interpolation.defaultVariables;
  const cap = text => text.charAt(0).toUpperCase() + text.slice(1);
  const next = {};
  keys.forEach(({ key, plural }) => {
    next[cap(key)] = terms[key];
    next[cap(plural)] = terms[plural];
    next[key] = terms.lower[key];
    next[plural] = terms.lower[plural];
  });
  if (Object.keys(next).every(name => variables[name] === next[name])) return;
  Object.assign(variables, next);
  const live = i18n.services?.interpolator?.options?.interpolation;
  if (live) live.defaultVariables = variables;
  i18n.emit('languageChanged', i18n.language);
}

/** The assistant's name alone (the other names stay as they are) */
export const setAiName = name => setNames({ ...i18n.options.interpolation.defaultVariables, ai: name || DEFAULT_AI_NAME });

export default i18n;
