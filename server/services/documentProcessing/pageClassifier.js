// server/services/documentProcessing/pageClassifier.js
// Heuristic page classification for PDFs — no LLM cost.
// Analyzes pdfjs-dist textContent and operatorList to determine page types.

const { logger } = require('../../utils/errorHandler');
const { KNOWLEDGE_CONFIG } = require('../../config/aiChatConstants');

class PageClassifier {

  /**
   * Classify all pages in a PDF by content type.
   * Uses structural analysis of text layout and drawing operations.
   * @param {Buffer} pdfBuffer
   * @returns {Array<{page: number, type: string, textLength: number, hasDrawnContent: boolean}>}
   */
  async classifyPages(pdfBuffer) {
    const pdfLoader = require('./pdfLoader');

    const { pdfDoc } = await pdfLoader.loadDocument(pdfBuffer);
    const classifications = [];

    for (let i = 1; i <= pdfDoc.numPages; i++) {
      try {
        const page = await pdfDoc.getPage(i);
        const classification = await this._classifyPage(page, i);
        classifications.push(classification);
      } catch (err) {
        logger.warn(`Failed to classify page ${i}`, { error: err.message });
        classifications.push({ page: i, type: 'text', textLength: 0, hasDrawnContent: false });
      }
    }

    const summary = {
      total: classifications.length,
      text: classifications.filter(c => c.type === 'text').length,
      diagram: classifications.filter(c => c.type === 'diagram').length,
      table: classifications.filter(c => c.type === 'table').length,
      mixed: classifications.filter(c => c.type === 'mixed').length,
      blank: classifications.filter(c => c.type === 'blank').length
    };
    logger.info('Page classification complete', summary);

    return classifications;
  }

  /**
   * Classify a single PDF page.
   */
  async _classifyPage(page, pageNumber) {
    const textContent = await page.getTextContent();
    const textAnalysis = this._analyzeTextLayout(textContent);
    const hasDrawnContent = await this._hasDrawnContent(page);

    const {
      MIN_TEXT_FOR_TEXT_PAGE,
      MAX_DIAGRAM_TEXT
    } = KNOWLEDGE_CONFIG;

    const result = {
      page: pageNumber,
      textLength: textAnalysis.charCount,
      hasDrawnContent,
      hasGridPattern: textAnalysis.hasGridPattern,
      type: 'text' // default
    };

    // Classification rules
    if (textAnalysis.charCount < 20 && !hasDrawnContent) {
      result.type = 'blank';
    } else if (textAnalysis.charCount <= (MAX_DIAGRAM_TEXT || 100) && hasDrawnContent) {
      result.type = 'diagram';
    } else if (textAnalysis.hasGridPattern) {
      result.type = 'table';
    } else if (textAnalysis.charCount >= (MIN_TEXT_FOR_TEXT_PAGE || 200) && hasDrawnContent) {
      result.type = 'mixed';
    } else if (textAnalysis.charCount < (MIN_TEXT_FOR_TEXT_PAGE || 200) && hasDrawnContent) {
      result.type = 'diagram';
    }
    // else: default 'text'

    return result;
  }

  /**
   * Analyze text layout to detect grid patterns (tables) and text density.
   */
  _analyzeTextLayout(textContent) {
    const items = textContent.items || [];
    if (items.length === 0) {
      return { charCount: 0, lineCount: 0, hasGridPattern: false, hasLargeGaps: false };
    }

    const charCount = items.reduce((sum, item) => sum + (item.str?.length || 0), 0);

    // Group items by Y-coordinate (rows) with tolerance of 3 units
    const yBuckets = new Map();
    for (const item of items) {
      if (!item.str?.trim()) continue;
      const y = Math.round(item.transform[5] / 3) * 3; // Bucket by ~3 units
      if (!yBuckets.has(y)) yBuckets.set(y, []);
      yBuckets.get(y).push(item);
    }

    const lineCount = yBuckets.size;

    // Detect grid pattern: multiple rows where items have consistent X-coordinate clustering
    let hasGridPattern = false;
    if (lineCount >= 3) {
      // Collect X-positions across all rows
      const xPositionsPerRow = [];
      for (const [, rowItems] of yBuckets) {
        if (rowItems.length >= 2) {
          const xs = rowItems.map(item => Math.round(item.transform[4] / 10) * 10);
          xPositionsPerRow.push(xs);
        }
      }

      // Grid detected if 3+ rows have items at 2+ consistent X positions
      if (xPositionsPerRow.length >= 3) {
        // Count X positions that appear in multiple rows
        const xFrequency = new Map();
        for (const xs of xPositionsPerRow) {
          const unique = [...new Set(xs)];
          for (const x of unique) {
            xFrequency.set(x, (xFrequency.get(x) || 0) + 1);
          }
        }
        // If 2+ X positions appear in 60%+ of rows, it's a table
        const threshold = Math.max(3, xPositionsPerRow.length * 0.6);
        const consistentColumns = [...xFrequency.values()].filter(count => count >= threshold).length;
        hasGridPattern = consistentColumns >= 2;
      }
    }

    // Check for large whitespace gaps (might indicate diagram with scattered labels)
    const hasLargeGaps = this._detectLargeGaps(items);

    return { charCount, lineCount, hasGridPattern, hasLargeGaps };
  }

  /**
   * Check if large spatial gaps exist between text items (suggesting diagram layout).
   */
  _detectLargeGaps(items) {
    if (items.length < 3) return false;

    const ys = items.map(i => i.transform[5]).sort((a, b) => a - b);
    let largeGapCount = 0;

    for (let i = 1; i < ys.length; i++) {
      const gap = Math.abs(ys[i] - ys[i - 1]);
      if (gap > 50) largeGapCount++; // 50 units ≈ large vertical gap
    }

    return largeGapCount >= 2;
  }

  /**
   * Check if page contains drawn content (images, paths, shapes).
   * Examines the page's operator list for drawing operations.
   */
  async _hasDrawnContent(page) {
    try {
      const opList = await page.getOperatorList();
      const pdfLoader = require('./pdfLoader');
      const pdfjsLib = await pdfLoader.getPdfjsLib();
      const OPS = pdfjsLib.OPS;

      // Drawing operations that indicate visual content
      const drawingOps = new Set([
        OPS.paintImageXObject,
        OPS.paintImageXObjectRepeat,
        OPS.paintInlineImageXObject,
        OPS.paintInlineImageXObjectGroup,
        OPS.constructPath,
        OPS.stroke,
        OPS.fill,
        OPS.eoFill,
        OPS.fillStroke,
        OPS.eoFillStroke,
        OPS.shadingFill
      ]);

      let drawCount = 0;
      for (const op of opList.fnArray) {
        if (drawingOps.has(op)) {
          drawCount++;
          if (drawCount >= 3) return true; // At least 3 draw ops = likely has visual content
        }
      }

      return false;
    } catch (err) {
      return false; // If we can't check, assume text-only
    }
  }
}

module.exports = new PageClassifier();
