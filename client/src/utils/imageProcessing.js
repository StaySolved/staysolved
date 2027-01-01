// client/src/utils/imageProcessing.js

/**
 * Shared image processing utilities for file uploads
 * Used by LineDetailsModal, ResolutionModal, Safety, PM, Help, and other components
 *
 * COMPRESSION STRATEGY:
 * - ALL images are compressed regardless of initial size
 * - Progressive compression: if first attempt too large, retry with lower quality
 * - Target size: 4MB (leaves buffer for form data overhead)
 * - Max dimensions: 1920x1080
 */

import {
  IMAGE_TARGET_SIZE,
  IMAGE_MAX_FINAL_SIZE,
  IMAGE_MAX_WIDTH,
  IMAGE_MAX_HEIGHT,
  IMAGE_QUALITY_HIGH,
  MAX_FILES_PER_UPLOAD,
  COMPRESSION_LEVELS
} from '../constants/fileLimits';
import i18n from '../i18n';
import { errorMessage } from '../i18n/errors';

// Messages people see, in their language (common.json, images)
const tr = (key, values) => i18n.t(`common:images.${key}`, values);

/**
 * Format file size in human-readable format
 * @param {number} bytes - File size in bytes
 * @returns {string} Formatted size string
 */
export const formatFileSize = (bytes) => {
  if (bytes === 0) return '0 Bytes';
  const k = 1024;
  const sizes = ['Bytes', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
};

/**
 * Calculate resized dimensions while maintaining aspect ratio
 * @param {number} originalWidth 
 * @param {number} originalHeight 
 * @param {number} maxWidth 
 * @param {number} maxHeight 
 * @returns {{ width: number, height: number }}
 */
const calculateDimensions = (originalWidth, originalHeight, maxWidth, maxHeight) => {
  let width = originalWidth;
  let height = originalHeight;
  
  // Always resize if exceeds max dimensions
  if (width > maxWidth || height > maxHeight) {
    const ratio = Math.min(maxWidth / width, maxHeight / height);
    width = Math.round(width * ratio);
    height = Math.round(height * ratio);
  }
  
  return { width, height };
};

/**
 * Compress an image to a target size using canvas
 * @param {HTMLImageElement} img - Loaded image element
 * @param {string} fileName - Original file name
 * @param {string} mimeType - Original MIME type
 * @param {number} maxWidth - Maximum width
 * @param {number} maxHeight - Maximum height
 * @param {number} quality - JPEG quality 0-1
 * @returns {Promise<File>} Compressed file
 */
const compressWithCanvas = (img, fileName, mimeType, maxWidth, maxHeight, quality) => {
  return new Promise((resolve, reject) => {
    try {
      const canvas = document.createElement('canvas');
      const dimensions = calculateDimensions(img.width, img.height, maxWidth, maxHeight);
      
      canvas.width = dimensions.width;
      canvas.height = dimensions.height;
      
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error(tr('noCanvas')));
        return;
      }
      
      // Use better image smoothing for quality
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      
      ctx.drawImage(img, 0, 0, dimensions.width, dimensions.height);
      
      // Always output as JPEG for better compression (except for PNGs with transparency)
      // Note: Canvas doesn't preserve PNG transparency well when converting to JPEG
      const outputType = mimeType === 'image/png' ? 'image/png' : 'image/jpeg';
      const outputQuality = outputType === 'image/png' ? undefined : quality;
      
      canvas.toBlob((blob) => {
        if (!blob) {
          reject(new Error(tr('compressFailed')));
          return;
        }
        
        // Update extension if we converted to JPEG
        let outputName = fileName;
        if (outputType === 'image/jpeg' && !fileName.toLowerCase().match(/\.jpe?g$/)) {
          outputName = fileName.replace(/\.[^.]+$/, '.jpg');
        }
        
        const compressedFile = new File([blob], outputName, {
          type: outputType,
          lastModified: Date.now()
        });
        
        resolve(compressedFile);
      }, outputType, outputQuality);
      
    } catch (error) {
      reject(new Error(tr('compressError', { message: error.message })));
    }
  });
};

