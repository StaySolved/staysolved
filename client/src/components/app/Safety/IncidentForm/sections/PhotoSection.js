// components/Safety/IncidentForm/sections/PhotoSection.js
// Uses the same FileUpload components as LineDetailsModal, ResolutionModal, etc.

import React, { useRef } from 'react';
import PropTypes from 'prop-types';
import { Camera, X } from 'lucide-react';
import {
  Card,
  CardContent,
  FileInput,
  FileList,
  FileItem,
  FileInfo,
  FileName,
  FileSize,
  FileActions,
  Button,
  FileActionButton,
  ProcessingStatus,
  ErrorMessage
} from '../../../common';
import { formatFileSize, processSingleFile } from '../../../../../utils/imageProcessing';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';

// Only Safety-specific styled components remain (section header styling)
const SectionHeader = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  margin-bottom: ${({ theme }) => theme.spacing[4]};
`;

const SectionIcon = styled(Camera)`
  width: 20px;
  height: 20px;
  color: ${({ theme }) => theme.colors.primary.text};
  
  @media (min-width: ${({ theme }) => theme.breakpoints.sm}) {
    width: 24px;
    height: 24px;
  }
`;

const SectionTitle = styled.h2`
  font-size: ${({ theme }) => theme.typography.fontSizes.lg};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  margin: 0;
  
  @media (min-width: ${({ theme }) => theme.breakpoints.sm}) {
    font-size: ${({ theme }) => theme.typography.fontSizes.xl};
  }
`;

const OptionalIndicator = styled.span`
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.neutral.text.hint};
`;

const UploadArea = styled.div`
  margin-bottom: ${({ theme }) => theme.spacing[3]};
`;

const MAX_FILES = 5;

const NO_PREVIEWS = [];

export function PhotoSection({ 
  selectedFiles, 
  previewUrls = NO_PREVIEWS,
  onAdd, 
  onRemove, 
  error = null, 
  disabled = false 
}) {
  const { t } = useTranslation('safety');
  const fileInputRef = useRef(null);
  const [isProcessing, setIsProcessing] = React.useState(false);
  const [localError, setLocalError] = React.useState(null);

  const isMaxReached = selectedFiles.length >= MAX_FILES;
  const remainingCount = MAX_FILES - selectedFiles.length;

  /**
   * Handle file selection with compression
   * Uses shared imageProcessing utility for consistency
   */
  const handleFileSelect = async (e) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    // Clear previous local error
    setLocalError(null);

    // Check file count limit
    const fileArray = Array.from(files);
    if (selectedFiles.length + fileArray.length > MAX_FILES) {
      setLocalError(t('photoSection.maximumPhotosAllowedYouCan', { mAX_FILES: MAX_FILES, remainingCount }));
      e.target.value = '';
      return;
    }

    setIsProcessing(true);

    try {
      const processedFiles = [];
      
      for (const file of fileArray) {
        try {
          // Use shared image processing utility for compression
          const processedFile = await processSingleFile(file);
          processedFiles.push(processedFile);
        } catch (err) {
          console.error(`Failed to process ${file.name}:`, err);
          setLocalError(err.message || t('photoSection.failedToProcess', { name: file.name }));
          // Continue processing other files
        }
      }

      if (processedFiles.length > 0) {
        // Call parent's onAdd with processed files
        // The parent hook expects a FileList-like object or array
        onAdd(processedFiles);
      }
    } catch (err) {
      console.error('Photo processing error:', err);
      setLocalError(t('photoSection.failedToProcessPhotosPlease'));
    } finally {
      setIsProcessing(false);
      // Reset input so same file can be selected again
      e.target.value = '';
    }
  };

  const handleUploadClick = () => {
    if (fileInputRef.current) {
      fileInputRef.current.click();
    }
  };

  // Combine external and local errors
  const displayError = error || localError;

  return (
    <Card>
      <CardContent>
        <SectionHeader>
          <SectionIcon />
          <SectionTitle>{t('photoSection.photos')}</SectionTitle>
          <OptionalIndicator>{t('photoSection.optional')}</OptionalIndicator>
        </SectionHeader>
        
        {/* Hidden file input */}
        <FileInput
          ref={fileInputRef}
          type="file"
          accept="image/*"
          multiple
          onChange={handleFileSelect}
          disabled={disabled || isProcessing || isMaxReached}
        />

        {/* Upload button - using shared CompactCameraButton */}
        <UploadArea>
          <Button
            $variant="secondary"
            type="button"
            onClick={handleUploadClick}
            disabled={disabled || isProcessing || isMaxReached}
          >
            <Camera size={16} />
            {isMaxReached
              ? t('photoSection.maximumPhotosReached')
              : t('photoSection.addPhotosRemaining', { remainingCount })
            }
          </Button>
        </UploadArea>

        {/* Processing status - using shared ProcessingStatus */}
        {isProcessing && (
          <ProcessingStatus>
            {t('photoSection.processingImagesPleaseWait')}
          </ProcessingStatus>
        )}

        {/* Error display */}
        {displayError && (
          <ErrorMessage>{displayError}</ErrorMessage>
        )}

        {/* File list - using shared FileList components */}
        {selectedFiles.length > 0 && (
          <FileList>
            {selectedFiles.map((file, index) => (
              <FileItem key={`photo-${file.name}-${file.lastModified || index}`}>
                <FileInfo>
                  <FileName>{file.name}</FileName>
                  <FileSize>{formatFileSize(file.size)}</FileSize>
                </FileInfo>
                <FileActions>
                  <FileActionButton
                    $variant="danger"
                    onClick={() => onRemove(index)}
                    title={t('photoSection.removePhoto')}
                    disabled={disabled || isProcessing}
                  >
                    <X size={16} />
                  </FileActionButton>
                </FileActions>
              </FileItem>
            ))}
          </FileList>
        )}
      </CardContent>
    </Card>
  );
}

PhotoSection.propTypes = {
  selectedFiles: PropTypes.arrayOf(PropTypes.instanceOf(File)).isRequired,
  previewUrls: PropTypes.arrayOf(PropTypes.string),
  onAdd: PropTypes.func.isRequired,
  onRemove: PropTypes.func.isRequired,
  error: PropTypes.string,
  disabled: PropTypes.bool
};
