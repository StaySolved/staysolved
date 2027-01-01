// utils/fileUtils.js
// Upload validation, multer configurations and file metadata. Where files are stored
// (Cloudinary, or the server's disk without it) is decided in fileStorage.js.

const path = require('path');
const { createStorage, deleteStoredFile } = require('./fileStorage');
const { APIError } = require('./APIError');
const { logger } = require('./errorHandler');
const {
  MAX_IMAGE_SIZE,
  MAX_DOCUMENT_SIZE,
  MAX_FILES_PER_UPLOAD,
  IMAGE_MAX_WIDTH,
  IMAGE_MAX_HEIGHT,
  IMAGE_CROP_MODE,
  ALLOWED_IMAGE_MIMES,
  ALLOWED_DOCUMENT_MIMES
} = require('../constants/fileLimits');

// Derive lookup sets from centralized MIME arrays
const ALLOWED_IMAGE_TYPES = Object.fromEntries(
  ALLOWED_IMAGE_MIMES.map(mime => {
    const ext = mime.split('/')[1];
    const extensions = ext === 'jpeg' ? ['.jpg', '.jpeg'] : [`.${ext}`];
    return [mime, extensions];
  })
);

const ALLOWED_DOCUMENT_TYPES = Object.fromEntries(
  ALLOWED_DOCUMENT_MIMES.map(mime => {
    const ext = mime.split('/')[1];
    const extensions = ext === 'plain' ? ['.txt'] : ext === 'markdown' ? ['.md'] : [`.${ext}`];
    return [mime, extensions];
  })
);

// Re-export as MAX_FILE_SIZE for backward compatibility
const MAX_FILE_SIZE = MAX_IMAGE_SIZE;

// Image transformation settings (derived from centralized constants)
const IMAGE_TRANSFORMATIONS = [
  { width: IMAGE_MAX_WIDTH, height: IMAGE_MAX_HEIGHT, crop: IMAGE_CROP_MODE }
];

// ADDED: Cloudinary folder constants for consistency
const CLOUDINARY_FOLDERS = {
  SAFETY_INCIDENTS: 'staysolved-safety-incidents',
  LINE_ISSUES: 'staysolved-issues',
  PM_AREAS: 'staysolved-pm',
  ASSET_DOCUMENTS: 'staysolved-asset-documents'
};

/**
 * Validates an uploaded image file
 * @param {Object} file - The uploaded file object from Multer
 * @returns {Boolean} - Returns true if valid
 * @throws {APIError} - Throws an error if validation fails
 */
const validateImageFile = (file) => {
  // Check if file exists
  if (!file) {
    throw APIError.validation('Image file is required');
  }

  // Check file size
  if (file.size > MAX_FILE_SIZE) {
    throw APIError.validation(`File size exceeds limit (max: ${MAX_FILE_SIZE / (1024 * 1024)}MB)`);
  }

  // Check file type based on mime type
  if (!Object.keys(ALLOWED_IMAGE_TYPES).includes(file.mimetype)) {
    throw APIError.validation('Invalid file type. Only JPG, PNG, GIF, and WebP images are allowed');
  }

  // Additional file integrity check (check file extension matches mime type)
  const fileExt = path.extname(file.originalname).toLowerCase();
  const validExtensions = ALLOWED_IMAGE_TYPES[file.mimetype];
  
  if (!validExtensions.includes(fileExt)) {
    throw APIError.validation('File extension does not match the file content');
  }

  return true;
};

/**
 * Generic file validator — used by both image and document validators.
 * @param {Object} file - The uploaded file object from Multer
 * @param {Object} allowedTypes - Map of MIME type → [extensions]
 * @param {Number} maxSize - Max file size in bytes
 * @param {String} label - Human label for error messages (e.g. 'Image', 'Document')
 * @returns {Boolean}
 * @throws {APIError}
 */
const validateFile = (file, allowedTypes, maxSize, label = 'File') => {
  if (!file) {
    throw APIError.validation(`${label} file is required`);
  }
  if (file.size > maxSize) {
    throw APIError.validation(`File size exceeds limit (max: ${maxSize / (1024 * 1024)}MB)`);
  }
  if (!Object.keys(allowedTypes).includes(file.mimetype)) {
    const allowed = Object.values(allowedTypes).flat().join(', ');
    throw APIError.validation(`Invalid file type. Allowed: ${allowed}`);
  }
  const fileExt = path.extname(file.originalname).toLowerCase();
  const validExtensions = allowedTypes[file.mimetype];
  if (!validExtensions.includes(fileExt)) {
    throw APIError.validation('File extension does not match the file content');
  }
  return true;
};

/**
 * Validates a document file (PDF, TXT, MD)
 */
const validateDocumentFile = (file) => {
  return validateFile(file, ALLOWED_DOCUMENT_TYPES, MAX_DOCUMENT_SIZE, 'Document');
};

