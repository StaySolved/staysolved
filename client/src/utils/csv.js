// client/src/utils/csv.js
// Tables as CSV files people open in a spreadsheet, and CSV files read back in: the plant's tree, and
// later its products and people, come in from a spreadsheet saved as CSV.

/**
 * One cell: quoted when it holds a comma, quote or line break; a leading = + - @ is
 * neutralised so a spreadsheet never runs a typed problem name as a formula.
 */
function cell(value) {
  if (value === null || value === undefined) return '';
  let text = String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** Rows (the first one the headings) as CSV text */
export const toCsv = rows => rows.map(row => row.map(cell).join(',')).join('\r\n');

/** Saves text as a file the person keeps (a spreadsheet, the plant's configuration) */
export function saveTextFile(filename, text, type) {
  const blob = new Blob([text], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Saves CSV text (made here or by the server) as a .csv file */
export function saveCsvFile(filename, text) {
  saveTextFile(filename.endsWith('.csv') ? filename : `${filename}.csv`, text, 'text/csv;charset=utf-8');
}

/** Saves rows as a .csv file. The byte-order mark lets Excel read accented letters. */
export function downloadCsv(filename, rows) {
  saveCsvFile(filename, `\uFEFF${toCsv(rows)}`);
}

// ---------- Reading ----------

const SEPARATORS = [',', ';', '\t'];

/** The separator a file uses: the one its first line holds most often outside quotes.
 *  (A spreadsheet set to Spanish or German saves "CSV" with semicolons.) */
function separatorOf(text) {
  const counts = new Map(SEPARATORS.map(s => [s, 0]));
  let quoted = false;
  for (const char of text) {
    if (char === '"') quoted = !quoted;
    else if (!quoted && (char === '\n' || char === '\r')) break;
    else if (!quoted && counts.has(char)) counts.set(char, counts.get(char) + 1);
  }
  return SEPARATORS.reduce((best, s) => (counts.get(s) > counts.get(best) ? s : best), ',');
}

/** Every line of a CSV text as a list of cells: quotes, doubled quotes and line breaks inside quotes */
function cellsOf(text, separator) {
  const lines = [];
  let line = [];
  let value = '';
  let quoted = false;
  const endCell = () => { line.push(value); value = ''; };
  const endLine = () => { endCell(); lines.push(line); line = []; };
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (quoted) {
      if (char !== '"') value += char;
      else if (text[i + 1] === '"') { value += '"'; i += 1; } else quoted = false;
    } else if (char === '"' && value === '') quoted = true;
    else if (char === separator) endCell();
    else if (char === '\n') endLine();
    else if (char === '\r') { if (text[i + 1] !== '\n') endLine(); } else value += char;
  }
  if (value !== '' || line.length) endLine();
  return lines;
}

/** A cell as it was typed: trimmed, and without the quote mark this file's own writer puts
 *  before a leading = + - @ */
const typed = value => value.trim().replace(/^'(?=[=+\-@])/, '');

/** A heading as it is compared: lower case, one space between words */
export const sameHeading = heading => String(heading || '').trim().toLowerCase().replace(/\s+/g, ' ');

/**
 * Reads CSV text (comma, semicolon or tab between cells, with or without a byte-order mark).
 * The first line that holds anything is the headings; lines with nothing in them are left out.
 * @param {string} text
 * @returns {{ headings: string[], rows: { line: number, cells: Object<string, string> }[] }}
 *   `headings` as compared (sameHeading), `line` the row's number in the file's table
 *   (the headings are line 1), `cells` by heading.
 */
export function readCsv(text) {
  const clean = String(text || '').replace(/^\uFEFF/, '');
  const lines = cellsOf(clean, separatorOf(clean)).map(cells => cells.map(typed));
  const first = lines.findIndex(cells => cells.some(Boolean));
  if (first === -1) return { headings: [], rows: [] };
  const headings = lines[first].map(sameHeading);
  const rows = [];
  lines.slice(first + 1).forEach((cells, i) => {
    if (!cells.some(Boolean)) return;
    const byHeading = {};
    headings.forEach((heading, column) => { if (heading) byHeading[heading] = cells[column] || ''; });
    rows.push({ line: i + 2, cells: byHeading });
  });
  return { headings: headings.filter(Boolean), rows };
}

/**
 * The rows of a file by the columns a page asks for. A column is found by its key or by
 * its heading in the person's language, so a file made from the page's example works in
 * any language.
 * @param {{ headings: string[], rows: object[] }} file - from readCsv
 * @param {{ key: string, label: string, required?: boolean }[]} columns
 * @returns {{ rows: object[], missing: string[], unknown: string[] }} rows by column key
 *   (each with its `line`), the required columns the file lacks (their labels), and the
 *   headings no column answers to
 */
export function rowsByColumn(file, columns) {
  const headingOf = column => [column.label, column.key].map(sameHeading).find(h => file.headings.includes(h));
  const found = columns.map(column => ({ column, heading: headingOf(column) }));
  const used = new Set(found.map(f => f.heading).filter(Boolean));
  return {
    rows: file.rows.map(({ line, cells }) => ({
      line,
      ...Object.fromEntries(found.filter(f => f.heading).map(f => [f.column.key, cells[f.heading] || '']))
    })),
    missing: found.filter(f => f.column.required && !f.heading).map(f => f.column.label),
    unknown: file.headings.filter(heading => !used.has(heading))
  };
}
