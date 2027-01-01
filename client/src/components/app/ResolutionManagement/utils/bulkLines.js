// client/src/components/app/ResolutionManagement/utils/bulkLines.js
// Reads what was typed into a bulk import box, one item per line.

import { generateKey } from '../../../../utils/generateKey';

// The server's limit for a key (models/RootCause.js and its two siblings)
export const KEY_MAX_LENGTH = 50;

/** The key the app gives an option when the plant doesn't write one */
export const keyFor = (label) => generateKey(label).slice(0, KEY_MAX_LENGTH);

/** Non-empty lines, trimmed */
export const bulkLines = (text) => text
  .split('\n')
  .map(line => line.trim())
  .filter(Boolean);

/**
 * Options from bulk text. A line is either "key | label" or just a label, which gets
 * its key from the label.
 * @param {string} text
 * @returns {Array<{ key: string, label: string }>}
 */
export const bulkOptions = (text) => bulkLines(text).map((line) => {
  const parts = line.split('|').map(part => part.trim());
  return parts.length >= 2
    ? { key: parts[0], label: parts[1] }
    : { key: keyFor(parts[0]), label: parts[0] };
});
