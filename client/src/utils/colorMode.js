// client/src/utils/colorMode.js
// Light or dark. The choice belongs to the screen, not the person: a
// tablet by the line and a technician's own phone at 2 a.m. want different things, so it
// is kept in this browser. "system" follows the device's own setting and is the default,
// unless the plant set light or dark as its own default (a person's choice still wins).

const STORAGE_KEY = 'staysolved.colorMode';
export const COLOR_MODES = ['system', 'light', 'dark'];
const DEFAULT_MODE = 'system';

const listeners = new Set();
const darkQuery = typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
let printing = false;

// What this browser chose, or null where nobody has chosen on it yet
const readStored = () => {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    return COLOR_MODES.includes(stored) ? stored : null;
  } catch (error) {
    return null; // storage blocked (a private window): the plant's default, else the device
  }
};

let chosen = typeof window !== 'undefined' ? readStored() : null;
// What a browser nobody has chosen on shows: the plant's own default (Plant Settings >
// Look), which starts as "the same as the device"
let plantDefault = DEFAULT_MODE;

const notify = () => listeners.forEach(listener => listener());

/** The person's choice: 'system', 'light' or 'dark' */
export const getColorMode = () => chosen || plantDefault;

/** What to draw now: 'light' or 'dark'. Paper is always light. */
export const getResolvedColorMode = () => {
  if (printing) return 'light';
  const mode = getColorMode();
  if (mode === 'system') return darkQuery?.matches ? 'dark' : 'light';
  return mode;
};

export const setColorMode = (next) => {
  if (!COLOR_MODES.includes(next) || next === chosen) return;
  chosen = next;
  try { window.localStorage.setItem(STORAGE_KEY, next); } catch (error) { /* kept for this visit only */ }
  notify();
};

/** The plant's own default, for a browser nobody has chosen on */
export const setPlantDefaultMode = (next) => {
  if (!COLOR_MODES.includes(next) || next === plantDefault) return;
  plantDefault = next;
  notify();
};

export const subscribeColorMode = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

if (typeof window !== 'undefined') {
  // The device switched (sunset, or the person changed it)
  if (darkQuery?.addEventListener) darkQuery.addEventListener('change', notify);
  // Another tab of this browser changed the choice
  window.addEventListener('storage', (event) => {
    if (event.key === STORAGE_KEY) { chosen = readStored(); notify(); }
  });
  window.addEventListener('beforeprint', () => { printing = true; notify(); });
  window.addEventListener('afterprint', () => { printing = false; notify(); });
}
