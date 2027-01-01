// client/src/components/app/common/EmptyState/EmptyState.js

import React from 'react';
import PropTypes from 'prop-types';
import { useTranslation } from 'react-i18next';
import styled from 'styled-components';

const EmptyStateContainer = styled.div`
  text-align: center;
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  padding: ${({ theme }) => theme.spacing[6]};
  background-color: ${({ theme }) => theme.colors.neutral.background.main};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  font-size: ${({ theme }) => theme.typography.fontSizes.lg};

  padding: ${({ theme }) => theme.spacing[4]};
  font-size: ${({ theme }) => theme.typography.fontSizes.base};
  
  @media (min-width: ${({ theme }) => theme.breakpoints.sm}) {
    padding: ${({ theme }) => theme.spacing[6]};
    font-size: ${({ theme }) => theme.typography.fontSizes.lg};
  }
`;

const EmptyIcon = styled.div`
  display: flex;
  justify-content: center;
  margin-bottom: ${({ theme }) => theme.spacing[3]};
  color: ${({ theme }) => theme.colors.neutral.text.disabled};
  
  svg {
    width: 48px;
    height: 48px;
  }
`;

const EmptyTitle = styled.h3`
  margin: 0 0 ${({ theme }) => theme.spacing[2]} 0;
  font-size: ${({ theme }) => theme.typography.fontSizes.xl};
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
`;

const EmptyMessage = styled.p`
  margin: 0;
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
`;

// Buttons or links under the message (e.g. "Open Plant Settings")
const EmptyActions = styled.div`
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: ${({ theme }) => theme.spacing[2]};
  margin-top: ${({ theme }) => theme.spacing[4]};
`;

// titleAs="h1" where the empty state is the whole page ("Page not found", "... is off"): the
// page then has a heading for screen readers and for the browser tab's title
export const EmptyState = ({ 
  icon: Icon, 
  title, 
  titleAs,
  message,
  children 
}) => {
  const { t } = useTranslation();
  if (message === undefined) message = t('shared.noItems');
  return (
    <EmptyStateContainer>
      {Icon && (
        <EmptyIcon>
          <Icon />
        </EmptyIcon>
      )}
      {title && <EmptyTitle as={titleAs}>{title}</EmptyTitle>}
      <EmptyMessage>{message}</EmptyMessage>
      {children && <EmptyActions>{children}</EmptyActions>}
    </EmptyStateContainer>
  );
};

EmptyState.propTypes = {
  icon: PropTypes.elementType,
  title: PropTypes.node,
  titleAs: PropTypes.string,
  message: PropTypes.node,
  children: PropTypes.node
};

export default EmptyState;
