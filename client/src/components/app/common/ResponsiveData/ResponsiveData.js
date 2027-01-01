// client/src/components/app/common/ResponsiveData/ResponsiveData.js
// Responsive table/mobile cards pattern components
// Use these for data that needs table display on desktop and card display on mobile

import styled, { css } from 'styled-components';
import { Td, Th } from '../Table/Table';

// =============================================================================
// STATUS COLOR CONSTANTS
// =============================================================================

/**
 * Status colors matching LineCard.js for consistency across the app
 * These are the authoritative colors for issue statuses
 */
const STATUS_COLORS = {
  // Error/Open states - Red
  open: '#dc3545',
  error: '#dc3545',
  failed: '#dc3545',
  
  // Warning/In Progress states - Amber
  in_progress: '#ffb100',
  warning: '#ffb100',
  pending: '#ffb100',
  paused: '#ffb100',
  
  // Deferred/Long-term states - Blue (matches LineCard exactly)
  long_term_action: '#3b82f6',
  deferred: '#3b82f6',
  planned: '#3b82f6',
  scheduled: '#3b82f6',
  
  // Success/Resolved states - Green
  resolved: '#00d084',
  success: '#00d084',
  completed: '#00d084',
  
  // Info states
  info: '#0dcaf0'
};

/**
 * Get status color based on status string
 * Matches colors used in LineCard.js for consistency
 */
const getStatusColor = (status, theme) => {
  if (!status) return theme.colors.neutral.border.main;
  
  // Normalize status: lowercase and replace spaces with underscores
  const normalizedStatus = status.toLowerCase().replace(/ /g, '_');
  
  // Return matching color or default to neutral border
  return STATUS_COLORS[normalizedStatus] || theme.colors.neutral.border.main;
};

// =============================================================================
// RESPONSIVE TABLE CONTAINER
// =============================================================================

/**
 * ResponsiveTableContainer - Table wrapper that hides on mobile
 * Shows table on tablet+ (md breakpoint), hidden on mobile
 * Props: $breakpoint (default: 'md') - breakpoint at which to show table
 */
export const ResponsiveTableContainer = styled.div`
  width: 100%;
  overflow-x: auto;
  -webkit-overflow-scrolling: touch;
  border-radius: ${({ theme }) => theme.borderRadius.base};
  border: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
  
  display: none;
  
  @media (min-width: ${({ theme, $breakpoint = 'md' }) => theme.breakpoints[$breakpoint]}) {
    display: block;
  }
`;

// =============================================================================
// MOBILE CARDS LIST
// =============================================================================

/**
 * MobileCardsList - Cards container that shows on mobile, hides on desktop
 * Props: 
 *   $breakpoint (default: 'md') - breakpoint at which to hide cards
 *   $gap (default: 3) - gap between cards (theme spacing key)
 */
export const MobileCardsList = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme, $gap = 3 }) => theme.spacing[$gap]};
  
  @media (min-width: ${({ theme, $breakpoint = 'md' }) => theme.breakpoints[$breakpoint]}) {
    display: none;
  }
`;

// =============================================================================
// STATUS CARD
// =============================================================================

/**
 * StatusCard - Card with left border status indicator
 * Props: 
 *   $status - Status string (e.g., 'resolved', 'in_progress', 'open', 'long_term_action')
 *   $statusColor - Custom color override (optional)
 *   $clickable - Adds hover effects for clickable cards
 */
export const StatusCard = styled.div`
  background: ${({ theme }) => theme.colors.neutral.background.light};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  box-shadow: ${({ theme }) => theme.shadows.sm};
  border: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
  padding: ${({ theme }) => theme.spacing[3]};
  border-left: 4px solid ${({ $status, $statusColor, theme }) => 
    $statusColor || getStatusColor($status, theme)
  };
  
  ${({ $clickable }) => $clickable && css`
    cursor: pointer;
    transition: all ${({ theme }) => theme.transitions.base};
    
    &:hover {
      box-shadow: ${({ theme }) => theme.shadows.md};
      transform: translateY(-1px);
    }
  `}
`;

/**
 * StatusCardHeader - Header row for status cards
 * Displays title on left, badge/status on right
 * Props:
 *   $clickable - Adds cursor pointer and flex alignment for expand icon
 */
export const StatusCardHeader = styled.div`
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: ${({ theme }) => theme.spacing[2]};
  gap: ${({ theme }) => theme.spacing[2]};
  
  ${({ $clickable }) => $clickable && css`
    cursor: pointer;
  `}
