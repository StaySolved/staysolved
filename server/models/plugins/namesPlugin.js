// models/plugins/namesPlugin.js
// Names in other languages: a plant's own lists (problems, root causes, actions,
// stations, lines, tooling, products, deferral reasons) are typed in by the plant, so each
// item can carry an optional name per language, e.g. { es: 'Atasco de producto' }. The
// item's own name stays the one everything is stored, matched and grouped by; screens show
// names[language] when there is one (client: i18n/names.js).

const { isValidLanguage } = require('../../constants/languages');

const NAME_MAX_LENGTH = 100;

/** A names object as the API takes it: language codes to non-empty text, no markup */
function isValidNames(names) {
  if (names === null || names === undefined) return true;
  if (typeof names !== 'object' || Array.isArray(names)) return false;
  return Object.entries(names).every(([code, name]) => isValidLanguage(code)
    && typeof name === 'string' && name.trim().length <= NAME_MAX_LENGTH && !/[<>]/.test(name));
}

function namesPlugin(schema) {
  schema.add({
    names: {
      type: Map,
      of: { type: String, trim: true, maxlength: NAME_MAX_LENGTH },
      default: undefined,
      validate: { validator: names => !names || [...names.keys()].every(isValidLanguage), message: 'Unknown language' }
    }
  });

  /** Replace this item's names from the API's object; blank names are dropped. No-op when undefined. */
  schema.methods.setNames = function setNames(names) {
    if (names === undefined) return;
    const kept = Object.entries(names || {}).filter(([, name]) => name && name.trim());
    this.names = kept.length ? new Map(kept.map(([code, name]) => [code, name.trim()])) : undefined;
  };
}

namesPlugin.isValidNames = isValidNames;
namesPlugin.NAME_MAX_LENGTH = NAME_MAX_LENGTH;
module.exports = namesPlugin;
