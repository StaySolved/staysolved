// client/src/components/app/AssetManagement/shared/AssetManagementComponents.js
// Shared styled components for Asset Management tabs
// Built on top of common components
//
// Layout primitives (FormListGrid, StickyFormCard, ListCard, etc.) are promoted
// to common/FormListLayout and re-exported here for backward compatibility.

import styled from 'styled-components';
import { mixins } from '../../../../styles/app/theme';
import {
  Table,
  Th,
  Input
} from '../../common';

// ============================================================================
// LAYOUT COMPONENTS — re-exported from common/FormListLayout
// ============================================================================
export {
  FormListGrid,
  StickyFormCard,
  ListCard,
  ListCardHeader,
  ListCardTitle,
  CountBadge,
  FormHeader,
  FormTitle,
  FormContent,
  FormCloseButton,
  ControlsBar
} from '../../common';

// ============================================================================
// FORM COMPONENTS (domain-specific, kept local)
// ============================================================================

/**
 * Form - Form element with flex column layout
 */
export const Form = styled.form`
  ${mixins.flexColumn};
  gap: ${({ theme }) => theme.spacing[4]};
`;

/**
 * StyledInput - Consistent height input for forms
 */
export const StyledInput = styled(Input)`
  height: 44px;
  font-size: ${({ theme }) => theme.typography.fontSizes.base};

  @media (min-width: ${({ theme }) => theme.breakpoints.sm}) {
    height: 48px;
  }
`;

// ============================================================================
// MULTI-SELECTOR COMPONENTS (for line/tooling selection)
// ============================================================================

/**
 * MultiSelector - Container for multi-select with search
 */
export const MultiSelector = styled.div`
  border: 1px solid ${({ theme }) => theme.colors.neutral.border.main};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  background-color: ${({ theme }) => theme.colors.neutral.background.light};
  overflow: hidden;
  
  &:focus-within {
    border-color: ${({ theme }) => theme.colors.primary.main};
    box-shadow: 0 0 0 3px ${({ theme }) => theme.colors.primary.main}20;
  }
`;

/**
 * SelectedItems - Container for selected item chips
 */
export const SelectedItems = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: ${({ theme }) => theme.spacing[2]};
  padding: ${({ theme }) => theme.spacing[3]};
  min-height: 52px;
  align-items: center;
`;

/**
 * SelectionChip - Pill-shaped badge for selected items
 */
export const SelectionChip = styled.div`
  display: inline-flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[1]};
  padding: ${({ theme }) => `${theme.spacing[1]} ${theme.spacing[2]}`};
  background-color: ${({ theme }) => theme.colors.primary.main};
  color: ${({ theme }) => theme.colors.primary.contrast};
  border-radius: ${({ theme }) => theme.borderRadius.full};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  
  .remove-button {
    background: none;
    border: none;
    color: inherit;
    cursor: pointer;
    padding: 0;
    display: flex;
    border-radius: 50%;
    width: 16px;
    height: 16px;
    
    &:hover {
      background-color: rgba(255, 255, 255, 0.2);
    }
    
    &:disabled {
      cursor: not-allowed;
    }
  }
`;

/**
 * EmptySelection - Hint text when nothing is selected
 */
export const EmptySelection = styled.div`
  color: ${({ theme }) => theme.colors.neutral.text.hint};
  font-style: italic;
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
`;

/**
 * SelectorSearchContainer - Container for search input in selector
 */
export const SelectorSearchContainer = styled.div`
  position: relative;
  padding: ${({ theme }) => theme.spacing[3]};
  border-bottom: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
`;

/**
 * SelectorSearchIcon - Positioned search icon
 */
export const SelectorSearchIcon = styled.div`
  position: absolute;
  left: ${({ theme }) => theme.spacing[5]};
  top: 50%;
  transform: translateY(-50%);
  color: ${({ theme }) => theme.colors.neutral.text.hint};
  pointer-events: none;
  display: flex;
  align-items: center;