/**
 * ADDED: Validates a safety incident photo with specific requirements
 * @param {Object} file - The uploaded file object from Multer
 * @returns {Boolean} - Returns true if valid
 * @throws {APIError} - Throws an error if validation fails
 */
const validateSafetyIncidentPhoto = (file) => {
  // First run base validation
  validateImageFile(file);
  
  // Add any safety-specific validations here in the future
  // For example:
  // - Minimum resolution for evidence photos
  // - Specific aspect ratios
  // - File naming conventions
  
  return true;
};

/**
 * Validates multiple files for batch upload
 * @param {Array} files - Array of uploaded file objects
 * @param {Boolean} isSafetyIncident - Whether this is for safety incidents
 * @returns {Boolean} - Returns true if all files are valid
 * @throws {APIError} - Throws an error if validation fails
 */
const validateImageFiles = (files, isSafetyIncident = false) => {
  if (!files || !Array.isArray(files)) {
    return true; // No files is valid (optional upload)
  }

  if (files.length > MAX_FILES_PER_UPLOAD) {
    throw APIError.validation(`Too many files. Maximum ${MAX_FILES_PER_UPLOAD} files allowed`);
  }

  // Validate each file
  files.forEach((file, index) => {
    try {
      if (isSafetyIncident) {
        validateSafetyIncidentPhoto(file);
      } else {
        validateImageFile(file);
      }
    } catch (error) {
      throw APIError.validation(`File ${index + 1}: ${error.message}`);
    }
  });

  return true;
};

/**
 * Generates a secure filename for an uploaded file
 * @param {String} originalName - Original filename
 * @param {String} prefix - Optional prefix for the filename
 * @returns {String} - Secure filename
 */
const generateSecureFilename = (originalName, prefix = '') => {
  const fileExt = path.extname(originalName).toLowerCase();
  const timestamp = Date.now();
  const random = Math.round(Math.random() * 1E9);
  const prefixPart = prefix ? `${prefix}-` : '';
  return `${prefixPart}${timestamp}-${random}${fileExt}`;
};

/**
 * Creates a standard multer configuration for photos (Cloudinary, or local disk without it)
 * @param {String} folder - Cloudinary folder, or the folder under uploads/
 * @param {String} publicIdPrefix - Prefix for public_id generation
 * @param {Object} options - Additional options
 * @param {Number} options.fileSize - Maximum file size (default: 5MB)
 * @param {Number} options.files - Maximum number of files (default: 5)
 * @param {Boolean} options.isSafetyIncident - Whether this is for safety incidents
 * @returns {Object} - Multer configuration object
 */
const createMulterConfig = (folder, publicIdPrefix = 'file', options = {}) => {
  const {
    fileSize = MAX_FILE_SIZE,
    files = MAX_FILES_PER_UPLOAD,
    isSafetyIncident = false
  } = options;

  return {
    storage: createStorage({ folder, prefix: publicIdPrefix, kind: 'image' }),
    limits: {
      fileSize: fileSize,
      files: files
    },
    fileFilter: (req, file, cb) => {
      try {
        if (isSafetyIncident) {
          validateSafetyIncidentPhoto(file);
        } else {
          validateImageFile(file);
        }
        cb(null, true);
      } catch (error) {
        cb(error);
      }
    }
  };
};

/**
 * Deletes a stored file (Cloudinary, or local disk)
 * @param {String} publicId - Cloudinary public_id, or local/<folder>/<name>
 * @param {String} context - Context for logging (e.g., 'safety-incident')
 * @returns {Promise<Boolean>} - Returns true if successful
 */
const deleteCloudinaryFile = (publicId, context = 'file') => deleteStoredFile(publicId, context);

/**
 * Whether a stored file's id is one this upload made: in its folder, named with its prefix
 * (`uploads/<folder>/<prefix>-...` on the server's disk or in S3, `<folder>/<prefix>-...` on
 * Cloudinary). A route that deletes by id checks this first, so it deletes only its own
 * kind of file and never, say, an issue's photo.
 */
const isOwnUpload = (id, folder, prefix) => typeof id === 'string' && !id.includes('..')
  && new RegExp(`^(uploads/)?${folder}/${prefix}-[^/]+$`).test(id);

/**
 * Deletes multiple stored files
 * @param {Array} publicIds - Array of file ids
 * @param {String} context - Context for logging
 * @returns {Promise<Object>} - Returns deletion results
 */
