// utils/textSearch.js
// Word matching for searches that work on any MongoDB: Merlin's text filters, and
// similar issues and knowledge when Atlas Vector Search isn't there (embeddingService.js).
// "film breaks" finds "Film break", "flaming out" finds "Burner flame out".

const STOP_WORDS = new Set(['the', 'and', 'for', 'with', 'from', 'out', 'off', 'into', 'onto']);
const escapeRegex = w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// What people type into a search box (or Merlin passes to a tool) is matched as plain text,
// never as a pattern: "(" mustn't fail the request and a crafted pattern mustn't tie up
// MongoDB. Long text is cut, because nobody searches for more than this.
const MAX_SEARCH_LENGTH = 100;

/** Typed text as a regex source that matches it literally, trimmed and cut to length */
const searchPattern = text => escapeRegex(String(text ?? '').trim().slice(0, MAX_SEARCH_LENGTH));

/** A case-insensitive RegExp that finds the typed text anywhere */
const searchRegex = (text, flags = 'i') => new RegExp(searchPattern(text), flags);

/** Like searchPattern, but a space or dash matches any run of spaces and dashes ("Line-2", "line 2") */
const looseNamePattern = text => searchPattern(text).replace(/[-\s]+/g, '[-\\s]*');

/** A case-insensitive RegExp for exactly this text (duplicate-name checks) */
const exactRegex = text => new RegExp(`^${escapeRegex(String(text ?? '').trim())}$`, 'i');

/** The meaningful words of a text, without plural or -ing endings, ready for a regex. */
function searchWords(text) {
  // Words in any language: accented letters stay inside their word
  return String(text).toLowerCase().split(/[^\p{L}\p{M}\p{N}]+/u)
    .filter(w => w.length > 2 && !STOP_WORDS.has(w))
    .map(w => escapeRegex(w.length > 4 ? w.replace(/(ing|es|ed|s)$/, '') : w));
}

/**
 * Conditions that find each meaningful word anywhere in the field, ignoring case.
 * Add them to a query's $and to require every word.
 */
function textConditions(field, text) {
  const words = searchWords(text);
  if (words.length === 0) return [{ [field]: { $regex: escapeRegex(String(text)), $options: 'i' } }];
  return words.map(w => ({ [field]: { $regex: w, $options: 'i' } }));
}

/** A condition matching any of the text's words in any of the fields, or null without words. */
function anyWord(fields, text) {
  const words = searchWords(text);
  if (words.length === 0) return null;
  return { $or: words.flatMap(w => fields.map(field => ({ [field]: { $regex: w, $options: 'i' } }))) };
}

/**
 * The documents that share the most words with the text, best first, each with a score
 * from 0 to 1 (the share of the text's words it contains).
 * @param {Object[]} docs
 * @param {string} text
 * @param {(doc) => string} textOf - the text of one document
 * @param {number} limit
 */
function rankByWords(docs, text, textOf, limit) {
  const words = searchWords(text).map(w => new RegExp(w, 'i'));
  if (words.length === 0) return docs.slice(0, limit).map(doc => ({ ...doc, score: 0 }));
  return docs
    .map(doc => ({ ...doc, score: words.filter(w => w.test(textOf(doc) || '')).length / words.length }))
    .filter(doc => doc.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

module.exports = {
  STOP_WORDS, MAX_SEARCH_LENGTH, escapeRegex, searchPattern, searchRegex, looseNamePattern, exactRegex,
  searchWords, textConditions, anyWord, rankByWords
};
