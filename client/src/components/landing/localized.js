// client/src/components/landing/localized.js
// The public pages' words come from locales/<language>/site.json; their data (links, icons,
// pages, numbers the tour needs) stays in content.js and plants.js. localized() puts the two
// together in the person's language and keeps the result until the language or the loaded
// words change, so the pages follow a language change without reloading, and a read gives
// the same objects each time (the tour compares its stops by identity).

import i18n from '../../i18n';
import { APP_NAME, CONTACT_EMAIL } from '../../constants/app';

/** words with the data laid over them, matching arrays item by item */
const merge = (words, data) => {
  if (data === undefined || data === null) return words;
  if (Array.isArray(data)) return data.map((item, i) => merge(words?.[i], item));
  if (typeof data === 'object' && !Array.isArray(words) && typeof words === 'object' && words) {
    const out = { ...words };
    for (const [key, value] of Object.entries(data)) out[key] = merge(words[key], value);
    return out;
  }
  return typeof data === 'object' ? merge({}, data) : data;
};

/**
 * site.json's words at this key, in the person's language (English when missing). A sentence
 * names the app as {{aPP_NAME}} and the contact address as {{email}} (constants/app.js).
 */
export const siteWords = key => i18n.t(`site:${key}`, { returnObjects: true, aPP_NAME: APP_NAME, email: CONTACT_EMAIL });

// Bumped whenever the language or the loaded words change: every merged result is redone
let wordsVersion = 0;
const bump = () => { wordsVersion += 1; };
i18n.on('languageChanged', bump);
i18n.on('loaded', bump);
i18n.store?.on('added', bump);

/**
 * The words at `key` with `data` laid over them. Reads like a plain object or array
 * (HERO.headline, SITE_LINKS.map(...)), worked out again only after the language or the
 * loaded words change.
 */
export function localized(key, data) {
  let cached = null;
  let cachedFor = -1;
  const read = () => {
    if (cachedFor !== wordsVersion) {
      cached = merge(siteWords(key), data);
      cachedFor = wordsVersion;
    }
    return cached;
  };
  return new Proxy(Array.isArray(data) ? [] : {}, {
    get(_, prop) {
      const value = read();
      const found = value?.[prop];
      return typeof found === 'function' ? found.bind(value) : found;
    }
  });
}
