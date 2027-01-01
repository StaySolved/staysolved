// client/src/components/app/AuditLog/utils/changes.js
// What a record of the trail changed: the fields whose value differs between its "before"
// and its "after", each as words a person can read.

const MAX_LENGTH = 80;

const isPlain = value => value !== null && typeof value === 'object' && !Array.isArray(value);

/** One level of names for a nested record: { options: { a: 1 } } -> { 'options.a': 1 } */
const flatten = (value, prefix = '') => {
  if (!isPlain(value)) return prefix ? { [prefix]: value } : {};
  return Object.entries(value).reduce((acc, [key, inner]) => (
    { ...acc, ...flatten(inner, prefix ? `${prefix}.${key}` : key) }
  ), {});
};

const words = (value) => {
  if (value === undefined || value === null || value === '') return '';
  const text = typeof value === 'object' ? JSON.stringify(value) : String(value);
  return text.length > MAX_LENGTH ? `${text.slice(0, MAX_LENGTH)}…` : text;
};

const asText = item => (typeof item === 'object' ? JSON.stringify(item) : String(item));

/**
 * A field as the page shows it. A list that changed is read as what was added to it and
 * what was taken away, which is what a reader wants of a role's permissions; anything else
 * as what it was and what it became.
 */
const read = (field, was, is) => {
  if (Array.isArray(was ?? []) && Array.isArray(is ?? []) && (Array.isArray(was) || Array.isArray(is))) {
    const before = (was || []).map(asText);
    const after = (is || []).map(asText);
    return { field, added: after.filter(item => !before.includes(item)), removed: before.filter(item => !after.includes(item)) };
  }
  return { field, before: words(was), after: words(is) };
};

/**
 * @param {object|null} before
 * @param {object|null} after
 * @returns {Array<{field: string, before: string, after: string}|{field: string, added: string[], removed: string[]}>}
 *   only the fields that differ
 */
export const changesOf = (before, after) => {
  const was = flatten(before || {});
  const is = flatten(after || {});
  return [...new Set([...Object.keys(was), ...Object.keys(is)])]
    .filter(field => JSON.stringify(was[field]) !== JSON.stringify(is[field]))
    .map(field => read(field, was[field], is[field]))
    // "Nothing" that became another kind of nothing (no value, an empty one) is no change to read
    .filter(change => (change.added ? change.added.length + change.removed.length > 0 : change.before !== change.after));
};
