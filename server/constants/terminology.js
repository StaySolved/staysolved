/**
 * Plant wording: the words users and Merlin see for the core records.
 *
 * Each plant chooses its own words in Plant Settings (PlantSettings.terminology).
 * These are the defaults for a fresh install. The code always says Line (the word a plant
 * sees for it is "Line" until it picks its own),
 * Tooling, Product and SetupSheet; only the words shown change.
 * Client counterpart: client/src/constants/terminology.js (keep in sync).
 */

const TERM_KEYS = ['line', 'tooling', 'product', 'setupSheet', 'station'];

const DEFAULT_TERMINOLOGY = {
  line: { singular: 'Line', plural: 'Lines' },
  tooling: { singular: 'Tooling', plural: 'Tooling' },
  product: { singular: 'Product', plural: 'Products' },
  setupSheet: { singular: 'Setup Sheet', plural: 'Setup Sheets' },
  station: { singular: 'Station', plural: 'Stations' }
};

const TERM_MAX_LENGTH = 30;

// What the plant calls the AI assistant, until it says otherwise
const DEFAULT_AI_NAME = 'Merlin';
const AI_NAME_MAX_LENGTH = 30;

// Names a plant may have its own word for, beside the assistant's: the improvement
// methods. { key: the name until the plant says otherwise }. In a sentence: {{sixs}}.
const METHOD_NAMES = { sixs: '6S', kaizen: 'Kaizen' };

module.exports = {
  METHOD_NAMES,
  DEFAULT_AI_NAME,
  AI_NAME_MAX_LENGTH,
  TERM_KEYS,
  DEFAULT_TERMINOLOGY,
  TERM_MAX_LENGTH,
};
