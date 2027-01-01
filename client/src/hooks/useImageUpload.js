// client/src/hooks/useImageUpload.js

/**
 * Shared hook for image upload functionality
 * Provides consistent image handling across all components:
 * - LineDetailsModal (issue reporting)
 * - ResolutionModal (issue resolution)
 * - Safety PhotoSection (incident reporting)
 * - PMTaskExecution (PM task completion)
 * - HelpArticleForm (help article screenshots)
 */

import { useState, useCallback, useEffect, useRef, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import {
  processSingleFile,
  processMultipleFiles,
  formatFileSize,
  getUploadErrorMessage
} from '../utils/imageProcessing';
import { MAX_IMAGE_SIZE, MAX_FILES_PER_UPLOAD, ALLOWED_IMAGE_MIMES } from '../constants/fileLimits';

// Default configuration - same limits across all components
const DEFAULT_CONFIG = {
  maxFiles: MAX_FILES_PER_UPLOAD,
  maxFileSize: MAX_IMAGE_SIZE,
  acceptedTypes: ALLOWED_IMAGE_MIMES,
  enableCompression: true
};

/**
 * Custom hook for managing image uploads
 * @param {Object} options - Configuration options
 * @param {number} options.maxFiles - Maximum number of files allowed (default: 5)
 * @param {number} options.maxFileSize - Maximum file size in bytes (default: 5MB)
 * @param {string[]} options.acceptedTypes - Accepted MIME types
 * @param {boolean} options.enableCompression - Whether to compress images (default: true)
 * @param {Function} options.onError - Callback when an error occurs
 * @param {Function} options.onChange - Callback when files change
 * @returns {Object} Hook state and methods
 */
export function useImageUpload(options = {}) {
  const { t } = useTranslation('common');
  // Destructure options to get stable references for dependencies
  const {
    maxFiles = DEFAULT_CONFIG.maxFiles,
    maxFileSize = DEFAULT_CONFIG.maxFileSize,
    acceptedTypes = DEFAULT_CONFIG.acceptedTypes,
    enableCompression = DEFAULT_CONFIG.enableCompression,
    onError,
    onChange
  } = options;

  // Memoize config to prevent dependency changes on every render
  const config = useMemo(() => ({
    maxFiles,
    maxFileSize,
    acceptedTypes,
    enableCompression,
    onError,
    onChange
  }), [maxFiles, maxFileSize, acceptedTypes, enableCompression, onError, onChange]);
  
  // State
  const [files, setFiles] = useState([]);
  const [previewUrls, setPreviewUrls] = useState([]);
  const [isProcessing, setIsProcessing] = useState(false);
  const [error, setError] = useState(null);
  
  // Refs for file inputs
  const fileInputRef = useRef(null);
  const cameraInputRef = useRef(null);
  
  // Track if component is mounted to prevent state updates after unmount
  const isMountedRef = useRef(true);
  
  // Cleanup preview URLs on unmount
  useEffect(() => {
    isMountedRef.current = true;
    
    return () => {
      isMountedRef.current = false;
      // Revoke all preview URLs to prevent memory leaks
      previewUrls.forEach(url => {
        if (url) URL.revokeObjectURL(url);
      });
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  
  // Update preview URLs when files change
  useEffect(() => {
    // Revoke old URLs
    previewUrls.forEach(url => {
      if (url) URL.revokeObjectURL(url);
    });
    
    // Create new URLs
    const newUrls = files.map(file => URL.createObjectURL(file));
    setPreviewUrls(newUrls);
    
    // Notify parent of changes
    if (config.onChange) {
      config.onChange(files);
    }
    
    // Cleanup function for this effect
    return () => {
      newUrls.forEach(url => URL.revokeObjectURL(url));
    };
  }, [files]); // eslint-disable-line react-hooks/exhaustive-deps
  
  /**
   * Clear any existing error
   */
  const clearError = useCallback(() => {
    setError(null);
  }, []);
  
  /**
   * Validate file type
   */
  const isValidFileType = useCallback((file) => {
    return file.type.startsWith('image/');
  }, []);
  
  /**
   * Add files to the upload queue
   * @param {FileList|File[]} newFiles - Files to add
   * @returns {Promise<boolean>} Success status
   */
  const addFiles = useCallback(async (newFiles) => {
    if (!newFiles || newFiles.length === 0) return false;
    
    const fileArray = Array.from(newFiles);
    
    // Clear previous error
    setError(null);
    
    // Check if adding would exceed max files
    const totalFiles = files.length + fileArray.length;
    if (totalFiles > config.maxFiles) {
      const errorMsg = t('imageUpload.maximumFilesAllowedYouCan', { maxFiles: config.maxFiles, value: config.maxFiles - files.length });
      setError(errorMsg);
      if (config.onError) config.onError(errorMsg);
      return false;
    }
    
    // Validate file types
    const invalidFiles = fileArray.filter(file => !isValidFileType(file));
    if (invalidFiles.length > 0) {
      const errorMsg = t('imageUpload.onlyImageFilesAreAllowed');
      setError(errorMsg);
      if (config.onError) config.onError(errorMsg);
      return false;
    }
    
    setIsProcessing(true);
    
    try {
      let processedFiles;
      
      if (config.enableCompression) {
        // Process files with compression
        const result = await processMultipleFiles(fileArray, {
          maxFiles: config.maxFiles,
          currentFileCount: files.length
        });
        
        if (result.errors.length > 0) {
          setError(result.errors.join('. '));
          if (config.onError) config.onError(result.errors.join('. '));
        }
        
        processedFiles = result.processed;
      } else {
        // No compression - just validate size
        processedFiles = [];
        for (const file of fileArray) {
          if (file.size > config.maxFileSize) {
            const errorMsg = t('imageUpload.isTooLargeMaximumSize', { name: file.name, fileSize: formatFileSize(file.size), fileSize2: formatFileSize(config.maxFileSize) });
            setError(errorMsg);
            if (config.onError) config.onError(errorMsg);
          } else {
            processedFiles.push(file);
          }
        }
      }
      
      if (!isMountedRef.current) return false;
      
      if (processedFiles.length > 0) {
        setFiles(prev => [...prev, ...processedFiles]);
        return true;
      }
      
      return false;
    } catch (err) {
      if (!isMountedRef.current) return false;
      
      const errorMsg = getUploadErrorMessage(err);
      setError(errorMsg);
      if (config.onError) config.onError(errorMsg);
      return false;
    } finally {
      if (isMountedRef.current) {
        setIsProcessing(false);
      }
    }
  }, [files, config, isValidFileType, t]);
  
  /**
   * Remove a file by index
   * @param {number} index - Index of file to remove
   */
  const removeFile = useCallback((index) => {
    setFiles(prev => prev.filter((_, i) => i !== index));
    setError(null);
  }, []);
  
  /**
   * Clear all files
   */
  const clearFiles = useCallback(() => {
    setFiles([]);
    setError(null);
  }, []);
  
  /**
   * Replace a file at a specific index
   * @param {number} index - Index of file to replace
   * @param {File} newFile - New file
   */
  const replaceFile = useCallback(async (index, newFile) => {
    if (!isValidFileType(newFile)) {
      const errorMsg = t('imageUpload.onlyImageFilesAreAllowed2');
      setError(errorMsg);
      if (config.onError) config.onError(errorMsg);
      return false;
    }
    
    setIsProcessing(true);
    
    try {
      let processedFile = newFile;
      
      if (config.enableCompression) {
        processedFile = await processSingleFile(newFile);
      } else if (newFile.size > config.maxFileSize) {
        const errorMsg = t('imageUpload.fileIsTooLargeMaximum', { fileSize: formatFileSize(newFile.size), fileSize2: formatFileSize(config.maxFileSize) });
        setError(errorMsg);
        if (config.onError) config.onError(errorMsg);
        return false;
      }
      
      if (!isMountedRef.current) return false;
      
      setFiles(prev => prev.map((file, i) => i === index ? processedFile : file));
      setError(null);
      return true;
    } catch (err) {
      if (!isMountedRef.current) return false;
      
      const errorMsg = getUploadErrorMessage(err);
      setError(errorMsg);
      if (config.onError) config.onError(errorMsg);
      return false;
    } finally {
      if (isMountedRef.current) {
        setIsProcessing(false);
      }
    }
  }, [config, isValidFileType, t]);
  
  /**
   * Handle file input change event
   * @param {Event} event - Change event from file input
   */
  const handleFileInputChange = useCallback((event) => {
    const selectedFiles = event.target.files;
    if (selectedFiles && selectedFiles.length > 0) {
      addFiles(selectedFiles);
    }
    // Reset input value so same file can be selected again
    event.target.value = '';
  }, [addFiles]);
  
  /**
   * Trigger file picker dialog
   */
  const openFilePicker = useCallback(() => {
    if (fileInputRef.current) {
      fileInputRef.current.click();
    }
  }, []);
  
  /**
   * Trigger camera capture (mobile)
   */
  const openCamera = useCallback(() => {
    if (cameraInputRef.current) {
      cameraInputRef.current.click();
    }
  }, []);
  
  /**
   * Smart open - uses camera on mobile, file picker on desktop
   */
  const openFileSelector = useCallback(() => {
    const isMobile = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);
    if (isMobile && cameraInputRef.current) {
      cameraInputRef.current.click();
    } else if (fileInputRef.current) {
      fileInputRef.current.click();
    }
  }, []);
  
  /**
   * Get file input props for regular file picker
   */
  const getFileInputProps = useCallback(() => ({
    ref: fileInputRef,
    type: 'file',
    accept: 'image/*',
    multiple: config.maxFiles > 1,
    onChange: handleFileInputChange,
    style: { display: 'none' }
  }), [config.maxFiles, handleFileInputChange]);
  
  /**
   * Get file input props for camera capture
   */
  const getCameraInputProps = useCallback(() => ({
    ref: cameraInputRef,
    type: 'file',
    accept: 'image/*',
    capture: 'environment',
    onChange: handleFileInputChange,
    style: { display: 'none' }
  }), [handleFileInputChange]);
  
  /**
   * Check if more files can be added
   */
  const canAddMore = files.length < config.maxFiles;
  
  /**
   * Get remaining file count
   */
  const remainingCount = config.maxFiles - files.length;
  
  return {
    // State
    files,
    previewUrls,
    isProcessing,
    error,
    
    // Computed
    canAddMore,
    remainingCount,
    fileCount: files.length,
    maxFiles: config.maxFiles,
    
    // Actions
    addFiles,
    removeFile,
    replaceFile,
    clearFiles,
    clearError,
    
    // File input helpers
    openFilePicker,
    openCamera,
    openFileSelector,
    getFileInputProps,
    getCameraInputProps,
    handleFileInputChange,
    
    // Refs (for direct access if needed)
    fileInputRef,
    cameraInputRef
  };
}

export default useImageUpload;
