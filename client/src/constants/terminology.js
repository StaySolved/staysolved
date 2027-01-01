/**
 * Plant wording defaults: the words shown for lines, tooling, products and
 * setup sheets until the plant's own words load (Setup > Plant Wording).
 *
 * Source of truth: server/constants/terminology.js. Keep the values in sync.
 * Components read the words through usePlantTerms(), never from here directly.
 */

export const TERM_KEYS = ['line', 'tooling', 'product', 'setupSheet', 'station'];

export const DEFAULT_TERMINOLOGY = {
  line: { singular: 'Line', plural: 'Lines' },
  tooling: { singular: 'Tooling', plural: 'Tooling' },
  product: { singular: 'Product', plural: 'Products' },
  setupSheet: { singular: 'Setup Sheet', plural: 'Setup Sheets' },
  station: { singular: 'Station', plural: 'Stations' }
};

// The name of each word's plural where code and sentences use it: terms.lines, {{stations}}
export const TERM_PLURALS = { line: 'lines', tooling: 'toolings', product: 'products', setupSheet: 'setupSheets', station: 'stations' };

export const TERM_MAX_LENGTH = 30;
