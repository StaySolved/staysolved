// server/services/knowledgeService.js
// Handles: PDF text extraction → chunking → embedding → storage
// v2 pipeline: page-aware extraction, page number tracking, vision processing support
// OCR fallback: When text extraction yields no text (scanned PDFs), renders pages
// to images via pdfjs-dist + canvas and runs Tesseract.js OCR.

const fs = require('fs');
const os = require('os');
const path = require('path');
const { logger } = require('../utils/errorHandler');
const { KNOWLEDGE_CONFIG, EMBEDDING_CONFIG } = require('../config/aiChatConstants');
const { ocrLanguages } = require('../utils/ocrLanguages');
const plantSettingsService = require('./plantSettingsService');
const embeddingService = require('./embeddingService');
const KnowledgeChunk = require('../models/KnowledgeChunk');
const AssetDocument = require('../models/AssetDocument');

class KnowledgeService {

  /**
   * Process an uploaded document: extract text → chunk → embed → store.
   * Routes to v2 (page-aware + optional vision) or v1 (legacy text-only).
   * Called asynchronously after upload (non-blocking to user).
   */
  async processDocument(documentId) {
    const doc = await AssetDocument.findById(documentId)
      .populate('asset', 'name path')
      .populate('assets', 'name path');
    if (!doc) throw new Error(`Document ${documentId} not found`);

    try {
      await AssetDocument.updateOne({ _id: documentId }, {
        $set: { processingStatus: 'processing', processingProgress: { stage: 'starting', currentPage: 0, totalPages: 0 } }
      });

      const startTime = Date.now();

      // Download file
      const buffer = await this._downloadFile(doc);

      // Route based on file type
      if (doc.file.mimeType === 'application/pdf') {
        return await this._processPdf(doc, documentId, buffer, startTime);
      } else if (doc.file.mimeType === 'text/plain' || doc.file.mimeType === 'text/markdown') {
        return await this._processTextFile(doc, documentId, buffer, startTime);
      } else {
        throw new Error(`Unsupported MIME type: ${doc.file.mimeType}`);
      }

    } catch (error) {
      await AssetDocument.updateOne({ _id: documentId }, {
        $set: {
          processingStatus: 'failed',
          processingError: error.message,
          processingProgress: null
        }
      });
      logger.error('Document processing failed', {
        documentId: documentId.toString(),
        error: error.message
      });
      throw error;
    }
  }