`;

/**
 * SelectorSearchInput - Search input with icon padding
 */
export const SelectorSearchInput = styled(Input)`
  width: 100%;
  padding-left: ${({ theme }) => theme.spacing[10]};
  height: 40px;
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
`;

/**
 * OptionsList - Scrollable list of options
 */
export const OptionsList = styled.div`
  max-height: 200px;
  overflow-y: auto;
  padding: ${({ theme }) => theme.spacing[2]};
`;

/**
 * OptionItem - Individual option with checkbox
 */
export const OptionItem = styled.label`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  padding: ${({ theme }) => theme.spacing[2]};
  cursor: pointer;
  border-radius: ${({ theme }) => theme.borderRadius.base};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  
  &:hover {
    background-color: ${({ theme }) => theme.colors.neutral.background.hover};
  }
  
  input[type="checkbox"] {
    cursor: pointer;
  }
`;

// ============================================================================
// FILTER/CONTROLS COMPONENTS
// ============================================================================
// Note: ControlsBar is promoted to common/FormListLayout (re-exported above)

/**
 * FilterContainer - Container for filter inputs
 */
export const FilterContainer = styled.div`
  display: flex;
  gap: ${({ theme }) => theme.spacing[3]};
  flex: 1;
  flex-direction: column;
  
  @media (min-width: ${({ theme }) => theme.breakpoints.sm}) {
    flex-direction: row;
  }
`;

/**
 * FilterInput - Styled filter input
 */
export const FilterInput = styled(Input)`
  height: 40px;
  min-width: auto;
  flex: 1;

  @media (min-width: ${({ theme }) => theme.breakpoints.sm}) {
    min-width: 150px;
  }
`;

// ============================================================================
// BUTTON COMPONENTS
// ============================================================================

/**
 * AssetButton - Standard button for asset management actions
 */
export const AssetButton = styled.button`
  display: flex;
  align-items: center;
  justify-content: center;
  gap: ${({ theme }) => theme.spacing[2]};
  padding: ${({ theme }) => `${theme.spacing[2]} ${theme.spacing[3]}`};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  height: 40px;
  width: 100%;
  border-radius: ${({ theme }) => theme.borderRadius.base};
  cursor: pointer;
  transition: all ${({ theme }) => theme.transitions.base};
  
  background-color: ${({ theme, $variant = 'primary' }) => {
    switch ($variant) {
      case 'secondary': return theme.colors.secondary.main;
      case 'outline': return 'transparent';
      case 'danger': return theme.colors.status.error;
      default: return theme.colors.primary.main;
    }
  }};
  
  color: ${({ theme, $variant = 'primary' }) => {
    switch ($variant) {
      case 'outline': return theme.colors.primary.text;
      default: return theme.colors.primary.contrast;
    }
  }};
  
  border: ${({ theme, $variant }) => 
    $variant === 'outline' 
      ? `1px solid ${theme.colors.primary.main}`
      : 'none'
  };

  &:hover:not(:disabled) {
    background-color: ${({ theme, $variant = 'primary' }) => {
      switch ($variant) {
        case 'secondary': return theme.colors.secondary.light;
        case 'outline': return theme.colors.primary.main + '10';
        case 'danger': return theme.colors.status.error + 'dd';
        default: return theme.colors.primary.light;
      }
    }};
  }

  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
  
  @media (min-width: ${({ theme }) => theme.breakpoints.sm}) {
    width: auto;
  }
`;

/**
 * SubmitButton - Full-width submit button for forms
 */
export const SubmitButton = styled(AssetButton)`
  width: 100%;
  height: 44px;
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};

  @media (min-width: ${({ theme }) => theme.breakpoints.sm}) {
    width: 100%;
    height: 48px;
  }
`;

/**
 * TableActionButton - Smaller button for table row actions
 */
export const TableActionButton = styled(AssetButton)`
  height: 36px;
  padding: ${({ theme }) => `${theme.spacing[2]} ${theme.spacing[3]}`};
