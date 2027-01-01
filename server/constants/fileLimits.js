/**
 * Centralized file size limits, counts, and image dimensions.
 */

module.exports = {
  // ── Size limits (bytes) ──
  MAX_IMAGE_SIZE: 5 * 1024 * 1024,          // 5 MB — single image upload
  MAX_ATTACHMENT_SIZE: 10 * 1024 * 1024,     // 10 MB — issue attachments
  MAX_DOCUMENT_SIZE: 20 * 1024 * 1024,       // 20 MB — PDF/document uploads
  MAX_TOTAL_UPLOAD_SIZE: 20 * 1024 * 1024,   // 20 MB — total multi-file upload
  EXPRESS_BODY_LIMIT: '50mb',                // Express JSON/urlencoded body limit

  // ── Compression targets ──
  IMAGE_TARGET_SIZE: 4 * 1024 * 1024,        // 4 MB — target after compression
  IMAGE_MAX_FINAL_SIZE: 5 * 1024 * 1024,     // 5 MB — absolute max after compression

  // ── Count limits ──
  MAX_FILES_PER_UPLOAD: 5,
  MAX_PM_FILES_PER_TASK: 3,
  MAX_PM_TOTAL_FILES: 20,

  // ── Image dimensions ──
  IMAGE_MAX_WIDTH: 1920,
  IMAGE_MAX_HEIGHT: 1080,
  IMAGE_CROP_MODE: 'limit',

  // ── Compression quality presets ──
  IMAGE_QUALITY_HIGH: 0.8,
  IMAGE_QUALITY_MEDIUM: 0.6,
  IMAGE_QUALITY_LOW: 0.4,
  IMAGE_QUALITY_MINIMUM: 0.3,

  // ── Compression level configs (progressive) ──
  COMPRESSION_LEVELS: [
    { quality: 0.8, maxWidth: 1920, maxHeight: 1080 },
    { quality: 0.6, maxWidth: 1920, maxHeight: 1080 },
    { quality: 0.4, maxWidth: 1600, maxHeight: 900 },
    { quality: 0.3, maxWidth: 1280, maxHeight: 720 },
  ],

  // ── Allowed MIME types ──
  ALLOWED_IMAGE_MIMES: ['image/jpeg', 'image/png', 'image/gif', 'image/webp'],
  ALLOWED_DOCUMENT_MIMES: ['application/pdf', 'text/plain', 'text/markdown'],
  ALLOWED_PM_MIMES: ['image/jpeg', 'image/png', 'image/gif', 'application/pdf'],
};
