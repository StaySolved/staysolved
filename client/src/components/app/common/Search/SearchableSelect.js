// client/src/components/app/common/Search/SearchableSelect.js

import styled from 'styled-components';
import { mixins } from '../../../../styles/app/theme';

export const SearchableSelect = styled.div`
  position: relative;
  width: 100%;
`;

export const SearchInput = styled.input`
  width: 100%;
  padding: ${({ theme }) => theme.spacing[3]};
  border: 1px solid ${({ theme }) => theme.colors.neutral.border.main};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  font-size: ${({ theme }) => theme.typography.fontSizes.base};
  background-color: ${({ theme }) => theme.colors.neutral.background.light};
  padding-right: ${({ theme }) => theme.spacing[10]};
  transition: border-color ${({ theme }) => theme.transitions.base};

  &:focus {
    ${mixins.fieldFocusRing}
  }

  &:disabled {
    background-color: ${({ theme }) => theme.colors.neutral.background.main};
    cursor: not-allowed;
  }
`;

export const SearchIcon = styled.div`
  position: absolute;
  right: ${({ theme }) => theme.spacing[3]};
  top: 50%;
  transform: translateY(-50%);
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  pointer-events: none;
`;

export const DropdownList = styled.ul`
  position: absolute;
  top: 100%;
  left: 0;
  right: 0;
  z-index: ${({ theme }) => theme.zIndex.dropdown};
  margin-top: ${({ theme }) => theme.spacing[1]};
  background-color: ${({ theme }) => theme.colors.neutral.background.light};
  border: 1px solid ${({ theme }) => theme.colors.neutral.border.main};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  box-shadow: ${({ theme }) => theme.shadows.md};
  max-height: 300px;
  overflow-y: auto;
  margin: 0;
  padding: 0;
  list-style: none;
`;

export const DropdownItem = styled.li`
  padding: ${({ theme }) => theme.spacing[2]} ${({ theme }) => theme.spacing[3]};
  cursor: pointer;
  transition: background-color ${({ theme }) => theme.transitions.base};
  border-bottom: 1px solid ${({ theme }) => theme.colors.neutral.background.main};

  &:hover {
    background-color: ${({ theme }) => theme.colors.neutral.background.main};
  }

  /* The chosen one */
  &[aria-selected='true'] {
    background-color: ${({ theme }) => theme.colors.primary.main}15;
  }

  /* Highlighted from the keyboard (useCombobox) */
  ${({ $active, theme }) => $active && `
    background-color: ${theme.colors.neutral.background.main};
    box-shadow: inset 3px 0 0 ${theme.colors.secondary.main};
  `}

  &:last-child {
    border-bottom: none;
  }
`;

export default SearchableSelect;
