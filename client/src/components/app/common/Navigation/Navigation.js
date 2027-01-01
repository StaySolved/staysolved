// client/src/components/app/common/Navigation/Navigation.js

import styled from 'styled-components';
import { Link } from 'react-router-dom';
import { mixins } from '../../../../styles/app/theme';

export const Navbar = styled.nav`
  background-color: ${({ theme }) => theme.colors.neutral.background.light};
  padding: ${({ theme }) => theme.spacing[4]} 0;
  border-bottom: 1px solid ${({ theme }) => theme.colors.neutral.border};
  box-shadow: ${({ theme }) => theme.shadows.sm};
`;

export const NavContent = styled.div`
  ${mixins.container};
  ${mixins.flexBetween};
`;

export const NavLink = styled(Link)`
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  text-decoration: none;
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  padding: ${({ theme }) => `${theme.spacing[2]} ${theme.spacing[3]}`};
  transition: color ${({ theme }) => theme.transitions.base};

  &:hover {
    color: ${({ theme }) => theme.colors.primary.text};
  }
`;

export const DropdownContainer = styled.div`
  position: relative;
  display: inline-block;
`;

export const DropdownContent = styled.div`
  display: none;
  position: absolute;
  top: 100%;
  left: 50%;
  transform: translateX(-50%);
  background-color: ${({ theme }) => theme.colors.neutral.background.light};
  min-width: 160px;
  box-shadow: ${({ theme }) => theme.shadows.md};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  z-index: ${({ theme }) => theme.zIndex.dropdown};

  ${DropdownContainer}:hover & {
    display: block;
  }
`;

export const DropdownLink = styled(NavLink)`
  display: block;
  padding: ${({ theme }) => `${theme.spacing[2]} ${theme.spacing[3]}`};

  &:hover {
    background-color: ${({ theme }) => theme.colors.neutral.background};
  }
`;

const Navigation = {
  Navbar,
  NavContent,
  NavLink,
  DropdownContainer,
  DropdownContent,
  DropdownLink
};

export default Navigation;