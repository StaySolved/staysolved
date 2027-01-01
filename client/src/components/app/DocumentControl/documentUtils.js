// client/src/components/app/DocumentControl/documentUtils.js
// Shared utility functions for the Document Control module

import i18n from '../../../i18n';

/**
 * Format a date string for display.
 * @param {string} dateStr - ISO date string
 * @param {boolean} [includeTime=false] - Whether to include time
 * @returns {string} Formatted date string
 */
export function formatDate(dateStr, includeTime = false) {
  if (!dateStr) return '';
  const opts = { year: 'numeric', month: 'short', day: 'numeric' };
  if (includeTime) {
    opts.hour = '2-digit';
    opts.minute = '2-digit';
  }
  return new Date(dateStr).toLocaleDateString(i18n.language, opts);
}

/**
 * Format bytes into a human-readable file size string.
 * @param {number} bytes
 * @returns {string}
 */
export function formatFileSize(bytes) {
  if (!bytes) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
