// client/src/components/app/common/LoadingSpinner/LoadingSpinner.js

import React from 'react';
import PropTypes from 'prop-types';
import { useTranslation } from 'react-i18next';
import styled, { keyframes } from 'styled-components';
import { mixins } from '../../../../styles/app/theme';

const spin = keyframes`
  0% { transform: rotate(0deg); }
  100% { transform: rotate(360deg); }
`;

const LoadingContainer = styled.div`
  ${mixins.flexCenter};
  padding: ${({ theme }) => theme.spacing[6]};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  background-color: ${({ theme }) => theme.colors.neutral.background.main};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  font-size: ${({ theme }) => theme.typography.fontSizes.lg};

  padding: ${({ theme }) => theme.spacing[4]};
  font-size: ${({ theme }) => theme.typography.fontSizes.base};
  
  @media (min-width: ${({ theme }) => theme.breakpoints.sm}) {
    padding: ${({ theme }) => theme.spacing[6]};
    font-size: ${({ theme }) => theme.typography.fontSizes.lg};
  }

  ${({ $fullScreen }) => $fullScreen && 'min-height: 100vh;'}
`;

const SpinnerIcon = styled.div`
  width: 24px;
  height: 24px;
  border: 2px solid ${({ theme }) => theme.colors.neutral.text.disabled};
  border-top: 2px solid ${({ theme }) => theme.colors.primary.main};
  border-radius: 50%;
  animation: ${spin} 1s linear infinite;
  margin-right: ${({ theme }) => theme.spacing[2]};
`;

const LoadingText = styled.span`
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
`;

// fullScreen: centred on an otherwise empty screen (while the app itself loads)
export const LoadingSpinner = ({ message, showSpinner = true, fullScreen = false }) => {
  const { t } = useTranslation();
  return (
    <LoadingContainer $fullScreen={fullScreen}>
      {showSpinner && <SpinnerIcon />}
      <LoadingText>{message || t('shared.loading')}</LoadingText>
    </LoadingContainer>
  );
};

LoadingSpinner.propTypes = {
  message: PropTypes.node,
  showSpinner: PropTypes.bool,
  fullScreen: PropTypes.bool
};

export default LoadingSpinner;
