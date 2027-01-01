// client/src/components/app/common/FileUpload/ImageUpload.js

/**
 * Reusable Image Upload Component
 * 
 * A complete, ready-to-use image upload component that handles:
 * - File selection (camera + file picker)
 * - Image compression
 * - Preview with list view
 * - Error handling
 * - Loading states
 * 
 * Usage:
 * ```jsx
 * import { ImageUpload } from './common';
 * 
 * // Controlled mode (recommended)
 * <ImageUpload
 *   files={selectedFiles}
 *   onChange={setSelectedFiles}
 *   disabled={isSubmitting}
 * />
 * 
 * // Uncontrolled mode with ref
 * const uploadRef = useRef();
 * <ImageUpload ref={uploadRef} />
 * // Access files via: uploadRef.current.files
 * ```
 */

import React, { forwardRef, useImperativeHandle } from 'react';
import { useTranslation } from 'react-i18next';
import PropTypes from 'prop-types';
import { Camera, X } from 'lucide-react';
import { useImageUpload } from '../../../../hooks/useImageUpload';
import { formatFileSize } from '../../../../utils/imageProcessing';
import {
  FileUploadSection,
  FileInput,
  ProcessingStatus,
  UploadError,
  FileList,
  FileItem,
  FileInfo,
  FileName,
  FileSize,
  FileActions,
  FileActionButton
} from './FileUploadComponents';
import { Button } from '../Button/Button';
import i18n from '../../../../i18n';

/**
 * ImageUpload Component
 */
const ImageUpload = forwardRef(({
  // Controlled mode props
  files: controlledFiles,
  onChange,
  
  // Configuration
  maxFiles = 5,
  disabled = false,
  enableCompression = true,
  
  // Customization
  label = i18n.t('common:imageUpload.addImages'),
  showLabel = true,
  id,
  
  // Callbacks
  onError,
  
  // External error (from parent form validation)
  error: externalError
}, ref) => {
  const { t } = useTranslation('common');
  
  // Use the shared hook
  const {
    files: internalFiles,
    previewUrls,
    isProcessing,
    error: internalError,
    canAddMore,
    remainingCount,
    addFiles,
    removeFile,
    clearFiles,
    openFileSelector
  } = useImageUpload({
    maxFiles,
    enableCompression,
    onError,
    onChange: controlledFiles !== undefined ? onChange : undefined
  });
  
  // Use controlled files if provided, otherwise use internal state
  const files = controlledFiles !== undefined ? controlledFiles : internalFiles;
  const error = externalError || internalError;
  
  // Generate unique ID for input
  const inputId = id || `image-upload-${Math.random().toString(36).substr(2, 9)}`;
  const fileInputId = `${inputId}-file`;
  
  // Expose methods via ref for uncontrolled usage
  useImperativeHandle(ref, () => ({
    files,
    previewUrls,
    isProcessing,
    error,
    addFiles,
    removeFile,
    clearFiles,
    openFileSelector
  }), [files, previewUrls, isProcessing, error, addFiles, removeFile, clearFiles, openFileSelector]);
  
  // Handle file selection
  const handleAddFiles = async (e) => {
    const selectedFiles = e.target.files;
    if (selectedFiles && selectedFiles.length > 0) {
      await addFiles(selectedFiles);
      
      // If controlled, also call onChange
      if (controlledFiles !== undefined && onChange) {
        // Note: onChange is already called by the hook, but we need to handle
        // the case where the hook returns processed files
      }
    }
    // Reset input value
    e.target.value = '';
  };
  
  // Handle remove
  const handleRemove = (index) => {
    if (controlledFiles !== undefined && onChange) {
      // Controlled mode - update parent state
      const newFiles = [...controlledFiles];
      newFiles.splice(index, 1);
      onChange(newFiles);
    } else {
      // Uncontrolled mode - use hook's removeFile
      removeFile(index);
    }
  };
  
  return (
    <FileUploadSection>
      {/* Hidden file input */}
      <FileInput
        id={fileInputId}
        type="file"
        multiple={maxFiles > 1}
        accept="image/*"
        onChange={handleAddFiles}
        disabled={disabled || isProcessing || !canAddMore}
      />

      {/* Upload button */}
      {showLabel && (
        <Button
          $variant="secondary"
          type="button"
          onClick={() => document.getElementById(fileInputId).click()}
          disabled={disabled || isProcessing || !canAddMore}
        >
          <Camera size={16} />
          {label}
          {maxFiles > 1 && remainingCount < maxFiles && (
            <span style={{ marginLeft: '4px', opacity: 0.7 }}>
              {t('imageUpload.remaining', { remainingCount })}
            </span>
          )}
        </Button>
      )}
      
      {/* Processing status */}
      {isProcessing && (
        <ProcessingStatus>
          {t('imageUpload.processingImagesPleaseWait')}
        </ProcessingStatus>
      )}
      
      {/* Error message */}
      {error && (
        <UploadError role="alert">{error}</UploadError>
      )}
      
      {/* File list */}
      {files.length > 0 && (
        <FileList>
          {files.map((file, index) => (
            <FileItem key={`${file.name}-${file.lastModified || index}`}>
              <FileInfo>
                <FileName>{file.name}</FileName>
                <FileSize>{formatFileSize(file.size)}</FileSize>
              </FileInfo>
              <FileActions>
                <FileActionButton
                  $variant="danger"
                  onClick={() => handleRemove(index)}
                  title={t('imageUpload.removeFile')}
                  disabled={disabled || isProcessing}
                >
                  <X size={16} />
                </FileActionButton>
              </FileActions>
            </FileItem>
          ))}
        </FileList>
      )}
    </FileUploadSection>
  );
});

ImageUpload.displayName = 'ImageUpload';

ImageUpload.propTypes = {
  /** Controlled files array */
  files: PropTypes.arrayOf(PropTypes.instanceOf(File)),
  /** Callback when files change (controlled mode) */
  onChange: PropTypes.func,
  /** Maximum number of files allowed */
  maxFiles: PropTypes.number,
  /** Whether the component is disabled */
  disabled: PropTypes.bool,
  /** Whether to enable image compression */
  enableCompression: PropTypes.bool,
  /** Label for the upload button */
  label: PropTypes.string,
  /** Whether to show the label/button */
  showLabel: PropTypes.bool,
  /** ID for the file inputs */
  id: PropTypes.string,
  /** Error callback */
  onError: PropTypes.func,
  /** External error message */
  error: PropTypes.string
};

export default ImageUpload;
