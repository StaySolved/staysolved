// utils/terminologyWords.js
// The checks on the plant's words (Plant Settings > Wording): the words themselves, the same
// words in other languages, and what the plant calls the AI assistant, 6S and Kaizen. The
// Wording route and a configuration file coming in (services/configFileService.js) use the
// same checks, so a file cannot bring in a word the page would refuse.

const { TERM_KEYS, TERM_MAX_LENGTH, AI_NAME_MAX_LENGTH, METHOD_NAMES } = require('../constants/terminology');
const { isValidLanguage } = require('../constants/languages');

// Letters (any language), numbers, spaces and a little punctuation
const TERM_PATTERN = /^[\p{L}\p{N} '&()/.-]+$/u;

/**
 * The words in other languages, as the client sends them: { es: { line: { singular, plural } } }.
 * Valid when each language is a code and each word follows the same rules as the plant's own.
 */
const isValidTerminologyNames = (names) => {
  if (names === undefined) return true;
  if (!names || typeof names !== 'object' || Array.isArray(names)) return false;
  return Object.entries(names).every(([code, terms]) => isValidLanguage(code) && terms && typeof terms === 'object'
    && Object.entries(terms).every(([key, term]) => TERM_KEYS.includes(key) && term && typeof term === 'object'
      && ['singular', 'plural'].every(form => typeof term[form] === 'string'
        && term[form].trim().length <= TERM_MAX_LENGTH && (!term[form].trim() || TERM_PATTERN.test(term[form].trim())))));
};

/** Drop empty words and languages, so a missing word falls back */
const cleanTerminologyNames = names => Object.fromEntries(Object.entries(names)
  .map(([code, terms]) => [code, Object.fromEntries(Object.entries(terms)
    .filter(([, term]) => term.singular.trim() && term.plural.trim())
    .map(([key, term]) => [key, { singular: term.singular.trim(), plural: term.plural.trim() }]))])
  .filter(([, terms]) => Object.keys(terms).length > 0));

/** A name the plant gives the AI assistant, 6S or Kaizen: up to AI_NAME_MAX_LENGTH of the word characters */
const isValidName = name => typeof name === 'string' && name.trim().length >= 1 && name.trim().length <= AI_NAME_MAX_LENGTH && TERM_PATTERN.test(name.trim());

/** The method names (6S, Kaizen) that are the plant's and valid, the rest left out */
const cleanMethodNames = (names = {}) => Object.fromEntries(Object.keys(METHOD_NAMES)
  .filter(key => isValidName(names?.[key])).map(key => [key, names[key].trim()]));

module.exports = { TERM_PATTERN, isValidTerminologyNames, cleanTerminologyNames, isValidName, cleanMethodNames };
