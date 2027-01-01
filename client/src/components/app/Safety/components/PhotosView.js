// client/src/components/app/Safety/components/PhotosView.js
// Incident details > Overview: the photos taken when it was reported.

// 1. React and React hooks
import React from 'react';

// 2. PropTypes
import PropTypes from 'prop-types';

// 3. Third-party libraries
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';

// 4. Icons
import { Camera } from 'lucide-react';

// 10. Local constants/config
import { DetailCard, DetailTitle, TitleNote, Panel } from './detailStyles';

// ==================== STYLED COMPONENTS ====================

const PhotoGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: ${({ theme }) => theme.spacing[4]};

  @media (min-width: ${({ theme }) => theme.breakpoints.md}) {
    grid-template-columns: repeat(3, 1fr);
  }

  @media (min-width: ${({ theme }) => theme.breakpoints.lg}) {
    grid-template-columns: repeat(4, 1fr);
  }
`;

const PhotoButton = styled.button`
  position: relative;
  display: block;
  width: 100%;
  aspect-ratio: 1;
  padding: 0;
  border: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
  border-radius: ${({ theme }) => theme.borderRadius.lg};
  overflow: hidden;
  background: ${({ theme }) => theme.colors.neutral.background.dark};
  cursor: pointer;

  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    transition: transform ${({ theme }) => theme.transitions.base};
  }

  &:hover img,
  &:focus-visible img {
    transform: scale(1.05);
  }

  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.colors.primary.main};
    outline-offset: 2px;
  }
`;

const PhotoNumber = styled.span`
  position: absolute;
  top: ${({ theme }) => theme.spacing[2]};
  left: ${({ theme }) => theme.spacing[2]};
  padding: 2px ${({ theme }) => theme.spacing[2]};
  border-radius: ${({ theme }) => theme.borderRadius.full};
  background: rgba(0, 0, 0, 0.55);
  color: ${({ theme }) => theme.colors.neutral.white};
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
`;

const PhotoName = styled.span`
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  padding: ${({ theme }) => theme.spacing[2]};
  background: linear-gradient(to top, rgba(0, 0, 0, 0.6), transparent);
  color: ${({ theme }) => theme.colors.neutral.white};
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  text-align: left;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
`;

// ==================== COMPONENT ====================

export function PhotosView({ photos, onPhotoClick }) {
  const { t } = useTranslation('safety');
  if (!photos || photos.length === 0) return null;

  return (
    <DetailCard>
      <DetailTitle>
        <Camera size={20} /> {t('photosView.photos')} <TitleNote>({photos.length})</TitleNote>
      </DetailTitle>

      <PhotoGrid>
        {photos.map((photo, index) => {
          const name = photo.originalName || photo.filename || `Photo ${index + 1}`;
          return (
            <PhotoButton key={photo._id || index} type="button" onClick={() => onPhotoClick(photo)} title={t('photosView.viewFullSize', { name })}>
              <img src={photo.url} alt={photo.description || name} loading="lazy" />
              <PhotoNumber>{index + 1}</PhotoNumber>
              <PhotoName>{name}</PhotoName>
            </PhotoButton>
          );
        })}
      </PhotoGrid>

      <Panel>
        <strong>{t('photosView.photoEvidence')}</strong> {t('photosView.thesePhotosDocumentTheIncident')}
      </Panel>
    </DetailCard>
  );
}

PhotosView.propTypes = {
  photos: PropTypes.arrayOf(PropTypes.shape({
    url: PropTypes.string,
    originalName: PropTypes.string,
    filename: PropTypes.string,
    description: PropTypes.string
  })),
  onPhotoClick: PropTypes.func.isRequired
};
