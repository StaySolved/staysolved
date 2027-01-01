/** Source of truth: server/constants/fileLimits.js */

// ── Size limits (bytes) ──
export const MAX_IMAGE_SIZE = 5 * 1024 * 1024;
export const MAX_DOCUMENT_SIZE = 20 * 1024 * 1024;
export const MAX_TOTAL_UPLOAD_SIZE = 20 * 1024 * 1024;

// ── Compression targets ──
export const IMAGE_TARGET_SIZE = 4 * 1024 * 1024;
export const IMAGE_MAX_FINAL_SIZE = 5 * 1024 * 1024;

// ── Count limits ──
export const MAX_FILES_PER_UPLOAD = 5;

// ── Image dimensions ──
export const IMAGE_MAX_WIDTH = 1920;
export const IMAGE_MAX_HEIGHT = 1080;

// ── Compression quality presets ──
export const IMAGE_QUALITY_HIGH = 0.8;
export const IMAGE_QUALITY_MEDIUM = 0.6;
export const IMAGE_QUALITY_LOW = 0.4;
export const IMAGE_QUALITY_MINIMUM = 0.3;

// ── Compression level configs (progressive) ──
export const COMPRESSION_LEVELS = [
  { quality: 0.8, maxWidth: 1920, maxHeight: 1080 },
  { quality: 0.6, maxWidth: 1920, maxHeight: 1080 },
  { quality: 0.4, maxWidth: 1600, maxHeight: 900 },
  { quality: 0.3, maxWidth: 1280, maxHeight: 720 },
];

// ── Allowed MIME types ──
export const ALLOWED_IMAGE_MIMES = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];
