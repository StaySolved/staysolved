// client/src/components/app/common/Filter/CollapsibleFilterBar.js
// Collapsible wrapper for FilterBar - shows a compact toggle button that expands to reveal filters
// Based on Accordion pattern but simplified for filter use case

import React, { useState, useCallback } from 'react';
import PropTypes from 'prop-types';
import styled from 'styled-components';
import { Filter, ChevronDown } from 'lucide-react';
import i18n from '../../../../i18n';

/**
 * CollapsibleFilterBar - Wrapper that makes filters collapsible
 * 
 * Features:
 * - Compact toggle button when collapsed
 * - Shows active filter count badge
 * - Smooth expand/collapse animation
 * - Mobile-first design
 * 
 * Usage:
 * <CollapsibleFilterBar 
 *   title="Filters" 
 *   activeFilterCount={2}
 *   defaultOpen={false}
 * >
 *   <FilterBar>
 *     <FilterGroup>...</FilterGroup>
 *   </FilterBar>
 * </CollapsibleFilterBar>
 */

const Container = styled.div`
  margin-bottom: ${({ theme }) => theme.spacing[3]};
`;

const ToggleButton = styled.button`
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  padding: ${({ theme }) => theme.spacing[3]} ${({ theme }) => theme.spacing[4]};
  background-color: ${({ theme }) => theme.colors.neutral.background.light};
  border: 1px solid ${({ theme }) => theme.colors.neutral.border.main};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  cursor: pointer;
  transition: all ${({ theme }) => theme.transitions.base};
  
  &:hover {
    background-color: ${({ theme }) => theme.colors.neutral.background.light};
    border-color: ${({ theme }) => theme.colors.primary.main};
  }
  
  &:focus {
    outline: none;
    border-color: ${({ theme }) => theme.colors.primary.main};
    box-shadow: 0 0 0 3px ${({ theme }) => theme.colors.primary.main}20;
  }

  ${({ $isOpen, theme }) => $isOpen && `
    border-bottom-left-radius: 0;
    border-bottom-right-radius: 0;
    border-bottom-color: transparent;
    background-color: ${theme.colors.neutral.background.light};
  `}
`;

const ToggleLeft = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
`;

const FilterIcon = styled.div`
  color: ${({ theme }) => theme.colors.primary.text};
  display: flex;
  align-items: center;
`;

const ToggleTitle = styled.span`
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
`;

const ActiveBadge = styled.span`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 20px;
  height: 20px;
  padding: 0 ${({ theme }) => theme.spacing[1]};
  background-color: ${({ theme }) => theme.colors.primary.main};
  color: ${({ theme }) => theme.colors.neutral.white};
  border-radius: ${({ theme }) => theme.borderRadius.full};
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
`;

const ChevronIcon = styled.div`
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  display: flex;
  align-items: center;
  transition: transform ${({ theme }) => theme.transitions.base};
  transform: ${({ $isOpen }) => $isOpen ? 'rotate(180deg)' : 'rotate(0deg)'};
`;

const ContentWrapper = styled.div`
  max-height: ${({ $isOpen }) => $isOpen ? '500px' : '0'};
  opacity: ${({ $isOpen }) => $isOpen ? '1' : '0'};
  /* When open, overflow:visible allows dropdowns to extend outside the container.
     When closed, overflow:hidden is needed for the collapse animation. */
  overflow: ${({ $isOpen }) => $isOpen ? 'visible' : 'hidden'};
  transition: max-height 0.3s ease-out, opacity 0.2s ease-out;
`;

const Content = styled.div`
  padding: ${({ theme }) => theme.spacing[4]};
  padding-top: ${({ theme }) => theme.spacing[3]};
  background-color: ${({ theme }) => theme.colors.neutral.background.light};
  border: 1px solid ${({ theme }) => theme.colors.neutral.border.main};
  border-top: none;
  border-bottom-left-radius: ${({ theme }) => theme.borderRadius.base};
  border-bottom-right-radius: ${({ theme }) => theme.borderRadius.base};
`;

function CollapsibleFilterBar({ 
  title = i18n.t('common:collapsibleFilterBar.filters'),
  activeFilterCount = 0,
  defaultOpen = false,
  children 
}) {
  const [isOpen, setIsOpen] = useState(defaultOpen);

  const handleToggle = useCallback(() => {
    setIsOpen(prev => !prev);
  }, []);

  return (
    <Container>
      <ToggleButton 
        type="button"
        onClick={handleToggle}
        $isOpen={isOpen}
        aria-expanded={isOpen}
        aria-controls="filter-content"
      >
        <ToggleLeft>
          <FilterIcon>
            <Filter size={18} />
          </FilterIcon>
          <ToggleTitle>{title}</ToggleTitle>
          {activeFilterCount > 0 && (
            <ActiveBadge>{activeFilterCount}</ActiveBadge>
          )}
        </ToggleLeft>
        <ChevronIcon $isOpen={isOpen}>
          <ChevronDown size={20} />
        </ChevronIcon>
      </ToggleButton>
      
      <ContentWrapper $isOpen={isOpen} id="filter-content">
        <Content>
          {children}
        </Content>
      </ContentWrapper>
    </Container>
  );
}

CollapsibleFilterBar.propTypes = {
  /** Title shown in the toggle button */
  title: PropTypes.string,
  /** Number of active filters (shown as badge) */
  activeFilterCount: PropTypes.number,
  /** Whether filters are expanded by default */
  defaultOpen: PropTypes.bool,
  /** Filter content (typically FilterBar with FilterGroups) */
  children: PropTypes.node.isRequired
};

export default CollapsibleFilterBar;
