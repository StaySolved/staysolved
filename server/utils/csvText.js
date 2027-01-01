// utils/csvText.js
// Rows as the text of a spreadsheet file (CSV): a value with a comma, a quote or a line
// break is quoted, and one a spreadsheet would run as a formula is made plain text.

const cell = (value) => {
  if (value === null || value === undefined) return '';
  let text = String(value);
  // A value that starts like a formula would be run by a spreadsheet: a quote in front stops that
  if (/^[=+\-@\t\r]/.test(text) && typeof value !== 'number') text = `'${text}`;
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

/**
 * @param {string[]} columns - the keys, in order (also the header row)
 * @param {object[]} rows
 */
const csvText = (columns, rows) => [columns.map(cell).join(','), ...rows.map(row => columns.map(key => cell(row[key])).join(','))].join('\r\n');

module.exports = { csvText };