const deleteCloudinaryFiles = async (publicIds, context = 'files') => {
  if (!publicIds || !Array.isArray(publicIds) || publicIds.length === 0) {
    return { successful: [], failed: [] };
  }

  const results = {
    successful: [],
    failed: []
  };

  for (const publicId of publicIds) {
    const success = await deleteCloudinaryFile(publicId, context);
    if (success) {
      results.successful.push(publicId);
    } else {
      results.failed.push(publicId);
    }
  }

  logger.info('Bulk file deletion completed', {
    context,
    totalFiles: publicIds.length,
    successful: results.successful.length,
    failed: results.failed.length
  });

  return results;
};

/**
 * Cleans up uploaded files on error (for use in error handlers)
 * @param {Array} files - Array of uploaded file objects from multer
 * @param {String} context - Context for logging
 * @returns {Promise<void>}
 */
const cleanupUploadedFiles = async (files, context = 'upload-error') => {
  if (!files || !Array.isArray(files) || files.length === 0) {
    return;
  }

  const publicIds = files
    .map(file => file.public_id)
    .filter(id => id); // Filter out undefined/null values

  if (publicIds.length > 0) {
    await deleteCloudinaryFiles(publicIds, context);
  }
};

/**
 * UPDATED: Processes file metadata for database storage
 * @param {Object} file - Uploaded file object from multer with Cloudinary data
 * @param {String} description - Optional description for the file
 * @returns {Object} - Processed file metadata
 */
const processFileMetadata = (file, description = null) => {
  return {
    filename: file.filename,
    originalName: file.originalname,
    url: file.secure_url || file.path,
    mimeType: file.mimetype,
    size: file.size,
    cloudinaryId: file.public_id,
    cloudinaryUrl: file.secure_url,
    uploadedAt: new Date(),
    // ADDED: Include description field to align with SafetyIncident photo schema
    ...(description && { description })
  };
};

/**
 * UPDATED: Processes multiple files metadata for database storage
 * @param {Array} files - Array of uploaded file objects
 * @param {Array|String} descriptions - Optional descriptions for files (can be array or single description for all)
 * @returns {Array} - Array of processed file metadata
 */
const processFilesMetadata = (files, descriptions = null) => {
  if (!files || !Array.isArray(files)) {
    return [];
  }

  return files.map((file, index) => {
    let description = null;
    
    if (descriptions) {
      if (Array.isArray(descriptions)) {
        description = descriptions[index] || null;
      } else if (typeof descriptions === 'string') {
        description = descriptions;
      }
    }
    
    return processFileMetadata(file, description);
  });
};

/**
 * ADDED: Processes safety incident photos with optional descriptions
 * @param {Array} files - Array of uploaded file objects
 * @param {Object} photoDescriptions - Object mapping filenames to descriptions
 * @returns {Array} - Array of processed photo metadata
 */
const processSafetyIncidentPhotos = (files, photoDescriptions = {}) => {
  if (!files || !Array.isArray(files)) {
    return [];
  }

  return files.map(file => {
    const description = photoDescriptions[file.originalname] || null;
    return processFileMetadata(file, description);
  });
};

/**
 * Creates a multer configuration for document uploads (PDFs, text files).
 */
const createDocumentMulterConfig = (options = {}) => {
  const { fileSize = MAX_DOCUMENT_SIZE, files = 1 } = options;
  return {
    storage: createStorage({ folder: CLOUDINARY_FOLDERS.ASSET_DOCUMENTS, prefix: 'asset-doc', kind: 'raw' }),
    limits: { fileSize, files },
    fileFilter: (req, file, cb) => {
      try {
        validateDocumentFile(file);
        cb(null, true);
      } catch (error) {
        cb(error);
      }
    }
  };
};

/**
 * ADDED: Creates multer configuration specifically for safety incidents
 * @param {Object} options - Additional options
 * @returns {Object} - Multer configuration object
 */
const createSafetyIncidentMulterConfig = (options = {}) => {
  return createMulterConfig(
    CLOUDINARY_FOLDERS.SAFETY_INCIDENTS,
    'safety-incident',
    {
      ...options,
      isSafetyIncident: true
    }
  );
};

module.exports = {
  // File validation
  validateFile,
  validateImageFile,
  validateImageFiles,
  validateDocumentFile,
  validateSafetyIncidentPhoto,

  // Filename generation
  generateSecureFilename,

  // Multer configurations
  createMulterConfig,
  createDocumentMulterConfig,
  createSafetyIncidentMulterConfig,

  // File management
  deleteCloudinaryFile,
  isOwnUpload,
  deleteCloudinaryFiles,
  cleanupUploadedFiles,

  // Metadata processing
  processFileMetadata,
  processFilesMetadata,
  processSafetyIncidentPhotos,

  // Constants
  ALLOWED_IMAGE_TYPES,
  ALLOWED_DOCUMENT_TYPES,
  MAX_FILE_SIZE,
  MAX_DOCUMENT_SIZE,
  MAX_FILES_PER_UPLOAD,
  IMAGE_TRANSFORMATIONS,
  CLOUDINARY_FOLDERS
};