  /**
   * Process a PDF using page-aware v2 pipeline.
   * Extracts text page-by-page, preserving page boundaries.
   * If vision processing is available, classifies and processes visual pages.
   */
  async _processPdf(doc, documentId, buffer, startTime) {
    // 1. Extract text page-by-page
    await this._updateProgress(documentId, 'extracting_text', 0, 0);
    const { pageTexts, totalPages } = await this.extractTextByPage(buffer);

    await this._updateProgress(documentId, 'extracting_text', 0, totalPages);

    logger.info('Page-aware text extraction complete', {
      documentId: documentId.toString(),
      totalPages,
      pagesWithText: pageTexts.filter(p => p.text.length > 20).length
    });

    // 1b. Scanned pages have no text of their own: read them with OCR, in the plant's
    // languages. (This was written and never called, so a scanned manual gave nothing.)
    const scannedPages = this.pagesNeedingOcr(pageTexts);
    let ocrPages = 0;
    if (scannedPages.length) {
      await this._updateProgress(documentId, 'reading_scanned_pages', 0, scannedPages.length);
      const { defaultLanguage } = await plantSettingsService.getSettings();
      const read = await this.extractTextWithOCR(buffer, scannedPages, ocrLanguages(defaultLanguage));
      for (const page of pageTexts) {
        if (read.has(page.pageNumber)) { page.text = read.get(page.pageNumber); ocrPages += 1; }
      }
    }

    // 2. Check if vision processing is available (graceful degradation)
    let visualChunks = [];
    let classifications = [];
    let diagramPages = 0;
    let tablePages = 0;

    try {
      const pageClassifier = require('./documentProcessing/pageClassifier');
      const visionService = require('./documentProcessing/visionDescriptionService');

      await this._updateProgress(documentId, 'classifying_pages', 0, totalPages);
      classifications = await pageClassifier.classifyPages(buffer);

      const visualPagesList = classifications.filter(c =>
        ['diagram', 'table', 'mixed'].includes(c.type)
      );
      diagramPages = classifications.filter(c => c.type === 'diagram').length;
      tablePages = classifications.filter(c => c.type === 'table').length;

      if (visualPagesList.length > 0 && visionService.isAvailable()) {
        await this._updateProgress(documentId, 'processing_visual_pages', 0, visualPagesList.length);
        visualChunks = await this._processVisualPages(
          doc, documentId, buffer, pageTexts, visualPagesList
        );
      }
    } catch (err) {
      // Vision not available — continue with text-only
      logger.info('Vision processing not available, proceeding with text-only', {
        documentId: documentId.toString(),
        reason: err.message
      });
    }

    // 3. Chunk text pages with page number tracking
    await this._updateProgress(documentId, 'chunking', 0, totalPages);
    const textChunks = this.chunkTextWithPages(pageTexts);

    // 4. Merge text + visual chunks, sort by page number
    const allChunks = [...textChunks, ...visualChunks]
      .sort((a, b) => (a.pageNumber || 0) - (b.pageNumber || 0));

    // Re-index after merge
    allChunks.forEach((c, i) => { c.index = i; });

    // 5. Delete existing chunks for this document (re-processing safe)
    await KnowledgeChunk.deleteMany({ document: documentId });

    // 6. Embed and store in batches
    await this._updateProgress(documentId, 'embedding', 0, allChunks.length);
    const storedCount = await this._embedAndStore(doc, documentId, allChunks, totalPages);

    // 7. Compute total text length
    const totalTextLength = allChunks.reduce((sum, c) => sum + (c.text?.length || 0), 0);

    // 8. Update document with final status
    await AssetDocument.updateOne({ _id: documentId }, {
      $set: {
        processingStatus: 'completed',
        extractedTextLength: totalTextLength,
        chunkCount: storedCount,
        totalPages,
        processingVersion: 2,
        pageClassification: classifications.length > 0 ? classifications : undefined,
        processingMetrics: {
          extractionMethod: visualChunks.length > 0 ? 'page-aware-vision' : 'page-aware-text',
          processingTimeMs: Date.now() - startTime,
          ocrPages,
          diagramPages,
          tablePages,
          textPages: totalPages - diagramPages - tablePages
        },
        processingProgress: null
      }
    });

    logger.info('Document processed successfully (v2)', {
      documentId: documentId.toString(),
      chunks: storedCount,
      textLength: totalTextLength,
      totalPages,
      diagramPages,
      tablePages,
      processingTimeMs: Date.now() - startTime
    });

    return { chunks: storedCount, textLength: totalTextLength, totalPages };
  }

  /**
   * Process a text/markdown file (no page tracking needed).
   */
  async _processTextFile(doc, documentId, buffer, startTime) {
    const rawText = buffer.toString('utf-8');
    if (!rawText || rawText.trim().length === 0) {
      throw new Error('No text could be extracted from document');
    }

    const chunks = this.chunkText(rawText);
    await KnowledgeChunk.deleteMany({ document: documentId });
    const storedCount = await this._embedAndStore(doc, documentId, chunks.map(c => ({
      ...c,
      pageNumber: null,
      pageNumbers: [],
      chunkType: 'text'
    })), 0);

    await AssetDocument.updateOne({ _id: documentId }, {
      $set: {
        processingStatus: 'completed',
        extractedTextLength: rawText.length,
        chunkCount: storedCount,
        totalPages: 0,
        processingVersion: 2,
        processingMetrics: {
          extractionMethod: 'text-direct',
          processingTimeMs: Date.now() - startTime,
          textPages: 0
        },
        processingProgress: null
      }
    });

    return { chunks: storedCount, textLength: rawText.length };
  }

  // ─── PAGE-AWARE EXTRACTION ──────────────────────────────────────

