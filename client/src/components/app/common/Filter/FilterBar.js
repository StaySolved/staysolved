// client/src/components/app/common/Filter/FilterBar.js
// Reusable filter bar components for dashboard pages
// Simple, clean mobile-first design

import styled, { css } from 'styled-components';
import LabelledGroup from '../Form/LabelledGroup';

/**
 * FilterBar - Container for filter controls
 * Desktop: Horizontal flex with wrapping
 * Mobile: Stacked vertically, full width inputs
 */
export const FilterBar = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: ${({ theme }) => theme.spacing[3]};
  align-items: flex-end;

  ${({ $background, theme }) => $background && css`
    background-color: ${theme.colors.neutral.background.light};
    padding: ${theme.spacing[3]};
    border-radius: ${theme.borderRadius.base};
    box-shadow: ${theme.shadows.sm};
  `}

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    flex-direction: column;
    align-items: stretch;
    gap: ${({ theme }) => theme.spacing[3]};
  }
`;

/**
 * FilterGroup - Groups a label with its control
 * On mobile: full width with label above input
 */
export const FilterGroup = styled(LabelledGroup)`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.spacing[1]};
  min-width: 140px;

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    width: 100%;
    min-width: unset;
  }
`;

/**
 * FilterLabel - Label text for filter controls
 */
export const FilterLabel = styled.label`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  white-space: nowrap;

  svg {
    color: ${({ theme }) => theme.colors.neutral.text.hint};
    flex-shrink: 0;
  }
`;

/**
 * Shared base styles for filter inputs (select and input)
 */
const filterControlStyles = css`
  padding: ${({ theme }) => `${theme.spacing[2]} ${theme.spacing[3]}`};
  background-color: ${({ theme }) => theme.colors.neutral.background.light};
  border: 1px solid ${({ theme }) => theme.colors.neutral.border.main};
  border-radius: ${({ theme }) => theme.borderRadius.md};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  min-width: 150px;
  
  &:focus {
    outline: none;
    border-color: ${({ theme }) => theme.colors.primary.main};
    box-shadow: 0 0 0 3px ${({ theme }) => theme.colors.primary.main}20;
  }

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    width: 100%;
    min-width: unset;
  }
`;

/**
 * FilterSelect - Styled select input for filters
 */
export const FilterSelect = styled.select`
  ${filterControlStyles}
  cursor: pointer;

  &:disabled {
    background-color: ${({ theme }) => theme.colors.neutral.background.main};
    cursor: not-allowed;
  }
`;

/**
 * FilterInput - Styled text/date input for filters  
 */
export const FilterInput = styled.input`
  ${filterControlStyles}

  &::placeholder {
    color: ${({ theme }) => theme.colors.neutral.text.hint};
  }

  &:disabled {
    background-color: ${({ theme }) => theme.colors.neutral.background.main};
    cursor: not-allowed;
  }
`;

/**
 * FilterRow - Container for grouping related filters horizontally
 * Useful for date ranges (Start/End) that should stay side by side
 */
export const FilterRow = styled.div`
  display: flex;
  align-items: flex-end;
  gap: ${({ theme }) => theme.spacing[3]};
  flex-wrap: wrap;

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    width: 100%;
    
    /* On mobile, date range filters go side by side */
    > * {
      flex: 1;
      min-width: 0;
    }
  }
`;

/**
 * SearchInputWrapper - Container for search input with icon
 */
export const SearchInputWrapper = styled.div`
  position: relative;
  flex: 1;
  min-width: 200px;

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    width: 100%;
    min-width: unset;
  }
`;

/**
 * SearchIconContainer - Positioned icon inside search input
 */
export const SearchIconContainer = styled.div`
  position: absolute;
  left: ${({ theme }) => theme.spacing[3]};
  top: 50%;
  transform: translateY(-50%);
  color: ${({ theme }) => theme.colors.neutral.text.hint};
  pointer-events: none;
  display: flex;
  align-items: center;
`;

/**
 * FilterActions - Container for filter action buttons (clear, apply, etc.)
 */
export const FilterActions = styled.div`
  display: flex;
  gap: ${({ theme }) => theme.spacing[2]};
  margin-left: auto;

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    width: 100%;
    margin-left: 0;
    
    button {
      flex: 1;
    }
  }
`;

/**
 * FilterDivider - Visual separator between filter groups
 */
export const FilterDivider = styled.div`
  width: 1px;
  height: 24px;
  background-color: ${({ theme }) => theme.colors.neutral.border.light};

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    display: none;
  }
`;

/**
 * ActiveFiltersContainer - Shows active filter tags
 */
export const ActiveFiltersContainer = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: ${({ theme }) => theme.spacing[2]};
  margin-top: ${({ theme }) => theme.spacing[2]};
`;

/**
 * FilterTag - Individual active filter tag with remove button
 */
export const FilterTag = styled.span`
  display: inline-flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[1]};
  padding: ${({ theme }) => `${theme.spacing[1]} ${theme.spacing[2]}`};
  background-color: ${({ theme }) => theme.colors.primary.main}15;
  color: ${({ theme }) => theme.colors.primary.text};
  border-radius: ${({ theme }) => theme.borderRadius.full};
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};

  button {
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 2px;
    background: none;
    border: none;
    cursor: pointer;
    color: inherit;
    opacity: 0.7;
    transition: opacity ${({ theme }) => theme.transitions.base};

    &:hover {
      opacity: 1;
    }
  }
`;

/**
 * SortControl - Container for sort field select and order buttons
 */
export const SortControl = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[1]};
`;

/**
 * SortSelect - Smaller select for sort field selection
 */
export const SortSelect = styled.select`
  padding: ${({ theme }) => `${theme.spacing[1]} ${theme.spacing[2]}`};
  border: 1px solid ${({ theme }) => theme.colors.neutral.border.main};
  border-radius: ${({ theme }) => theme.borderRadius.sm};
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  background: ${({ theme }) => theme.colors.neutral.background.light};
  cursor: pointer;

  &:focus {
    outline: none;
    border-color: ${({ theme }) => theme.colors.primary.main};
  }
`;

/**
 * SortButton - Toggle button for ascending/descending order
 */
export const SortButton = styled.button`
  display: flex;
  align-items: center;
  justify-content: center;
  padding: ${({ theme }) => theme.spacing[1]};
  border: 1px solid ${({ theme }) => theme.colors.neutral.border.main};
  border-radius: ${({ theme }) => theme.borderRadius.sm};
  background: ${({ theme, $active }) => $active ? theme.colors.primary.main : theme.colors.neutral.background.light};
  color: ${({ theme, $active }) => $active ? theme.colors.neutral.white : theme.colors.neutral.text.secondary};
  cursor: pointer;
  transition: all ${({ theme }) => theme.transitions.base};

  &:hover {
    border-color: ${({ theme }) => theme.colors.primary.main};
    color: ${({ theme, $active }) => $active ? theme.colors.neutral.white : theme.colors.primary.text};
  }
`;

export default FilterBar;