`;

/**
 * StatusCardTitle - Bold title text for card header
 */
export const StatusCardTitle = styled.div`
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
`;

/**
 * StatusCardDetail - Individual detail row in a card
 * Props: $noMargin - removes bottom margin for last item
 */
export const StatusCardDetail = styled.div`
  margin-bottom: ${({ theme, $noMargin }) => $noMargin ? 0 : theme.spacing[2]};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  line-height: 1.4;
  
  &:last-child {
    margin-bottom: 0;
  }
`;

/**
 * StatusCardLabel - Label portion of a detail row
 */
export const StatusCardLabel = styled.span`
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  margin-right: ${({ theme }) => theme.spacing[2]};
`;

/**
 * StatusCardExpandIcon - Chevron icon for expandable cards
 * Props: $isExpanded - rotates icon when expanded
 */
export const StatusCardExpandIcon = styled.span`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: ${({ theme }) => theme.colors.neutral.text.hint};
  transition: transform 0.2s ease;
  transform: ${({ $isExpanded }) => $isExpanded ? 'rotate(180deg)' : 'rotate(0deg)'};
  margin-left: ${({ theme }) => theme.spacing[2]};
`;

/**
 * StatusCardExpandableContent - Container for expandable content
 * Props: $isExpanded - controls visibility
 */
export const StatusCardExpandableContent = styled.div`
  overflow: hidden;
  max-height: ${({ $isExpanded }) => $isExpanded ? '500px' : '0'};
  opacity: ${({ $isExpanded }) => $isExpanded ? '1' : '0'};
  transition: max-height 0.3s ease-out, opacity 0.2s ease-out;
  margin-top: ${({ $isExpanded, theme }) => $isExpanded ? theme.spacing[2] : '0'};
  padding-top: ${({ $isExpanded, theme }) => $isExpanded ? theme.spacing[2] : '0'};
  border-top: ${({ $isExpanded, theme }) => $isExpanded ? `1px dashed ${theme.colors.neutral.border.light}` : 'none'};
`;

/**
 * StatusCardExpandedList - Styled list for expanded items
 */
export const StatusCardExpandedList = styled.ul`
  list-style: none;
  padding: 0;
  margin: 0;
`;

/**
 * StatusCardExpandedListItem - Individual item in expanded list
 */
export const StatusCardExpandedListItem = styled.li`
  padding: ${({ theme }) => theme.spacing[2]} 0;
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  border-bottom: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
  
  &:last-child {
    border-bottom: none;
    padding-bottom: 0;
  }
  
  &:first-child {
    padding-top: 0;
  }
`;

// =============================================================================
// TABLE CELL EXTENSIONS
// =============================================================================

/**
 * StatusIndicatorCell - Table cell with status color background
 * Use as first column to show row status visually
 * Props: 
 *   $status - Status string (e.g., 'resolved', 'in_progress', 'open', 'long_term_action')
 *   $statusColor - Custom color override (optional)
 */
export const StatusIndicatorCell = styled.td`
  width: 4px;
  padding: 0 !important;
  background-color: ${({ $status, $statusColor, theme }) => 
    $statusColor || getStatusColor($status, theme)
  };
`;

/**
 * StatusTh - Minimal width header for status indicator column
 */
export const StatusTh = styled(Th)`
  width: 4px;
  padding: 0;
`;

/**
 * BoldTd - Table cell with bold/semibold text
 * Use for emphasis on important columns like names
 */
export const BoldTd = styled(Td)`
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
`;

/**
 * EmptyTableCell - Centered, styled cell for empty table state
 * Props: colSpan - number of columns to span
 */
export const EmptyTableCell = styled(Td)`
  text-align: center;
  padding: ${({ theme }) => theme.spacing[6]};
  font-style: italic;
  color: ${({ theme }) => theme.colors.neutral.text.hint};
`;

/**
 * CenteredTd - Center-aligned table cell
 */
export const CenteredTd = styled(Td)`
  text-align: center;
`;

/**
 * NumericTd - Right-aligned table cell for numbers
 */
export const NumericTd = styled(Td)`
  text-align: right;
  font-variant-numeric: tabular-nums;
`;

// =============================================================================
// EXPORTS
// =============================================================================

const ResponsiveDataComponents = {
  // Table/Mobile toggle
  ResponsiveTableContainer,
  MobileCardsList,
  // Status card
  StatusCard,
  StatusCardHeader,
  StatusCardTitle,
  StatusCardDetail,
  StatusCardLabel,
  // Expandable card components
  StatusCardExpandIcon,
  StatusCardExpandableContent,
  StatusCardExpandedList,
  StatusCardExpandedListItem,
  // Table extensions
  StatusIndicatorCell,
  StatusTh,
  BoldTd,
  EmptyTableCell,
  CenteredTd,
  NumericTd
};

export default ResponsiveDataComponents;
