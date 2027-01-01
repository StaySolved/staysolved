// server/services/documentProcessing/pageRenderer.js
// Renders individual PDF pages to PNG images, for the document viewer, Merlin's page
// references, the vision descriptions and OCR.
//
// The page is drawn on a canvas from pdfjs-dist's own canvas factory. pdfjs 4 draws a
// page's pictures on canvases of its own kind (@napi-rs/canvas) before placing them, and
// a canvas from the other library (node-canvas) refuses those: "Image or Canvas expected".
// Every page that held a picture, which is most pages of a manual, failed to render.

const pdfLoader = require('./pdfLoader');

class PageRenderer {

  /**
   * Render a single PDF page to a PNG image buffer.
   * @param {Buffer} pdfBuffer - Full PDF file as buffer
   * @param {number} pageNumber - 1-indexed page number
   * @param {number} [scale=2] - Render scale (2 = good quality for vision LLM and display)
   * @returns {Buffer} PNG image buffer
   */
  async renderPage(pdfBuffer, pageNumber, scale = 2) {
    const { pdfDoc } = await pdfLoader.loadDocument(pdfBuffer);
    return this.renderLoadedPage(pdfDoc, pageNumber, scale);
  }

  /**
   * Render one page of a document that is already loaded (several pages of one PDF, as
   * OCR does, without loading it again for each).
   * @param {object} pdfDoc - from pdfLoader.loadDocument
   * @param {number} pageNumber - 1-indexed page number
   * @param {number} [scale=2]
   * @returns {Buffer} PNG image buffer
   */
  async renderLoadedPage(pdfDoc, pageNumber, scale = 2) {
    if (pageNumber < 1 || pageNumber > pdfDoc.numPages) {
      throw new Error(`Page ${pageNumber} out of range (1-${pdfDoc.numPages})`);
    }

    const page = await pdfDoc.getPage(pageNumber);
    const viewport = page.getViewport({ scale });

    const factory = pdfDoc.canvasFactory;
    const drawing = factory.create(Math.ceil(viewport.width), Math.ceil(viewport.height));
    try {
      // White background (some PDFs have transparent backgrounds)
      drawing.context.fillStyle = '#ffffff';
      drawing.context.fillRect(0, 0, drawing.canvas.width, drawing.canvas.height);

      await page.render({ canvasContext: drawing.context, viewport }).promise;

      return drawing.canvas.toBuffer('image/png');
    } finally {
      factory.destroy(drawing);
    }
  }

  /**
   * Render a single PDF page to a base64 data URL string.
   * Suitable for embedding in LLM vision messages.
   * @param {Buffer} pdfBuffer
   * @param {number} pageNumber
   * @param {number} [scale=2]
   * @returns {string} Data URL (e.g., 'data:image/png;base64,...')
   */
  async renderPageToBase64(pdfBuffer, pageNumber, scale = 2) {
    const imageBuffer = await this.renderPage(pdfBuffer, pageNumber, scale);
    const base64 = imageBuffer.toString('base64');
    return `data:image/png;base64,${base64}`;
  }

  /**
   * Get total page count for a PDF.
   * @param {Buffer} pdfBuffer
   * @returns {number}
   */
  async getPageCount(pdfBuffer) {
    const { pdfDoc } = await pdfLoader.loadDocument(pdfBuffer);
    return pdfDoc.numPages;
  }
}

module.exports = new PageRenderer();
