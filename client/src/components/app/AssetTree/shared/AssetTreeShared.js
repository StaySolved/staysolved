// client/src/components/app/AssetTree/shared/AssetTreeShared.js
// Shared styled components for the Asset Tree module

import styled, { css } from 'styled-components';
import { mixins } from '../../../../styles/app/theme';
import { ModalContent, FormActions } from '../../common';

/**
 * TypeIconBox — coloured icon container used in tree nodes, type lists,
 * and detail panels.
 *
 * @prop {number}  [$size=24]  — width/height in px
 * @prop {string}  [$color]    — hex colour for tinted background & icon
 */
export const TypeIconBox = styled.div`
  width: ${({ $size }) => $size || 24}px;
  height: ${({ $size }) => $size || 24}px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: ${({ theme }) => theme.borderRadius.base};
  background: ${({ $color, theme }) => $color ? `${$color}15` : theme.colors.neutral.background.dark};
  color: ${({ $color, theme }) => $color || theme.colors.neutral.text.secondary};
  flex-shrink: 0;
`;

/**
 * SmallIconButton — borderless icon button for inline actions
 * (tree-node actions, document row buttons, header toolbar buttons, etc.).
 *
 * @prop {number}  [$size=28]  — width/height in px
 * @prop {boolean} [$danger]   — red hover colour
 */
export const SmallIconButton = styled.button`
  display: flex;
  align-items: center;
  justify-content: center;
  width: ${({ $size }) => $size || 28}px;
  height: ${({ $size }) => $size || 28}px;
  border: none;
  border-radius: ${({ theme }) => theme.borderRadius.base};
  background: transparent;
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  cursor: pointer;
  transition: all ${({ theme }) => theme.transitions.base};

  &:hover {
    background: ${({ theme, $danger }) =>
      $danger ? theme.colors.status.error + '15' : theme.colors.neutral.background.hover};
    color: ${({ theme, $danger }) =>
      $danger ? theme.colors.status.error : theme.colors.primary.text};
  }

  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
`;

// ─── Modal Primitives (shared between MoveAssetModal & LinkAssetModal) ────────

export const NarrowModalContent = styled(ModalContent)`
  max-width: 540px;
`;

export const ModalDescription = styled.p`
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  margin-bottom: ${({ theme }) => theme.spacing[3]};
`;

export const ModalSearchWrapper = styled.div`
  position: relative;
  margin-bottom: ${({ theme }) => theme.spacing[3]};
`;

export const ModalSearchInput = styled.input`
  width: 100%;
  padding: ${({ theme }) => `${theme.spacing[2]} ${theme.spacing[3]} ${theme.spacing[2]} ${theme.spacing[8]}`};
  border: 1px solid ${({ theme }) => theme.colors.neutral.border};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  background-color: ${({ theme }) => theme.colors.neutral.background.light};
  transition: border-color ${({ theme }) => theme.transitions.base};

  &::placeholder {
    color: ${({ theme }) => theme.colors.neutral.text.tertiary};
  }

  &:focus {
    outline: none;
    border-color: ${({ theme }) => theme.colors.primary.main};
    box-shadow: 0 0 0 2px ${({ theme }) => theme.colors.primary.main}20;
  }
`;

export const ModalSearchIcon = styled.div`
  position: absolute;
  left: ${({ theme }) => theme.spacing[2.5]};
  top: 50%;
  transform: translateY(-50%);
  color: ${({ theme }) => theme.colors.neutral.text.tertiary};
  display: flex;
  align-items: center;
`;

export const ModalNodeList = styled.div`
  ${mixins.flexColumn};
  max-height: 400px;
  overflow-y: auto;
  border: 1px solid ${({ theme }) => theme.colors.neutral.border};
  border-radius: ${({ theme }) => theme.borderRadius.base};
`;

export const ModalNodeItem = styled.button`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  width: 100%;
  padding: ${({ theme }) => `${theme.spacing[2.5]} ${theme.spacing[3]}`};
  padding-left: ${({ $depth, theme }) =>
    $depth !== undefined
      ? `calc(${theme.spacing[3]} + ${$depth * 20}px)`
      : theme.spacing[8]};
  border: none;
  border-bottom: 1px solid ${({ theme }) => theme.colors.neutral.border.light || theme.colors.neutral.border};
  background-color: ${({ $isSelected, theme }) =>
    $isSelected ? theme.colors.primary.main + '12' : theme.colors.neutral.background.light};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  text-align: left;
  cursor: pointer;
  transition: all ${({ theme }) => theme.transitions.base};

  &:last-child { border-bottom: none; }

  &:hover:not(:disabled) {
    background-color: ${({ $isSelected, theme }) =>
      $isSelected ? theme.colors.primary.main + '18' : theme.colors.neutral.background.main || theme.colors.neutral.background};
  }

  ${({ $isSelected, theme }) => $isSelected && css`
    font-weight: ${theme.typography.fontWeights.medium};
    color: ${theme.colors.primary.text};
    border-left: 3px solid ${theme.colors.primary.main};
  `}

  ${({ $isDisabled, theme }) => $isDisabled && css`
    opacity: 0.4;
    cursor: not-allowed;
    background-color: ${theme.colors.neutral.background.main || theme.colors.neutral.background};
  `}
`;

export const ModalNodeIcon = styled.div`
  display: flex;
  align-items: center;
  color: ${({ $color, $isSelected, theme }) =>
    $isSelected ? theme.colors.primary.text : ($color || theme.colors.neutral.text.secondary)};
  flex-shrink: 0;
`;

export const ModalNodeName = styled.span`
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`;

export const ModalNodeBadge = styled.span`
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  color: ${({ theme }) => theme.colors.neutral.text.tertiary};
  font-style: italic;
  flex-shrink: 0;
`;

export const ModalFormActions = styled(FormActions)`
  padding-top: ${({ theme }) => theme.spacing[4]};
  border-top: 1px solid ${({ theme }) => theme.colors.neutral.border};
`;
