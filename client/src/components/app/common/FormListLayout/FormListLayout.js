// client/src/components/app/common/FormListLayout/FormListLayout.js
// Shared layout components for the list + sticky form two-column pattern.
// Used by: AssetManagement tabs, AssetTypeManager, and other CRUD pages.

import styled from 'styled-components';
import {
  CardWithBorder,
  CardHeader,
  CardTitle,
  ContentGrid,
  FilterBar
} from '..';
import Button from '../Button/Button';

// ============================================================================
// LAYOUT COMPONENTS
// ============================================================================

/**
 * FormListGrid - Two-column layout with a fixed-width form panel.
 * Extends common ContentGrid.
 *
 * @prop {string} $formWidth  - Width of the form column (default '400px')
 * @prop {'left'|'right'} $formPosition - Which side the form is on (default 'right')
 */
export const FormListGrid = styled(ContentGrid)`
  @media (min-width: ${({ theme }) => theme.breakpoints.lg}) {
    grid-template-columns: ${({ $formPosition = 'right', $formWidth = '400px' }) =>
      $formPosition === 'left' ? `${$formWidth} 1fr` : `1fr ${$formWidth}`};
    gap: ${({ theme }) => theme.spacing[6]};
  }
`;

/**
 * StickyFormCard - Card for the form side of FormListGrid.
 * Sticks to viewport on desktop, collapses naturally on mobile.
 */
export const StickyFormCard = styled(CardWithBorder)`
  height: fit-content;
  padding: 0;

  &:hover {
    border-color: ${({ theme }) => theme.colors.neutral.border.light};
    box-shadow: ${({ theme }) => theme.shadows.sm};
  }

  @media (min-width: ${({ theme }) => theme.breakpoints.lg}) {
    position: sticky;
    top: ${({ theme }) => theme.spacing[4]};
  }
`;

/**
 * ListCard - Card for the list/table side of FormListGrid.
 * No padding so list items can span full width.
 */
export const ListCard = styled(CardWithBorder)`
  padding: 0;
  overflow: hidden;

  &:hover {
    border-color: ${({ theme }) => theme.colors.neutral.border.light};
    box-shadow: ${({ theme }) => theme.shadows.sm};
  }
`;

// ============================================================================
// LIST CARD HEADER
// ============================================================================

/**
 * ListCardHeader - Header bar for ListCard with background tint.
 */
export const ListCardHeader = styled(CardHeader)`
  padding: ${({ theme }) => theme.spacing[4]};
  border-bottom: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
  background-color: ${({ theme }) => theme.colors.neutral.background.main};
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: ${({ theme }) => theme.spacing[3]};
  margin-bottom: 0;
`;

/**
 * ListCardTitle - Title that sits inside ListCardHeader.
 */
export const ListCardTitle = styled(CardTitle)`
  flex: 1;
  margin-bottom: 0;
  gap: ${({ theme }) => theme.spacing[2]};
`;

/**
 * CountBadge - Inline secondary text showing counts (e.g. "(12 total)").
 */
export const CountBadge = styled.span`
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  font-weight: ${({ theme }) => theme.typography.fontWeights.normal};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  margin-left: ${({ theme }) => theme.spacing[2]};
`;

// ============================================================================
// FORM CARD HEADER
// ============================================================================

/**
 * FormHeader - Header row for the form card with title and close button.
 */
export const FormHeader = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: ${({ theme }) => theme.spacing[4]};
  border-bottom: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
`;

/**
 * FormTitle - Title inside FormHeader.
 */
export const FormTitle = styled(CardTitle)`
  margin-bottom: 0;
  gap: ${({ theme }) => theme.spacing[2]};
`;

/**
 * FormContent - Padded content area below FormHeader.
 */
export const FormContent = styled.div`
  padding: ${({ theme }) => theme.spacing[4]};
`;

/**
 * FormCloseButton - Accessible close/cancel button for forms.
 */
export const FormCloseButton = styled.button`
  background: none;
  border: none;
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  cursor: pointer;
  padding: ${({ theme }) => theme.spacing[1]};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  display: flex;
  align-items: center;
  justify-content: center;
  transition: all ${({ theme }) => theme.transitions.base};

  &:hover {
    color: ${({ theme }) => theme.colors.neutral.text.primary};
    background-color: ${({ theme }) => theme.colors.neutral.background.hover};
  }

  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
`;

// ============================================================================
// CONTROLS
// ============================================================================

/**
 * ControlsBar - Bar for search/filter controls, sits below ListCardHeader.
 * Extends FilterBar for inherited flex-wrap behavior.
 */
export const ControlsBar = styled(FilterBar)`
  padding: ${({ theme }) => theme.spacing[4]};
  background-color: ${({ theme }) => theme.colors.neutral.background.main};
  border-bottom: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
  margin: 0;
  border-radius: 0;
  box-shadow: none;
`;

// ============================================================================
// BUTTONS
// ============================================================================

/**
 * SubmitButton - Full-width form submission button.
 */
export const SubmitButton = styled(Button)`
  width: 100%;
  height: 44px;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: ${({ theme }) => theme.spacing[2]};
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
`;
