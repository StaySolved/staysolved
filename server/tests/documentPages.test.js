// tests/documentPages.test.js
// Scanned documents and page images.
// - A PDF page that holds a picture is drawn to an image. Every such page used to fail with
//   "Image or Canvas expected", so the document viewer, Merlin's page references and OCR
//   had nothing to show for most pages of a manual.
// - A scanned PDF (pictures of text, no text of its own) is read with OCR in the plant's
//   language. The OCR step was written and never called, and read English only.
// The recognition itself is replaced here: Tesseract fetches its language data from the
// internet the first time, and the tests run without it.

const { createCanvas } = require('canvas');
const { startTestApp, stopTestApp, createAdminAgent } = require('./helpers/testApp');

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47]);
const SCAN_TEXT = 'Apague el quemador antes de ajustar la tensión de la banda. Presión de gas: 20 mbar.';

/** A one-page PDF that is a picture of text: what a scanner makes */
function scannedPdf(lines) {
  const WIDTH = 1240;
  const HEIGHT = 1754;
  const picture = createCanvas(WIDTH, HEIGHT);
  const pen = picture.getContext('2d');
  pen.fillStyle = '#fff';
  pen.fillRect(0, 0, WIDTH, HEIGHT);
  pen.fillStyle = '#000';
  pen.font = '34px sans-serif';
  lines.forEach((line, i) => pen.fillText(line, 90, 160 + i * 64));
  const pdf = createCanvas(WIDTH / 2, HEIGHT / 2, 'pdf');
  pdf.getContext('2d').drawImage(picture, 0, 0, WIDTH / 2, HEIGHT / 2);
  return pdf.toBuffer('application/pdf');
}

let app;
let admin;
let scan;

beforeAll(async () => {
  app = await startTestApp();
  admin = await createAdminAgent(app);
  await admin.put('/api/plant-settings/modules').send({ modules: { documents: true } });
  scan = scannedPdf(['Manual del horno', 'Apague el quemador antes de ajustar.']);
});
afterAll(async () => {
  jest.restoreAllMocks();
  await stopTestApp();
});

describe('which languages a scan is read in', () => {
  const { ocrLanguages } = require('../utils/ocrLanguages');

  test("the plant's language first, then English", () => {
    expect(ocrLanguages('es', '')).toEqual(['spa', 'eng']);
    expect(ocrLanguages('pt-BR', '')).toEqual(['por', 'eng']);
    expect(ocrLanguages('en', '')).toEqual(['eng']);
  });

  test('a language Tesseract has no name for here, or none, is read as English', () => {
    expect(ocrLanguages('xx', '')).toEqual(['eng']);
    expect(ocrLanguages(undefined, '')).toEqual(['eng']);
  });

  test('OCR_LANGUAGES overrides both, and anything that is not a language name is dropped', () => {
    expect(ocrLanguages('es', 'deu, eng')).toEqual(['deu', 'eng']);
    expect(ocrLanguages('es', 'deu+ita')).toEqual(['deu', 'ita']);
    expect(ocrLanguages('es', '../../etc/passwd; rm')).toEqual(['spa', 'eng']);
  });
});

test('a page that holds a picture is drawn to an image', async () => {
  const pageRenderer = require('../services/documentProcessing/pageRenderer');
  const png = await pageRenderer.renderPage(scan, 1, 1);
  expect(png.subarray(0, 4)).toEqual(PNG_SIGNATURE);
  await expect(pageRenderer.renderPage(scan, 2, 1)).rejects.toThrow(/out of range/);
});

test('a scanned PDF has no text of its own, so its page is one to read with OCR', async () => {
  const knowledgeService = require('../services/knowledgeService');
  const { pageTexts, totalPages } = await knowledgeService.extractTextByPage(scan);
  expect(totalPages).toBe(1);
  expect(pageTexts[0].text).toBe('');
  expect(knowledgeService.pagesNeedingOcr(pageTexts)).toEqual([1]);
  // A page with text of its own is left alone, and a long scan stops at the limit
  expect(knowledgeService.pagesNeedingOcr([{ pageNumber: 1, text: 'x'.repeat(200) }])).toEqual([]);
  const many = Array.from({ length: 80 }, (_, i) => ({ pageNumber: i + 1, text: '' }));
  expect(knowledgeService.pagesNeedingOcr(many)).toHaveLength(50);
});

test("an uploaded scan is read in the plant's language and its text is kept", async () => {
  const knowledgeService = require('../services/knowledgeService');
  const AssetDocument = require('../models/AssetDocument');
  const KnowledgeChunk = require('../models/KnowledgeChunk');
  const { clearCache } = require('../services/plantSettingsService');

  const saved = await admin.put('/api/plant-settings/plant').send({ plantName: 'Planta de prueba', timezone: 'America/New_York', defaultLanguage: 'es' });
  expect(saved.status).toBe(200);
  clearCache();

  const reader = jest.spyOn(knowledgeService, 'extractTextWithOCR').mockResolvedValue(new Map([[1, SCAN_TEXT]]));
  const upload = await admin.post('/api/documents').attach('document', scan, 'manual-horno.pdf')
    .field('title', 'Manual del horno').field('category', 'manual');
  expect(upload.status).toBe(201);
  const id = upload.body.data._id;

  // Processing runs after the answer is sent
  let doc;
  for (let i = 0; i < 100; i += 1) {
    doc = await AssetDocument.findById(id).lean();
    if (['completed', 'failed'].includes(doc.processingStatus)) break;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  expect([doc.processingStatus, doc.processingError]).toEqual(['completed', undefined]);
  expect(reader).toHaveBeenCalledWith(expect.any(Buffer), [1], ['spa', 'eng']);
  expect(doc.processingMetrics.ocrPages).toBe(1);

  const chunks = await KnowledgeChunk.find({ document: id }).lean();
  expect(chunks.length).toBeGreaterThan(0);
  expect(chunks.map(c => c.text).join(' ')).toContain('Apague el quemador');
  expect(chunks[0].pageNumber).toBe(1);
});