  /**
   * Extract text page-by-page from a PDF buffer.
   * Uses pdfjs-dist to iterate each page and get textContent.
   * Returns array of { pageNumber, text } and total page count.
   */
  async extractTextByPage(pdfBuffer) {
    const pdfLoader = require('./documentProcessing/pdfLoader');
    const tableDetector = require('./documentProcessing/tableDetector');

    const { pdfDoc } = await pdfLoader.loadDocument(pdfBuffer);
    const totalPages = pdfDoc.numPages;
    const pageTexts = [];

    for (let i = 1; i <= totalPages; i++) {
      try {
        const page = await pdfDoc.getPage(i);
        const content = await page.getTextContent();

        // Build text preserving some spatial layout
        const items = content.items;
        let text = '';
        let lastY = null;

        for (const item of items) {
          if (item.str === undefined) continue;
          // Detect line breaks by Y-coordinate changes
          if (lastY !== null && Math.abs(item.transform[5] - lastY) > 2) {
            text += '\n';
          } else if (text.length > 0 && !text.endsWith(' ') && !text.endsWith('\n')) {
            text += ' ';
          }
          text += item.str;
          lastY = item.transform[5];
        }

        // Run text-based table detection on the page's textContent
        // This works without any vision/LLM — pure geometry analysis
        let tableData = null;
        try {
          const tableResult = tableDetector.detectAndExtractTable(content);
          if (tableResult.isTable && tableResult.markdownTable) {
            tableData = tableResult.markdownTable;
          }
        } catch (tableErr) {
          // Table detection is non-critical — continue with plain text
        }

        pageTexts.push({
          pageNumber: i,
          text: text.trim(),
          tableData
        });
      } catch (pageError) {
        logger.warn(`Failed to extract text from page ${i}`, { error: pageError.message });
        pageTexts.push({ pageNumber: i, text: '', tableData: null });
      }
    }

    return { pageTexts, totalPages };
  }

  // ─── PAGE-AWARE CHUNKING ────────────────────────────────────────

  /**
   * Split page-grouped text into overlapping chunks, tracking page numbers.
   * Each chunk knows which page(s) it came from.
   * Pages with detected tables get a separate table chunk with the markdown table.
   * No hard cap — processes ALL pages. Rate limiting via batch delays.
   * @param {Array<{pageNumber: number, text: string, tableData?: string}>} pageTexts
   * @returns {Array<{text: string, index: number, pageNumber: number, pageNumbers: number[], chunkType: string, tableData?: string}>}
   */
  chunkTextWithPages(pageTexts) {
    const { CHUNK_SIZE, CHUNK_OVERLAP, MAX_CHUNKS_PER_DOCUMENT } = KNOWLEDGE_CONFIG;
    const chunks = [];
    let carryover = { text: '', fromPage: null };

    for (const { pageNumber, text, tableData } of pageTexts) {
      // If this page has a detected table, emit a dedicated table chunk
      if (tableData && tableData.length > 20 && chunks.length < MAX_CHUNKS_PER_DOCUMENT) {
        chunks.push({
          text: tableData,
          index: chunks.length,
          pageNumber,
          pageNumbers: [pageNumber],
          chunkType: 'table',
          tableData
        });
      }

      if (!text || text.length < 5) {
        // Preserve carryover for blank pages — they still advance page count
        continue;
      }

      // Combine carryover from previous page with this page's text
      let combinedText = carryover.text ? carryover.text + '\n' + text : text;
      let startPage = carryover.fromPage || pageNumber;
      carryover = { text: '', fromPage: null };

      let position = 0;

      while (position < combinedText.length && chunks.length < MAX_CHUNKS_PER_DOCUMENT) {
        let end = Math.min(position + CHUNK_SIZE, combinedText.length);

        // Try to break at a sentence boundary
        if (end < combinedText.length) {
          const searchStart = Math.max(end - 100, position);
          const segment = combinedText.slice(searchStart, end);
          const lastBreak = Math.max(
            segment.lastIndexOf('. '),
            segment.lastIndexOf('.\n'),
            segment.lastIndexOf('! '),
            segment.lastIndexOf('? '),
            segment.lastIndexOf('\n\n')
          );
          if (lastBreak > 0) {
            end = searchStart + lastBreak + 1;
          }
        }

        const chunkText = combinedText.slice(position, end).trim();
        if (chunkText.length > 20) {
          // Determine page coverage for this chunk
          const pageNumbers = startPage === pageNumber
            ? [pageNumber]
            : [startPage, pageNumber];

          chunks.push({
            text: chunkText,
            index: chunks.length,
            pageNumber: startPage,
            pageNumbers: [...new Set(pageNumbers)],
            chunkType: 'text'
          });

          // After first chunk from combined text, remaining is on current page
          startPage = pageNumber;
        }

        // Move forward with overlap
        const newPosition = end - CHUNK_OVERLAP;
        if (newPosition <= position) {
          position = end;
        } else {
          position = newPosition;
        }
      }

      // Carry remainder to next page (for overlap across page boundaries)
      const remainder = combinedText.length > CHUNK_OVERLAP
        ? combinedText.slice(combinedText.length - CHUNK_OVERLAP)
        : '';
      if (remainder.length > 20) {
        carryover = { text: remainder, fromPage: pageNumber };
      }
    }

    return chunks;
  }

