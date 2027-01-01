// server/i18n.js
// Text the server writes for people (alerts), in a language. Same files and format as the
// client's (client/src/locales): server/locales/<language>/<namespace>.json, {{placeholders}},
// plurals with _one / _other. A missing line falls back to English.
//   t('es', 'alerts:newIssue', { line: 'Línea 1' })

const fs = require('fs');
const path = require('path');

const DIR = path.join(__dirname, 'locales');
const FALLBACK = 'en';
const cache = new Map();

/** A language's lines by namespace, read once */
function load(language) {
  if (!cache.has(language)) {
    const files = {};
    const dir = path.join(DIR, language);
    if (fs.existsSync(dir)) {
      for (const file of fs.readdirSync(dir).filter(f => f.endsWith('.json'))) {
        files[file.slice(0, -5)] = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8'));
      }
    }
    cache.set(language, files);
  }
  return cache.get(language);
}

function lookup(language, ns, key) {
  let node = load(language)[ns];
  for (const part of key.split('.')) node = node?.[part];
  return typeof node === 'string' ? node : undefined;
}

/**
 * @param {string} language - e.g. 'es' or 'pt-BR' (falls back to 'pt', then English)
 * @param {string} fullKey - 'namespace:key.path'
 * @param {Object} [values] - placeholders; `count` picks _one / _other
 */
function t(language, fullKey, values = {}) {
  const [ns, key] = fullKey.split(':');
  const languages = [language, language && language.split('-')[0], FALLBACK].filter(Boolean);
  const plural = values.count === undefined ? null
    : new Intl.PluralRules(language || FALLBACK).select(values.count);
  let text;
  for (const lang of languages) {
    text = (plural && (lookup(lang, ns, `${key}_${plural}`) || lookup(lang, ns, `${key}_other`))) || lookup(lang, ns, key);
    if (text) break;
  }
  if (!text) return fullKey;
  return text.replace(/\{\{(\w+)\}\}/g, (m, name) => (values[name] === undefined ? '' : String(values[name])));
}

module.exports = { t };
