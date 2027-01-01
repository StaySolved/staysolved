// server/utils/ocrLanguages.js
// Which languages a scanned document is read in. Scanned pages were
// read as English only, so a Spanish manual came out as English-looking nonsense. The
// plant's default language is read first, then English, because line manuals are often
// in English whatever the plant speaks. OCR_LANGUAGES in server/.env overrides both, for a
// plant whose manuals are in another language (a German press, an Italian oven).

// The app's language codes (as in client/src/locales) to the names of Tesseract's data files
const TESSERACT_CODES = {
  en: 'eng', es: 'spa', pt: 'por', fr: 'fra', de: 'deu', it: 'ita', nl: 'nld', pl: 'pol',
  cs: 'ces', sk: 'slk', hu: 'hun', ro: 'ron', tr: 'tur', el: 'ell', ru: 'rus', uk: 'ukr',
  sv: 'swe', da: 'dan', fi: 'fin', nb: 'nor', no: 'nor', vi: 'vie', id: 'ind', ms: 'msa',
  th: 'tha', hi: 'hin', bn: 'ben', ta: 'tam', ar: 'ara', he: 'heb', ja: 'jpn', ko: 'kor',
  zh: 'chi_sim', 'zh-tw': 'chi_tra', 'zh-hk': 'chi_tra', 'zh-hant': 'chi_tra'
};

const ENGLISH = 'eng';
// A Tesseract data file name: eng, chi_sim, deu_latf
const DATA_NAME = /^[a-z]{3,4}(_[a-z]{3,5})?$/;

/**
 * @param {string} [plantLanguage] - the plant's default language (PlantSettings.defaultLanguage)
 * @param {string} [override] - OCR_LANGUAGES: Tesseract names, separated by commas, spaces or +
 * @returns {string[]} Tesseract language names, the most likely first; never empty
 */
function ocrLanguages(plantLanguage, override = process.env.OCR_LANGUAGES) {
  const asked = String(override || '').toLowerCase().split(/[\s,+]+/).filter(name => DATA_NAME.test(name));
  if (asked.length) return [...new Set(asked)];

  const code = String(plantLanguage || '').toLowerCase();
  const own = TESSERACT_CODES[code] || TESSERACT_CODES[code.split('-')[0]];
  return own && own !== ENGLISH ? [own, ENGLISH] : [ENGLISH];
}

module.exports = { ocrLanguages, TESSERACT_CODES };