  // ─── LEGACY CHUNKING (kept for text/plain files) ────────────────

  /**
   * Split text into overlapping chunks (no page tracking).
   * Used for text/plain and text/markdown files.
   */
  chunkText(text) {
    const { CHUNK_SIZE, CHUNK_OVERLAP, MAX_CHUNKS_PER_DOCUMENT } = KNOWLEDGE_CONFIG;
    const chunks = [];
    let position = 0;

    while (position < text.length && chunks.length < MAX_CHUNKS_PER_DOCUMENT) {
      let end = Math.min(position + CHUNK_SIZE, text.length);

      // Try to break at a sentence boundary
      if (end < text.length) {
        const searchStart = Math.max(end - 100, position);
        const segment = text.slice(searchStart, end);
        const lastBreak = Math.max(
          segment.lastIndexOf('. '),
          segment.lastIndexOf('.\n'),
          segment.lastIndexOf('! '),
          segment.lastIndexOf('? '),
          segment.lastIndexOf('\n\n')
        );
        if (lastBreak > 0) {
          end = searchStart + lastBreak + 1;
        }
      }

      const chunkText = text.slice(position, end).trim();
      if (chunkText.length > 20) {
        chunks.push({
          text: chunkText,
          index: chunks.length
        });
      }

      const newPosition = end - CHUNK_OVERLAP;
      if (newPosition <= position) {
        position = end;
      } else {
        position = newPosition;
      }
    }

    return chunks;
  }

  // ─── VISUAL PAGE PROCESSING ────────

  /**
   * Process diagram/table/mixed pages using vision LLM.
   * Returns additional chunks with descriptions of visual content.
   * @param {Object} doc - AssetDocument
   * @param {string} documentId
   * @param {Buffer} buffer - PDF buffer
   * @param {Array} pageTexts - Text extracted per page
   * @param {Array} visualPages - Pages classified as diagram/table/mixed
   * @returns {Array} Visual content chunks
   */
  async _processVisualPages(doc, documentId, buffer, pageTexts, visualPages) {
    const pageRenderer = require('./documentProcessing/pageRenderer');
    const visionService = require('./documentProcessing/visionDescriptionService');
    const chunks = [];

    for (let i = 0; i < visualPages.length; i++) {
      const vp = visualPages[i];
      const pageNum = vp.page;

      try {
        await this._updateProgress(documentId, 'processing_visual_pages', i + 1, visualPages.length);

        const imageBuffer = await pageRenderer.renderPage(buffer, pageNum, 2);
        const surroundingText = pageTexts.find(p => p.pageNumber === pageNum)?.text?.slice(0, 200) || '';

        if (vp.type === 'table' || vp.type === 'mixed') {
          const tableMarkdown = await visionService.extractTableFromImage(imageBuffer, {
            sourceTitle: doc.title,
            pageNumber: pageNum,
            surroundingText
          });
          if (tableMarkdown && tableMarkdown.length > 20) {
            chunks.push({
              text: tableMarkdown,
              index: 0, // Re-indexed after merge
              pageNumber: pageNum,
              pageNumbers: [pageNum],
              chunkType: 'table',
              tableData: tableMarkdown
            });
          }
        }

        if (vp.type === 'diagram' || vp.type === 'mixed') {
          const description = await visionService.describeDiagramPage(imageBuffer, {
            sourceTitle: doc.title,
            pageNumber: pageNum,
            surroundingText
          });
          if (description && description.length > 20) {
            chunks.push({
              text: description,
              index: 0,
              pageNumber: pageNum,
              pageNumbers: [pageNum],
              chunkType: 'image_description'
            });
          }
        }
      } catch (err) {
        logger.warn(`Vision processing failed for page ${pageNum}`, {
          documentId: documentId.toString(),
          error: err.message
        });
      }
    }

    return chunks;
  }

