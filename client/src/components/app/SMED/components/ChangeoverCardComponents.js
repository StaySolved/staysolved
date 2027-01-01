// client/src/components/app/SMED/components/ChangeoverCardComponents.js
// Shared styled components for changeover cards
// Used by: ChangeoverList.js, ChangeoverDashboard.js

import styled from 'styled-components';

/**
 * ChangeoverCard - Main card wrapper with border, shadow, and hover effect
 * Props: $clickable (adds cursor pointer)
 */
export const ChangeoverCard = styled.div`
  background: ${({ theme }) => theme.colors.neutral.background.light};
  border: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
  border-radius: ${({ theme }) => theme.borderRadius.md};
  overflow: hidden;
  transition: all ${({ theme }) => theme.transitions.base};
  box-shadow: ${({ theme }) => theme.shadows.sm};
  cursor: ${({ $clickable }) => $clickable ? 'pointer' : 'default'};
  
  &:hover {
    box-shadow: ${({ theme }) => theme.shadows.md};
    transform: translateY(-2px);
  }
  
  & + & {
    margin-top: ${({ theme }) => theme.spacing[3]};
  }
`;

/**
 * ChangeoverCardBody - Card body content wrapper with padding
 */
export const ChangeoverCardBody = styled.div`
  padding: ${({ theme }) => theme.spacing[3]};
`;

/**
 * LineName - Prominent line name display with bottom border
 */
export const LineName = styled.div`
  font-size: ${({ theme }) => theme.typography.fontSizes.lg};
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
  color: ${({ theme }) => theme.colors.primary.text};
  margin-bottom: ${({ theme }) => theme.spacing[3]};
  padding-bottom: ${({ theme }) => theme.spacing[3]};
  border-bottom: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
`;

/**
 * TransitionSection - Bordered wrapper for FROM → TO transition display
 */
export const TransitionSection = styled.div`
  padding: ${({ theme }) => theme.spacing[3]};
  background-color: ${({ theme }) => theme.colors.neutral.background.light};
  border: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
  border-radius: ${({ theme }) => theme.borderRadius.base};
`;

/**
 * ProgressSection - Progress bar section with top border separator
 */
export const ProgressSection = styled.div`
  margin-top: ${({ theme }) => theme.spacing[3]};
  padding-top: ${({ theme }) => theme.spacing[3]};
  border-top: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
`;

/**
 * ProgressLabel - Label row for progress bar (label on left, count on right)
 */
export const ProgressLabel = styled.div`
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  margin-bottom: ${({ theme }) => theme.spacing[1]};
  display: flex;
  justify-content: space-between;
`;

/**
 * CardActions - Action buttons container with top border separator
 */
export const CardActions = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: ${({ theme }) => theme.spacing[2]};
  margin-top: ${({ theme }) => theme.spacing[3]};
  padding-top: ${({ theme }) => theme.spacing[3]};
  border-top: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
`;