`;

// ============================================================================
// TABLE COMPONENTS
// ============================================================================

/**
 * ResponsiveTable - Table that converts to card layout on mobile
 */
export const ResponsiveTable = styled(Table)`
  width: 100%;
  
  @media (max-width: ${({ theme }) => theme.breakpoints.md}) {
    display: block;
    
    thead { display: none; }
    tbody { display: block; }

    tr {
      display: block;
      margin-bottom: ${({ theme }) => theme.spacing[3]};
      border: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
      border-radius: ${({ theme }) => theme.borderRadius.base};
      padding: ${({ theme }) => theme.spacing[3]};
    }

    td {
      display: block;
      text-align: left;
      padding: ${({ theme }) => theme.spacing[2]} 0;
      border: none;

      &:before {
        content: attr(data-label) ': ';
        font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
        color: ${({ theme }) => theme.colors.neutral.text.secondary};
      }

      &:last-child {
        margin-top: ${({ theme }) => theme.spacing[3]};
        padding-top: ${({ theme }) => theme.spacing[3]};
        border-top: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
        &:before { display: none; }
      }
    }
  }
`;

/**
 * TableContainer - Scrollable container for tables
 */
export const TableContainer = styled.div`
  overflow-x: auto;
  margin: 0 -${({ theme }) => theme.spacing[4]};
  padding: 0 ${({ theme }) => theme.spacing[4]};
`;

/**
 * TableActionButtons - Container for action buttons in table rows
 */
export const TableActionButtons = styled.div`
  display: flex;
  gap: ${({ theme }) => theme.spacing[2]};
  flex-direction: column;
  
  @media (min-width: ${({ theme }) => theme.breakpoints.sm}) {
    flex-direction: row;
  }
`;

/**
 * SortableHeader - Clickable table header for sorting
 */
export const SortableHeader = styled(Th)`
  cursor: pointer;
  user-select: none;
  
  &:hover {
    color: ${({ theme }) => theme.colors.primary.text};
  }
`;

/**
 * SortIcon - Icon indicator for sort direction
 */
export const SortIcon = styled.span`
  margin-left: ${({ theme }) => theme.spacing[1]};
  display: inline-flex;
  color: ${({ theme }) => theme.colors.primary.text};
`;

// ============================================================================
// MISC COMPONENTS
// ============================================================================
// Note: CountBadge is promoted to common/FormListLayout (re-exported above)

/**
 * AttributeSection - Section for attribute selector with border
 */
export const AttributeSection = styled.div`
  ${mixins.flexColumn};
  gap: ${({ theme }) => theme.spacing[3]};
  padding-top: ${({ theme }) => theme.spacing[4]};
  margin-top: ${({ theme }) => theme.spacing[4]};
  border-top: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
`;

// ============================================================================
// SECTION HEADER COMPONENTS (for LinesTab/AttributesTab style)
// ============================================================================

/**
 * AssetSectionHeader - Section header with icon and title
 */
export const AssetSectionHeader = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  margin-bottom: ${({ theme }) => theme.spacing[4]};
  padding-bottom: ${({ theme }) => theme.spacing[3]};
  border-bottom: 2px solid ${({ theme }) => theme.colors.primary.main};
`;

/**
 * AssetSectionTitle - Title for asset sections
 */
export const AssetSectionTitle = styled.h3`
  color: ${({ theme }) => theme.colors.primary.text};
  font-size: ${({ theme }) => theme.typography.fontSizes.lg};
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
  margin: 0;
`;

/**
 * ActionButtonsRow - Container for action buttons
 */
export const ActionButtonsRow = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.spacing[2]};
  margin-bottom: ${({ theme }) => theme.spacing[4]};
  
  @media (min-width: ${({ theme }) => theme.breakpoints.sm}) {
    flex-direction: row;
    gap: ${({ theme }) => theme.spacing[3]};
  }
`;