  // ─── EMBEDDING & STORAGE ────────────────────────────────────────

  /**
   * Embed chunks and store in KnowledgeChunk collection.
   * Processes in batches with rate-limiting delays.
   */
  async _embedAndStore(doc, documentId, chunks, _totalPages) {
    const BATCH_SIZE = EMBEDDING_CONFIG.BATCH_SIZE;
    const { BATCH_DELAY_MS } = KNOWLEDGE_CONFIG;
    let storedCount = 0;

    for (let i = 0; i < chunks.length; i += BATCH_SIZE) {
      const batch = chunks.slice(i, i + BATCH_SIZE);
      const texts = batch.map(c => c.text);

      const embeddings = await embeddingService.generateEmbeddingsBatch(texts);

      // Build linked asset lists from the document's assets array
      const linkedAssetIds = (doc.assets || []).map(a => a._id || a);
      const linkedAssetNames = (doc.assets || []).map(a => a.name).filter(Boolean);

      const chunkDocs = batch.map((chunk, idx) => ({
        document: documentId,
        asset: doc.asset?._id || doc.asset || null,
        text: chunk.text,
        chunkIndex: chunk.index,
        totalChunks: chunks.length,
        pageNumber: chunk.pageNumber || null,
        pageNumbers: chunk.pageNumbers || [],
        chunkType: chunk.chunkType || 'text',
        tableData: chunk.tableData || null,
        processingVersion: 2,
        sourceTitle: doc.title,
        sourceCategory: doc.category,
        assetName: doc.asset?.name || '',
        assetPath: doc.asset?.path || '',
        linkedAssets: linkedAssetIds,
        linkedAssetNames: linkedAssetNames,
        embedding: embeddings[idx] || [],
        deletedAt: null
      }));

      await KnowledgeChunk.insertMany(chunkDocs);
      storedCount += chunkDocs.length;

      await this._updateProgress(documentId, 'embedding', storedCount, chunks.length);

      // Rate-limiting delay between batches
      if (i + BATCH_SIZE < chunks.length) {
        await new Promise(r => setTimeout(r, BATCH_DELAY_MS));
      }
    }

    return storedCount;
  }

  // ─── HELPERS ────────────────────────────────────────────────────

  /**
   * Download file from Cloudinary URL.
   */
  async _downloadFile(doc) {
    const url = doc.file?.cloudinaryUrl || doc.file?.url;
    if (!url) throw new Error('No file URL found on document');

    return require('../utils/fileStorage').readStoredFile(url);
  }

  /**
   * Update processing progress on document (for UI polling).
   */
  async _updateProgress(documentId, stage, current, total) {
    try {
      await AssetDocument.updateOne({ _id: documentId }, {
        $set: {
          processingProgress: {
            stage,
            currentPage: current,
            totalPages: total
          }
        }
      });
    } catch (err) {
      // Non-critical — don't fail processing because of progress update
    }
  }

  // ─── OCR FALLBACK ──────────────────────────────────────────────

