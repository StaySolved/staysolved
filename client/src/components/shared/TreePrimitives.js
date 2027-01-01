// client/src/components/shared/TreePrimitives.js
// Shared styled components for tree views
// The expand arrow of a tree's row (the plant's tree, the pickers that show it)

import styled, { css } from 'styled-components';

export const ExpandIcon = styled.div`
  display: flex;
  align-items: center;
  justify-content: center;
  width: ${({ $size = 20 }) => $size}px;
  height: ${({ $size = 20 }) => $size}px;
  flex-shrink: 0;
  cursor: pointer;
  color: ${({ theme }) => theme.colors.neutral.text.tertiary};
  transition: transform ${({ theme }) => theme.transitions.base};

  ${({ $isExpanded }) => $isExpanded && css`
    transform: rotate(90deg);
  `}

  ${({ $isEmpty }) => $isEmpty && css`
    opacity: 0;
    pointer-events: none;
  `}
`;

// ─── Node content row (flex container for icon + label + meta) ───────────────
