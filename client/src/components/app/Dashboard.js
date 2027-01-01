// client/src/components/app/Dashboard.js

import React from 'react';
import styled from 'styled-components';
import PropTypes from 'prop-types';
import { useTranslation } from 'react-i18next';
import LineDashboard from './LineDashboard';
import MyReportsStrip from './LineDashboard/components/MyReportsStrip';
import { useDashboardData, usePlantTerms } from '../../hooks';
import { 
  PageContainer, 
  Content, 
  ErrorMessage,
  DashboardContainer,
  MainContent,
  DashboardSection,
  LoadingContainer,
  MessageBanner,
  ConnectionStatus,
  VisuallyHidden
} from './common';

// The board uses the whole screen: a shift office monitor or a wall screen shows bigger
// cards, not a 1200px strip with empty space beside it
const BoardContent = styled(Content)`
  @media (min-width: ${({ theme }) => theme.breakpoints.sm}) {
    max-width: 2400px;
  }
`;

/**
 * Standard Dashboard Component
 * 
 * Provides the normal desktop/laptop dashboard layout with full functionality.
 * Uses the shared useDashboardData hook for data management.
 */
function Dashboard({ user, setUser }) {
  const terms = usePlantTerms();
  const { t } = useTranslation('issues');
  const {
    lines,
    message,
    error,
    isLoading,
    permissions,
    getConnectionStatus
  } = useDashboardData(user);

  return (
    <PageContainer>
      <BoardContent>
        {/* The board's heading, for screen readers and the tab title */}
        <VisuallyHidden as="h1">{t('nav:menu.mainDashboard')}</VisuallyHidden>
        <DashboardContainer>
          {message && <MessageBanner>{message}</MessageBanner>}
          {/* What happened to the problems this person reported, until they close it */}
          <MyReportsStrip user={user} />

          <MainContent>
            <DashboardSection>
              <ConnectionStatus status={getConnectionStatus()} />

              {error && <ErrorMessage>{error}</ErrorMessage>}
              
              {isLoading ? (
                <LoadingContainer>{t('board.loadingLines', { lines: terms.lower.lines })}</LoadingContainer>
              ) : (
                <LineDashboard
                  lines={lines}
                  canManage={permissions.canManageLines}
                  user={user}
                  getConnectionStatus={getConnectionStatus}
                />
              )}
            </DashboardSection>
          </MainContent>
        </DashboardContainer>
      </BoardContent>
    </PageContainer>
  );
}

Dashboard.propTypes = {
  user: PropTypes.shape({
    id: PropTypes.string.isRequired,
    name: PropTypes.string.isRequired,
    email: PropTypes.string.isRequired,
    permissions: PropTypes.array,
    primaryRole: PropTypes.oneOfType([
      PropTypes.string,
      PropTypes.shape({
        id: PropTypes.string,
        name: PropTypes.string,
        key: PropTypes.string,
        level: PropTypes.number
      })
    ]),
    role: PropTypes.string
  }).isRequired,
  setUser: PropTypes.func.isRequired
};

export default Dashboard;
