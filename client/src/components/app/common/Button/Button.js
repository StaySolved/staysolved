// client/src/components/app/common/Button/Button.js

import styled from 'styled-components';
import { mixins } from '../../../../styles/app/theme';

export const Button = styled.button`
  &:focus-visible {
    ${mixins.focusRing}
  }

  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: ${({ theme }) => theme.spacing[2]};
  background-color: ${({ theme, $variant, $active }) => {
    switch ($variant) {
      case 'secondary': return theme.colors.secondary.main;
      case 'outline':
      case 'ghost':
      case 'dashed': return 'transparent';
      case 'danger': return theme.colors.status.error;
      case 'success': return theme.colors.status.success;
      case 'warning': return theme.colors.status.warning;
      case 'sort': return $active ? theme.colors.primary.main : theme.colors.neutral.background.light;
      default: return theme.colors.primary.main;
    }
  }};
  color: ${({ theme, $variant, $active }) => {
    switch ($variant) {
      case 'outline':
      case 'ghost':
      case 'dashed': return theme.colors.primary.text;
      case 'warning': return theme.colors.status.onWarning;
      case 'sort': return $active ? theme.colors.neutral.white : theme.colors.neutral.text.primary;
      default: return theme.colors.primary.contrast;
    }
  }};
  border: ${({ theme, $variant }) =>
    $variant === 'outline'
      ? `1px solid ${theme.colors.primary.main}`
      : $variant === 'dashed'
      ? `1px dashed ${theme.colors.neutral.border.main}`
      : $variant === 'ghost'
      ? `1px solid transparent`
      : $variant === 'sort'
      ? `1px solid ${theme.colors.neutral.border.main}`
      : 'none'};
  padding: ${({ theme, $size }) =>
    $size === 'sm'
      ? `${theme.spacing[1]} ${theme.spacing[2]}`
      : `${theme.spacing[2]} ${theme.spacing[4]}`};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  font-size: ${({ theme, $size }) =>
    $size === 'sm'
      ? theme.typography.fontSizes.sm
      : theme.typography.fontSizes.base};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  cursor: pointer;
  transition: all ${({ theme }) => theme.transitions.base};

  &:hover {
    background-color: ${({ theme, $variant, $active }) => {
      switch ($variant) {
        case 'secondary': return theme.colors.secondary.light;
        case 'outline': return theme.colors.primary.main + '10';
        case 'dashed': return theme.colors.primary.main + '08';
        case 'ghost': return theme.colors.neutral.background;
        case 'danger': return theme.colors.status.error + 'dd';
        case 'success': return theme.colors.status.success + 'dd';
        case 'warning': return theme.colors.status.warning + 'dd';
        case 'sort': return $active ? theme.colors.primary.dark : theme.colors.neutral.background.main;
        default: return theme.colors.primary.light;
      }
    }};
    ${({ theme, $variant }) => $variant === 'dashed' && `
      border-color: ${theme.colors.primary.main};
    `}
  }

  &:disabled {
    background-color: ${({ theme }) => theme.colors.neutral.fill.disabled};
    cursor: not-allowed;
    opacity: 0.6;
  }
`;

/** A button that reads as a link inside text or a table cell (opens a window, not a page) */
export const TextLinkButton = styled.button`
  display: inline-flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  color: ${({ theme }) => theme.colors.primary.text};
  text-decoration: underline;
  text-align: left;

  &:focus-visible {
    ${mixins.focusRing}
  }
`;

export const LogoutButton = styled(Button)`
  background-color: ${({ theme }) => theme.colors.secondary.main};
  
  &:hover {
    background-color: ${({ theme }) => theme.colors.secondary.light};
  }
`;