/**
 * Load an image file into an HTMLImageElement
 * @param {File} file - The image file to load
 * @returns {Promise<{ img: HTMLImageElement, objectUrl: string }>}
 */
const loadImage = (file) => {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);
    
    img.onload = () => {
      resolve({ img, objectUrl });
    };
    
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      // This often happens with HEIC images from iPhones
      reject(new Error(tr('loadFailed')));
    };
    
    img.src = objectUrl;
  });
};

/**
 * Resize an image file to specified dimensions
 * @param {File} file - The image file to resize
 * @param {number} maxWidth - Maximum width (default: 1920)
 * @param {number} maxHeight - Maximum height (default: 1080)
 * @param {number} quality - JPEG quality 0-1 (default: 0.8)
 * @returns {Promise<File>} Resized file
 * @throws {Error} If image cannot be loaded or processed
 */
export const resizeImage = async (file, maxWidth = IMAGE_MAX_WIDTH, maxHeight = IMAGE_MAX_HEIGHT, quality = IMAGE_QUALITY_HIGH) => {
  // Validate input
  if (!file || !file.type.startsWith('image/')) {
    throw new Error(tr('invalidFile'));
  }

  const { img, objectUrl } = await loadImage(file);
  
  try {
    const result = await compressWithCanvas(img, file.name, file.type, maxWidth, maxHeight, quality);
    return result;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
};

/**
 * Configuration for compression levels
 * Progressive compression tries each level until target size is achieved
 * Labels added at runtime for logging; base values from constants/fileLimits.
 */
const COMPRESSION_LEVEL_LABELS = ['high', 'medium', 'low', 'minimum'];
const LABELED_COMPRESSION_LEVELS = COMPRESSION_LEVELS.map((level, i) => ({
  ...level,
  label: COMPRESSION_LEVEL_LABELS[i] || `level-${i}`
}));

/**
 * Process a single file with progressive compression
 * Always compresses images to ensure consistent upload sizes
 * 
 * @param {File} file - The file to process
 * @param {Object} options - Processing options
 * @param {number} options.targetSize - Target file size in bytes (default: 4MB)
 * @param {number} options.maxFinalSize - Maximum allowed final size (default: 5MB)
 * @param {Function} options.onProgress - Progress callback (level, totalLevels)
 * @returns {Promise<File>} Processed file
 * @throws {Error} If file cannot be processed
 */
export const processSingleFile = async (file, options = {}) => {
  const {
    targetSize = IMAGE_TARGET_SIZE, // 4MB target (leaves buffer for form overhead)
    maxFinalSize = IMAGE_MAX_FINAL_SIZE, // 5MB absolute max
    onProgress = null
  } = options;

  // Validate file type
  if (!file.type.startsWith('image/')) {
    throw new Error(tr('imagesOnly'));
  }
  
  // Load image once for all compression attempts
  const { img, objectUrl } = await loadImage(file);
  
  try {
    let processedFile = null;
    
    // Try each compression level until we hit target size
    for (let i = 0; i < LABELED_COMPRESSION_LEVELS.length; i++) {
      const level = LABELED_COMPRESSION_LEVELS[i];

      if (onProgress) {
        onProgress(i + 1, LABELED_COMPRESSION_LEVELS.length);
      }
      
      // Skip compression if original is already small enough and it's the first level
      // But still compress to ensure consistent quality and strip metadata
      processedFile = await compressWithCanvas(
        img, 
        file.name, 
        file.type, 
        level.maxWidth, 
        level.maxHeight, 
        level.quality
      );
      
      // If we've achieved target size, we're done
      if (processedFile.size <= targetSize) {
        console.log(`Image compressed successfully at ${level.label} quality: ${formatFileSize(file.size)} → ${formatFileSize(processedFile.size)}`);
        break;
      }
      
      // Log progress for debugging
      console.log(`Compression level ${level.label}: ${formatFileSize(processedFile.size)} (target: ${formatFileSize(targetSize)})`);
    }
    
    // Final size check - even after all compression attempts
    if (processedFile.size > maxFinalSize) {
      throw new Error(tr('stillTooLarge', { size: formatFileSize(processedFile.size) }));
    }
    
    // Warn if we're close to the limit but still acceptable
    if (processedFile.size > targetSize) {
      console.warn(
        `Image compressed to ${formatFileSize(processedFile.size)}, which is above target ` +
        `(${formatFileSize(targetSize)}) but within max limit (${formatFileSize(maxFinalSize)})`
      );
    }
    
    return processedFile;
    
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
};

/**
 * Process multiple files for upload
 * @param {FileList|File[]} files - Files to process
 * @param {Object} options - Processing options
 * @param {number} options.maxFiles - Maximum number of files (default: 5)
 * @param {number} options.currentFileCount - Current number of already selected files (default: 0)
 * @param {Function} options.onProgress - Progress callback (fileIndex, totalFiles, file, compressionLevel)
 * @returns {Promise<{ processed: File[], errors: string[] }>}
 */
export const processMultipleFiles = async (files, options = {}) => {
  const {
    maxFiles = MAX_FILES_PER_UPLOAD,
    currentFileCount = 0,
    onProgress = null
  } = options;

  const fileArray = Array.from(files);
  const processed = [];
  const errors = [];
  
  // Check total file count
  const totalFiles = currentFileCount + fileArray.length;
  if (totalFiles > maxFiles) {
    errors.push(tr('maxFiles', { max: maxFiles, left: maxFiles - currentFileCount }));
    return { processed, errors };
  }
  
  for (let i = 0; i < fileArray.length; i++) {
    const file = fileArray[i];
    
    try {
      const processedFile = await processSingleFile(file, {
        onProgress: onProgress ? (level, total) => {
          onProgress(i, fileArray.length, file, level, total);
        } : null
      });
      processed.push(processedFile);
    } catch (error) {
      console.error(`Failed to process ${file.name}:`, error);
      errors.push(`${file.name}: ${error.message}`);
    }
  }
  
  return { processed, errors };
};

/**
 * Get user-friendly error message for upload failures
 * @param {Error|Response} error - The error object or response
 * @returns {string} User-friendly error message
 */
export const getUploadErrorMessage = (error) => {
  // Handle HTTP response status codes
  if (error?.status === 413 || error?.response?.status === 413) {
    return tr('tooLarge');
  }
  
  if (error?.status === 415 || error?.response?.status === 415) {
    return tr('unsupported');
  }
  
  if (error?.status === 400 || error?.response?.status === 400) {
    return error?.message ? errorMessage(error) : tr('invalidRequest');
  }
  
  // Handle network errors
  if (error?.message?.includes('network') || error?.message?.includes('Network')) {
    return tr('network');
  }
  
  // Handle timeout errors
  if (error?.message?.includes('timeout') || error?.code === 'ECONNABORTED') {
    return tr('timeout');
  }
  
  // Handle specific error messages
  if (error?.message) {
    return errorMessage(error);
  }
  
  return tr('uploadFailed');
};

/**
 * Check if a file needs compression based on size and dimensions
 * Utility function for components that want to show compression indicator
 * @param {File} file - The file to check
 * @returns {Promise<{ needsCompression: boolean, reason: string }>}
 */
export const checkCompressionNeeded = async (file) => {
  if (!file.type.startsWith('image/')) {
    return { needsCompression: false, reason: 'Not an image file' };
  }
  
  // All images will be compressed to ensure consistency
  // But we can indicate why
  const targetSize = IMAGE_TARGET_SIZE;
  
  if (file.size > targetSize) {
    return { 
      needsCompression: true, 
      reason: `File size (${formatFileSize(file.size)}) exceeds target` 
    };
  }
  
  // Check dimensions
  try {
    const { img, objectUrl } = await loadImage(file);
    URL.revokeObjectURL(objectUrl);
    
    if (img.width > IMAGE_MAX_WIDTH || img.height > IMAGE_MAX_HEIGHT) {
      return { 
        needsCompression: true, 
        reason: `Dimensions (${img.width}x${img.height}) exceed maximum` 
      };
    }
  } catch {
    return { needsCompression: true, reason: 'Will be processed for upload' };
  }
  
  // Even small images are compressed to strip metadata and ensure consistency
  return { needsCompression: true, reason: 'Will be optimized for upload' };
};
