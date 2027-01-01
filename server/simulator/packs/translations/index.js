// simulator/packs/translations/index.js
// The demo plants in other languages: one file per language in this folder
// (es.js), each with the plant's words per pack and names keyed by the English name.
// The engine gives each item `names` from these, and the plant `terminologyNames`.

const fs = require('fs');
const path = require('path');

const LANGUAGES = Object.fromEntries(fs.readdirSync(__dirname)
  .filter(file => file !== 'index.js' && file.endsWith('.js'))
  .map(file => [path.basename(file, '.js'), require(path.join(__dirname, file))]));

/** { es: 'Atasco de producto' } for an English name, or undefined when no language has it */
function namesFor(name) {
  const names = Object.fromEntries(Object.entries(LANGUAGES)
    .filter(([, language]) => language.names?.[name])
    .map(([code, language]) => [code, language.names[name]]));
  return Object.keys(names).length ? names : undefined;
}

/** The plant's words per language for a pack: { es: { line: { singular, plural }, ... } } */
function termsFor(packKey) {
  return Object.fromEntries(Object.entries(LANGUAGES)
    .filter(([, language]) => language.terms?.[packKey])
    .map(([code, language]) => [code, language.terms[packKey]]));
}

module.exports = { namesFor, termsFor, LANGUAGES: Object.keys(LANGUAGES) };
