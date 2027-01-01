// client/src/components/app/common/FileUpload/FileUploadComponents.js

import styled from 'styled-components';
import { mixins } from '../../../../styles/app/theme';
import { useTranslation } from 'react-i18next';

export const FileUploadSection = styled.div`
  ${mixins.flexColumn};
  gap: ${({ theme }) => theme.spacing[3]};
`;

export const CameraOptionsContainer = styled.div`
  display: flex;
  gap: ${({ theme }) => theme.spacing[2]};
  margin-bottom: ${({ theme }) => theme.spacing[3]};
  
  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    flex-direction: column;
  }
`;

export const CameraButton = styled.button`
  ${mixins.flexCenter};
  gap: ${({ theme }) => theme.spacing[2]};
  flex: 1;
  padding: ${({ theme }) => theme.spacing[3]};
  border: 2px solid ${({ theme, $isDragOver }) => 
    $isDragOver ? theme.colors.primary.main : theme.colors.neutral.border.main};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  background-color: ${({ theme, $isDragOver }) => 
    $isDragOver ? theme.colors.primary.main + '10' : theme.colors.neutral.background.light};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  cursor: pointer;
  transition: all ${({ theme }) => theme.transitions.base};
  
  &:hover:not(:disabled) {
    border-color: ${({ theme }) => theme.colors.primary.main};
    background-color: ${({ theme }) => theme.colors.primary.main}10;
    color: ${({ theme }) => theme.colors.primary.text};
  }
  
  &:disabled {
    opacity: 0.6;
    cursor: not-allowed;
  }
`;

export const FileInput = styled.input`
  display: none;
`;

export const ProcessingStatus = styled.div`
  padding: ${({ theme }) => theme.spacing[2]};
  background-color: ${({ theme }) => theme.colors.status.info}15;
  border-radius: ${({ theme }) => theme.borderRadius.base};
  color: ${({ theme }) => theme.colors.status.info};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  text-align: center;
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
`;

/** What went wrong with a chosen file, under the picker */
export const UploadError = styled.div`
  padding: ${({ theme }) => `${theme.spacing[2]} ${theme.spacing[3]}`};
  background-color: ${({ theme }) => theme.colors.tint.red};
  border: 1px solid ${({ theme }) => theme.colors.tintBorder.red};
  border-radius: ${({ theme }) => theme.borderRadius.md};
  color: ${({ theme }) => theme.colors.tintText.red};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
`;

export const FileList = styled.div`
  ${mixins.flexColumn};
  gap: ${({ theme }) => theme.spacing[2]};
`;

export const FileItem = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: ${({ theme }) => theme.spacing[2]} ${({ theme }) => theme.spacing[3]};
  background-color: ${({ theme }) => theme.colors.neutral.background.light};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  border: 1px solid ${({ theme }) => theme.colors.neutral.border.main};
`;

export const FileInfo = styled.div`
  ${mixins.flexColumn};
  gap: ${({ theme }) => theme.spacing[1]};
  flex: 1;
`;

export const FileName = styled.div`
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  ${mixins.ellipsis};
`;

export const FileSize = styled.div`
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
`;

export const FileActions = styled.div`
  display: flex;
  gap: ${({ theme }) => theme.spacing[1]};
`;

export const FileActionButton = styled.button`
  background: none;
  border: none;
  color: ${({ theme, $variant }) => {
    switch ($variant) {
      case 'danger': return theme.colors.status.error;
      case 'primary': return theme.colors.primary.text;
      default: return theme.colors.neutral.text.secondary;
    }
  }};
  padding: ${({ theme }) => theme.spacing[1]};
  cursor: pointer;
  border-radius: ${({ theme }) => theme.borderRadius.base};
  transition: all ${({ theme }) => theme.transitions.base};
  display: flex;
  align-items: center;

  &:hover {
    background-color: ${({ theme, $variant }) => {
      switch ($variant) {
        case 'danger': return theme.colors.status.error + '15';
        case 'primary': return theme.colors.primary.main + '15';
        default: return theme.colors.neutral.text.secondary + '15';
      }
    }};
  }

  &:disabled {
    opacity: 0.6;
    cursor: not-allowed;
  }
`;

export const CompactCameraButton = styled.button`
  ${mixins.flexCenter};
  gap: ${({ theme }) => theme.spacing[2]};
  width: 100%;
  padding: ${({ theme }) => theme.spacing[3]};
  margin-top: ${({ theme }) => theme.spacing[2]};
  border: 2px dashed ${({ theme }) => theme.colors.neutral.border.main};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  background-color: ${({ theme }) => theme.colors.neutral.background.light};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  cursor: pointer;
  transition: all ${({ theme }) => theme.transitions.base};
  
  &:hover:not(:disabled) {
    border-color: ${({ theme }) => theme.colors.primary.main};
    color: ${({ theme }) => theme.colors.primary.text};
    background-color: ${({ theme }) => theme.colors.primary.main}05;
  }
  
  &:disabled {
    opacity: 0.6;
    cursor: not-allowed;
  }
`;

// Text label for the camera button
// The photo button's words, in the person's language
export const CameraButtonLabel = () => {
  const { t } = useTranslation();
  return t('actions.addPhoto');
};

const FileUploadComponents = {
  FileUploadSection,
  CameraOptionsContainer,
  CameraButton,
  FileInput,
  ProcessingStatus,
  FileList,
  FileItem,
  FileInfo,
  FileName,
  FileSize,
  FileActions,
  FileActionButton,
  CompactCameraButton,
  CameraButtonLabel
};

export default FileUploadComponents;
