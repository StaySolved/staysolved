// client/src/components/app/common/Tabs/Tabs.js

import React from 'react';
import PropTypes from 'prop-types';
import styled from 'styled-components';

export const TabContainer = styled.div`
  margin-bottom: ${({ theme }) => theme.spacing[4]};
  
  @media (min-width: ${({ theme }) => theme.breakpoints.sm}) {
    margin-bottom: ${({ theme }) => theme.spacing[6]};
  }
`;

export const TabList = styled.div`
  display: flex;
  flex-shrink: 0;
  background-color: ${({ theme }) => theme.colors.neutral.background.light};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  box-shadow: ${({ theme }) => theme.shadows.sm};
  overflow: hidden;
  border: 1px solid ${({ theme }) => theme.colors.neutral.border.light};

  /* Mobile - horizontal scroll if needed */
  overflow-x: auto;
  -webkit-overflow-scrolling: touch;
  
  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    &::-webkit-scrollbar {
      display: none;
    }
  }
`;

export const Tab = styled.button`
  flex: 1;
  min-width: fit-content;
  padding: ${({ theme }) => theme.spacing[3]} ${({ theme }) => theme.spacing[4]};
  border: none;
  background-color: ${({ $active, theme }) => 
    $active ? theme.colors.primary.main : 'transparent'};
  color: ${({ $active, theme }) => 
    $active ? 'white' : theme.colors.neutral.text.primary};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: ${({ theme }) => theme.spacing[2]};
  transition: all ${({ theme }) => theme.transitions.base};
  white-space: nowrap;

  &:hover:not(:disabled) {
    background-color: ${({ $active, theme }) => 
      $active ? theme.colors.primary.light : theme.colors.neutral.background.main};
  }

  &:not(:last-child) {
    border-right: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
  }

  &:disabled {
    opacity: 0.6;
    cursor: not-allowed;
  }

  @media (min-width: ${({ theme }) => theme.breakpoints.sm}) {
    padding: ${({ theme }) => theme.spacing[3]} ${({ theme }) => theme.spacing[6]};
    font-size: ${({ theme }) => theme.typography.fontSizes.base};
  }
`;

export const TabContent = styled.div`
  animation: fadeIn 0.2s ease-in-out;

  @keyframes fadeIn {
    from {
      opacity: 0;
    }
    to {
      opacity: 1;
    }
  }
`;

// =============================================================================
// SCROLLABLE TAB LIST - With visible thin scrollbar on mobile
// =============================================================================

const ScrollableTabListStyled = styled(TabList)`
  /* Show thin scrollbar on mobile */
  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    /* Override the hidden scrollbar from TabList */
    &::-webkit-scrollbar {
      display: block;
      height: 4px;
    }
    
    &::-webkit-scrollbar-track {
      background: ${({ theme }) => theme.colors.neutral.background.main};
      border-radius: 0 0 ${({ theme }) => theme.borderRadius.base} ${({ theme }) => theme.borderRadius.base};
    }
    
    &::-webkit-scrollbar-thumb {
      background: ${({ theme }) => theme.colors.neutral.border.main};
      border-radius: ${({ theme }) => theme.borderRadius.full};
      
      &:hover {
        background: ${({ theme }) => theme.colors.neutral.fill.soft};
      }
    }
    
    /* Firefox */
    scrollbar-width: thin;
    scrollbar-color: ${({ theme }) => theme.colors.neutral.border.main} ${({ theme }) => theme.colors.neutral.background.main};
  }
`;

/**
 * ScrollableTabList - TabList with visible scrollbar on mobile
 * Shows a thin scrollbar when tabs overflow, indicating more content
 * 
 * Usage:
 * <TabContainer>
 *   <ScrollableTabList>
 *     <Tab $active={...}>Tab 1</Tab>
 *     <Tab>Tab 2</Tab>
 *     <Tab>Tab 3</Tab>
 *   </ScrollableTabList>
 * </TabContainer>
 */
export function ScrollableTabList({ children }) {
  return (
    <ScrollableTabListStyled>
      {children}
    </ScrollableTabListStyled>
  );
}

ScrollableTabList.propTypes = {
  children: PropTypes.node.isRequired
};