  /**
   * Reads the pages a PDF has no text for (a scan) with Tesseract: each page is drawn to an
   * image (documentProcessing/pageRenderer.js), then recognised in the plant's languages (see
   * utils/ocrLanguages.js). Tesseract fetches a language's data file the first time it is
   * used (from the jsDelivr CDN, about 10 MB a language) and keeps it in the temp folder;
   * on a server with no way out, scanned pages simply stay unread.
   * @param {Buffer} pdfBuffer
   * @param {number[]} pageNumbers - the pages to read (1-based)
   * @param {string[]} languages - Tesseract language names, the most likely first
   * @returns {Promise<Map<number, string>>} the text found, by page number
   */
  async extractTextWithOCR(pdfBuffer, pageNumbers, languages = ['eng']) {
    const SCALE = 2;
    const found = new Map();
    if (!pageNumbers.length) return found;

    let worker = null;
    try {
      const pdfLoader = require('./documentProcessing/pdfLoader');
      const pageRenderer = require('./documentProcessing/pageRenderer');
      const { createWorker } = require('tesseract.js');
      const cachePath = path.join(os.tmpdir(), 'staysolved-ocr');
      fs.mkdirSync(cachePath, { recursive: true });

      const { pdfDoc } = await pdfLoader.loadDocument(pdfBuffer);
      try {
        worker = await createWorker(languages, undefined, { cachePath });
      } catch (languageError) {
        // One language's data could not be fetched: English alone is better than nothing
        if (languages.length === 1 && languages[0] === 'eng') throw languageError;
        logger.warn('OCR languages unavailable, reading as English', { languages, error: languageError.message || String(languageError) });
        worker = await createWorker('eng', undefined, { cachePath });
      }

      for (const pageNumber of pageNumbers) {
        try {
          const imageBuffer = await pageRenderer.renderLoadedPage(pdfDoc, pageNumber, SCALE);
          const { data: { text } } = await worker.recognize(imageBuffer);
          if (text?.trim()) found.set(pageNumber, text.trim());
        } catch (pageError) {
          logger.warn(`OCR failed for page ${pageNumber}`, { error: pageError.message });
        }
      }

      logger.info('OCR extraction completed', { languages, pagesTried: pageNumbers.length, pagesWithText: found.size });
    } catch (error) {
      logger.error('OCR extraction failed', { error: error.message || String(error) });
    } finally {
      if (worker) await worker.terminate().catch(() => {});
    }
    return found;
  }

  /**
   * The pages worth reading with OCR: those with next to no text of their own, up to the
   * limit (OCR takes seconds a page).
   * @param {Array<{pageNumber: number, text: string}>} pageTexts
   * @returns {number[]}
   */
  pagesNeedingOcr(pageTexts) {
    return pageTexts
      .filter(page => (page.text || '').length < KNOWLEDGE_CONFIG.MIN_TEXT_FOR_OCR_FALLBACK)
      .map(page => page.pageNumber)
      .slice(0, KNOWLEDGE_CONFIG.OCR_MAX_PAGES);
  }

  // ─── RECOVERY & CLEANUP ────────────────────────────────────────

  /**
   * Recovery: reset documents stuck in 'processing' status (e.g., after server crash).
   * Called once on server startup. Marks them as 'failed' so they can be reprocessed.
   */
  async recoverStuckDocuments() {
    try {
      const result = await AssetDocument.updateMany(
        { processingStatus: 'processing' },
        { $set: { processingStatus: 'failed', processingError: 'Processing interrupted by server restart', processingProgress: null } }
      );
      if (result.modifiedCount > 0) {
        logger.info(`Recovered ${result.modifiedCount} stuck document(s) from 'processing' to 'failed'`);
      }
    } catch (error) {
      logger.error('Failed to recover stuck documents', { error: error.message });
    }
  }

  /**
   * Delete all chunks for a document (when document is deleted).
   */
  async deleteDocumentChunks(documentId) {
    const result = await KnowledgeChunk.deleteMany({ document: documentId });
    logger.info('Deleted knowledge chunks', {
      documentId: documentId.toString(),
      deletedCount: result.deletedCount
    });
    return result.deletedCount;
  }
}

module.exports = new KnowledgeService();
