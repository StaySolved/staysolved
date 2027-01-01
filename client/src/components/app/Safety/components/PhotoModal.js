// client/src/components/app/Safety/components/PhotoModal.js
// Incident details: one photo, full size, in the app's shared image viewer.

// 1. React and React hooks
import React, { useEffect } from 'react';
import { useTranslation } from 'react-i18next';

// 2. PropTypes
import PropTypes from 'prop-types';

// 7. Common components
import {
  ImageViewerModal, ImageViewerContent, ImageViewerHeader, ImageContainer, ViewerImage,
  ModalTitle, CloseButton
} from '../../common';

// 10. Local constants/config
import { InfoValue } from './detailStyles';
import i18n from '../../../../i18n';

export function PhotoModal({ photo, onClose }) {
  const { t } = useTranslation('safety');
  // Escape closes it
  useEffect(() => {
    const handleEscape = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', handleEscape);
    return () => document.removeEventListener('keydown', handleEscape);
  }, [onClose]);

  if (!photo?.url) return null;
  const name = photo.originalName || photo.filename || i18n.t('safety:photoModal.incidentPhoto');

  return (
    <ImageViewerModal onClick={onClose}>
      <ImageViewerContent onClick={e => e.stopPropagation()}>
        <ImageViewerHeader>
          <ModalTitle>{name}</ModalTitle>
          <CloseButton onClick={onClose} aria-label={t('photoModal.close')}>×</CloseButton>
        </ImageViewerHeader>
        <ImageContainer>
          <ViewerImage src={photo.url} alt={photo.description || name} />
          {photo.description && <InfoValue>{photo.description}</InfoValue>}
        </ImageContainer>
      </ImageViewerContent>
    </ImageViewerModal>
  );
}

PhotoModal.propTypes = {
  photo: PropTypes.shape({
    url: PropTypes.string,
    originalName: PropTypes.string,
    filename: PropTypes.string,
    description: PropTypes.string
  }),
  onClose: PropTypes.func.isRequired
};
