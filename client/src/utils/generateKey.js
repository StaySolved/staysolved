// client/src/utils/generateKey.js
// Shared utility for generating URL-safe keys from display names

/**
 * Generate a URL-safe key from a display name.
 * Converts to lowercase, replaces non-alphanumeric characters with underscores,
 * and trims leading/trailing underscores.
 *
 * @param {string} name - The display name to convert
 * @returns {string} The generated key
 */
export const generateKey = (name) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
