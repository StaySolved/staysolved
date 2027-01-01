// client/src/components/app/LineDetailsModal/components/PhotoViewer.js
// One of an issue's photos, full size, on top of the line window.

import React from 'react';

import PropTypes from 'prop-types';

import styled from 'styled-components';
import { useTranslation } from 'react-i18next';

import { formatFileSize } from '../../../../utils/imageProcessing';

import {
  ImageViewerModal,
  ImageViewerContent,
  ImageViewerHeader,
  ImageContainer,
  ViewerImage
} from '../../common';
import Modal from '../../common/Modal/Modal';

// Image viewer size text
const ImageSizeText = styled.div`
  margin-top: ${({ theme }) => theme.spacing[4]};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  text-align: center;
`;

export function PhotoViewer({ image, onClose }) {
  const { t } = useTranslation('issues');

  return (
    <ImageViewerModal onClick={onClose}>
      <ImageViewerContent onClick={e => e.stopPropagation()}>
        <ImageViewerHeader>
          <Modal.Title>{image.name}</Modal.Title>
          <Modal.CloseButton onClick={onClose}>×</Modal.CloseButton>
        </ImageViewerHeader>
        <ImageContainer>
          <ViewerImage 
            src={image.url} 
            alt={image.name}
            onError={onClose}
          />
          {image.size && (
            <ImageSizeText>
              {t('edit.imageSize', { size: formatFileSize(image.size) })}
            </ImageSizeText>
          )}
        </ImageContainer>
      </ImageViewerContent>
    </ImageViewerModal>
  );
}

PhotoViewer.propTypes = {
  image: PropTypes.shape({
    url: PropTypes.string.isRequired,
    name: PropTypes.string,
    size: PropTypes.number
  }).isRequired,
  onClose: PropTypes.func.isRequired
};

export default PhotoViewer;
