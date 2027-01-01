// client/src/utils/runs.js
// How a run reads on a card, a strip or an issue: what it makes and its number.
// "Oat Cookie, Wafer · WO-881". A run names a product, a number, or both. A run keeps its
// products' names as they were when it started, in each language the plant had named them.

/**
 * @param {object|null} run - with products ([{ name, names }]) and number
 * @param {Function} [localName] - useLocalName()'s picker, for the person's language
 * @returns {string} '' when there is no run
 */
export const runSays = (run, localName = (item, field) => item[field]) => {
  if (!run) return '';
  return [(run.products || []).map(product => localName(product, 'name')).join(', '), run.number].filter(Boolean).join(' · ');
};
