// client/src/components/app/common/ImageViewer/ImageViewerComponents.js

import styled from 'styled-components';
import Modal from '../Modal/Modal';

export const ImageViewerModal = styled(Modal.Background)`
  z-index: ${({ theme }) => theme.zIndex.modal + 1};
`;

export const ImageViewerContent = styled(Modal.Content)`
  max-width: 95vw;
  max-height: 95vh;
  padding: 0;
  overflow: hidden;
`;

export const ImageViewerHeader = styled(Modal.Header)`
  padding: ${({ theme }) => theme.spacing[3]} ${({ theme }) => theme.spacing[4]};
  border-bottom: 1px solid ${({ theme }) => theme.colors.neutral.border.main};
`;

export const ImageContainer = styled.div`
  padding: ${({ theme }) => theme.spacing[4]};
  text-align: center;
  max-height: 80vh;
  overflow: auto;
`;

export const ViewerImage = styled.img`
  max-width: 100%;
  max-height: 70vh;
  object-fit: contain;
  border-radius: ${({ theme }) => theme.borderRadius.base};
  box-shadow: ${({ theme }) => theme.shadows.lg};
`;

/** A small picture in a list that opens the full one: <PhotoThumbLink href target="_blank"><PhotoThumb src alt /></PhotoThumbLink> */
export const PhotoThumbLink = styled.a`
  display: block;
  margin-top: ${({ theme }) => theme.spacing[2]};
`;

export const PhotoThumb = styled.img`
  max-width: 100%;
  max-height: 220px;
  border-radius: ${({ theme }) => theme.borderRadius.md};
  border: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
`;

const ImageViewerComponents = {
  ImageViewerModal,
  ImageViewerContent,
  ImageViewerHeader,
  ImageContainer,
  ViewerImage
};

export default ImageViewerComponents;
