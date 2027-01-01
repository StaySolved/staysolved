// server/services/documentProcessing/pdfLoader.js
// Shared PDF loading utility that configures pdfjs-dist correctly.
// Handles: ESM dynamic import, standard font data path, worker disabling.

const path = require('path');

// Pre-compute the standard fonts path (won't change at runtime)
const STANDARD_FONT_DATA_URL = path.join(
  __dirname, '..', '..', 'node_modules', 'pdfjs-dist', 'standard_fonts'
) + '/';

let _pdfjsLib = null;

/**
 * Get the pdfjs-dist library (cached after first dynamic import).
 * @returns {Promise<object>} pdfjs-dist module
 */
async function getPdfjsLib() {
  if (_pdfjsLib) return _pdfjsLib;
  _pdfjsLib = await import('pdfjs-dist/legacy/build/pdf.mjs');
  return _pdfjsLib;
}

/**
 * Load a PDF document from a buffer with correct font configuration.
 * @param {Buffer} pdfBuffer
 * @returns {Promise<{pdfDoc: object, pdfjsLib: object}>}
 */
async function loadDocument(pdfBuffer) {
  const pdfjsLib = await getPdfjsLib();

  const loadingTask = pdfjsLib.getDocument({
    data: new Uint8Array(pdfBuffer),
    standardFontDataUrl: STANDARD_FONT_DATA_URL,
    // Suppress font warnings for missing system fonts
    useSystemFonts: false
  });

  const pdfDoc = await loadingTask.promise;
  return { pdfDoc, pdfjsLib };
}

module.exports = {
  getPdfjsLib,
  loadDocument,
  STANDARD_FONT_DATA_URL
};
