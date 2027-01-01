// client/src/components/app/common/Layout/Layout.js

import styled from 'styled-components';
import { mixins } from '../../../../styles/app/theme';

export const PageContainer = styled.div`
  font-family: ${({ theme }) => theme.typography.fontFamily.body};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  background-color: ${({ theme }) => theme.colors.neutral.background.main};
  flex: 1;
  width: 100%;
  max-width: 100%;
  overflow-x: hidden;
  overflow-y: auto;
  position: relative;
  display: flex;
  flex-direction: column;
`;

// The skip link's target (App.js): focusable so the jump lands here
export const Content = styled.main.attrs({ id: 'main-content', tabIndex: -1 })`
  ${mixins.container};
  padding-top: ${({ theme }) => theme.spacing[3]};
  padding-bottom: ${({ theme }) => theme.spacing[3]};
  width: 100%;         
  max-width: 100%;      
  margin: 0 auto;      
  overflow-x: hidden;
  flex: 1;
  display: flex;
  flex-direction: column;
  min-height: 0;
  
  @media (min-width: ${({ theme }) => theme.breakpoints.sm}) {
    padding-top: ${({ theme }) => theme.spacing[4]};
    padding-bottom: ${({ theme }) => theme.spacing[4]};
  }
`;

export const Section = styled.section`
  margin-bottom: ${({ theme }) => theme.spacing[6]};
`;

export const Form = styled.form`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.spacing[4]};
  max-width: 600px;
  margin: 0 auto;
`;

export const List = styled.ul`
  list-style-type: none;
  padding: 0;
  margin: 0;
`;

export const ListItem = styled.li`
  padding: ${({ theme }) => theme.spacing[3]};
  border-bottom: 1px solid ${({ theme }) => theme.colors.neutral.border};
  ${mixins.flexBetween};
`;

export const StatusItem = styled(ListItem)`
  background-color: ${({ theme, $hasOpenIssues, $hasInProgressIssues }) => {
    if ($hasOpenIssues) return theme.colors.status.error;
    if ($hasInProgressIssues) return theme.colors.status.warning;
    return theme.colors.status.success;
  }};
  color: ${({ theme }) => theme.colors.neutral.white};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  margin-bottom: ${({ theme }) => theme.spacing[2]};
  cursor: pointer;
  transition: opacity ${({ theme }) => theme.transitions.base};

  &:hover {
    opacity: 0.9;
  }
`;

const Layout = {
  PageContainer,
  Content,
  Section,
  Form,
  List,
  ListItem,
  StatusItem
};

export default Layout;