// 44px tall: Submit Problem, Resolve and the like are tapped with gloves
export const ActionButton = styled(Button)`
  display: inline-flex;
  align-items: center;
  min-height: 44px;
  gap: ${({ theme }) => theme.spacing[1]};
  padding: ${({ theme }) => `${theme.spacing[1]} ${theme.spacing[2]}`};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  flex: ${({ flex = 'none' }) => flex};
  background-color: ${({ theme, $status }) => {
    switch ($status) {
      case 'in_progress': return theme.colors.status.warning;
      case 'resolved': return theme.colors.status.success;
      default: return theme.colors.primary.main;
    }
  }};

  &:hover {
    background-color: ${({ theme, $status }) => {
      switch ($status) {
        case 'in_progress': return theme.colors.status.warning + 'dd';
        case 'resolved': return theme.colors.status.success + 'dd';
        default: return theme.colors.primary.light;
      }
    }};
  }

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    justify-content: center;
    width: 100%;
  }
`;

export const DangerButton = styled(Button)`
  background-color: ${({ theme }) => theme.colors.status.error};
  
  &:hover:not(:disabled) {
    background-color: ${({ theme }) => theme.colors.status.error}dd;
  }
`;

export const WarningButton = styled(Button)`
  background-color: ${({ theme }) => theme.colors.status.warning};
  color: ${({ theme }) => theme.colors.status.onWarning};
  
  &:hover:not(:disabled) {
    background-color: ${({ theme }) => theme.colors.status.warning}dd;
  }
`;

export const SuccessButton = styled(Button)`
  background-color: ${({ theme }) => theme.colors.status.success};
  
  &:hover:not(:disabled) {
    background-color: ${({ theme }) => theme.colors.status.success}dd;
  }
`;



// An icon alone has no name: its title doubles as the name screen readers read (a title
// alone isn't announced reliably and can't be reached on touch).
export const IconActionButton = styled.button.attrs(props => ({
  'aria-label': props['aria-label'] || props.title
}))`
  display: flex;
  align-items: center;
  justify-content: center;
  width: ${({ $size }) => $size === 'sm' ? '24px' : '32px'};
  height: ${({ $size }) => $size === 'sm' ? '24px' : '32px'};
  padding: 0;
  border: none;
  border-radius: ${({ theme }) => theme.borderRadius.base};
  background: none;
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  cursor: pointer;
  transition: all ${({ theme }) => theme.transitions.base};

  &:hover:not(:disabled) {
    background-color: ${({ theme, $variant }) =>
      $variant === 'danger'
        ? theme.colors.status.error + '15'
        : theme.colors.neutral.background.dark};
    color: ${({ theme, $variant }) =>
      $variant === 'danger'
        ? theme.colors.status.error
        : theme.colors.primary.text};
  }

  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
`;

export const ToggleChip = styled.button`
  display: inline-flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[1]};
  padding: ${({ theme }) => `${theme.spacing[1]} ${theme.spacing[3]}`};
  border-radius: ${({ theme }) => theme.borderRadius.full};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  cursor: pointer;
  transition: all ${({ theme }) => theme.transitions.fast};
  background: ${({ $active, $color, theme }) =>
    $active
      ? ($color || theme.colors.primary.main)
      : 'transparent'};
  color: ${({ $active, $color, theme }) =>
    $active
      ? '#fff'
      : ($color || theme.colors.primary.text)};
  border: 1.5px solid ${({ $color, theme }) =>
    $color || theme.colors.primary.main};

  &:hover {
    background: ${({ $active, $color, theme }) => {
      const c = $color || theme.colors.primary.main;
      return $active ? c : `${c}15`;
    }};
  }

  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
`;

export const PaginationButton = styled.button`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  border-radius: ${({ theme }) => theme.borderRadius.base};
  background-color: ${({ theme, $active }) =>
    $active
      ? theme.colors.primary.main
      : theme.colors.neutral.background.light};
  color: ${({ theme, $active }) =>
    $active
      ? theme.colors.primary.contrast
      : theme.colors.neutral.text.primary};
  border: 1px solid ${({ theme, $active }) =>
    $active
      ? theme.colors.primary.main
      : theme.colors.neutral.border.main};
  cursor: pointer;
  transition: all ${({ theme }) => theme.transitions.base};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};

  &:hover:not(:disabled) {
    background-color: ${({ theme, $active }) =>
      $active
        ? theme.colors.primary.dark
        : theme.colors.neutral.background.main};
  }

  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
`;

export default Button;