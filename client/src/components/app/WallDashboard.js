// client/src/components/app/WallDashboard.js

import React, { useMemo } from 'react';
import PropTypes from 'prop-types';
import LineDashboard from './LineDashboard';
import WallSound from './WallSound';
import { VisuallyHidden } from './common';
import { useDashboardData } from '../../hooks';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';

const WallContainer = styled.div`
  /* Full viewport for wall display */
  min-height: 100vh;
  width: 100%;
  padding: ${({ theme }) => theme.spacing[4]};
  background-color: ${({ theme }) => theme.colors.neutral.background.main};
  
  /* Remove margins and padding that normal dashboard has */
  margin: 0;
  
  /* Ensure proper scaling for wall displays */
  box-sizing: border-box;
`;

const NoIssuesContainer = styled.div`
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  min-height: 50vh;
  text-align: center;
  padding: ${({ theme }) => theme.spacing[8]};
  background-color: ${({ theme }) => theme.colors.status.success};
  border-radius: ${({ theme }) => theme.borderRadius.xl};
  color: ${({ theme }) => theme.colors.neutral.white};
  box-shadow: ${({ theme }) => theme.shadows.lg};
`;

const NoIssuesTitle = styled.h2`
  font-size: ${({ theme }) => theme.typography.fontSizes['4xl']};
  font-weight: ${({ theme }) => theme.typography.fontWeights.bold};
  margin: 0 0 ${({ theme }) => theme.spacing[3]} 0;
`;

const NoIssuesSubtitle = styled.p`
  font-size: ${({ theme }) => theme.typography.fontSizes.xl};
  margin: 0;
  opacity: 0.9;
`;

const ErrorContainer = styled.div`
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  min-height: 100vh;
  text-align: center;
  padding: ${({ theme }) => theme.spacing[8]};
  background-color: ${({ theme }) => theme.colors.status.error};
  color: ${({ theme }) => theme.colors.neutral.white};
`;

const ErrorTitle = styled.h1`
  font-size: ${({ theme }) => theme.typography.fontSizes['3xl']};
  font-weight: ${({ theme }) => theme.typography.fontWeights.bold};
  margin: 0 0 ${({ theme }) => theme.spacing[4]} 0;
`;

const ErrorMessage = styled.p`
  font-size: ${({ theme }) => theme.typography.fontSizes.lg};
  margin: 0 0 ${({ theme }) => theme.spacing[2]} 0;
`;

const ErrorSubtext = styled.p`
  font-size: ${({ theme }) => theme.typography.fontSizes.base};
  margin: 0;
  opacity: 0.8;
`;

/**
 * Wall Display Dashboard Component
 * 
 * Provides wall-mounted display showing only lines with something on them: a problem nobody
 * is on yet, one someone is fixing or waiting for parts on, or one waiting on a long-term fix.
 * Uses the same LineDashboard component with filtered data to maintain
 * consistent styling, colors, fonts, and theme.
 */
function WallDashboard({ user, area = '' }) {
  const { t } = useTranslation('common');
  const {
    lines: allLines,
    isLoading,
    hasError,
    error,
    getConnectionStatus
  } = useDashboardData(user, 'wall'); // Pass 'wall' displayMode for full descriptions

  // One area's lines, where the display's address names an area
  const lines = useMemo(() => (area ? allLines.filter(line => String(line.area?._id || '') === area) : allLines), [allLines, area]);

  // Lines with something on them (max 10). Not only the red ones: a line someone is
  // fixing, or is waiting for parts on, stayed off the wall while it was still down.
  const linesWithOpenIssues = useMemo(() => {
    const filtered = lines.filter(line =>
      (line.openIssuesCount || 0) + (line.inProgressIssuesCount || 0) + (line.longTermIssuesCount || 0) > 0 ||
      (line.openIssues?.length || 0) + (line.inProgressIssues?.length || 0) > 0
    );
    
    // Use the same priority sorting as main dashboard (no help request precedence)
    const sorted = filtered.sort((a, b) => {
      // Sort by priority score first
      return (b.priorityScore || 0) - (a.priorityScore || 0);
    });
    
    // Limit to 10 lines
    return sorted.slice(0, 10);
  }, [lines]);

  // Show error state
  if (hasError) {
    return (
      <ErrorContainer>
        <ErrorTitle>{t('wallDashboard.connectionError')}</ErrorTitle>
        <ErrorMessage>{error}</ErrorMessage>
        <ErrorSubtext>{t('wallDashboard.attemptingToReconnect')}</ErrorSubtext>
      </ErrorContainer>
    );
  }

  // Show loading state
  if (isLoading) {
    return (
      <WallContainer>
        <NoIssuesContainer>
          <NoIssuesTitle>{t('wallDashboard.loadingFactoryStatus')}</NoIssuesTitle>
        </NoIssuesContainer>
      </WallContainer>
    );
  }

  // Show no issues state
  if (linesWithOpenIssues.length === 0) {
    return (
      <WallContainer>
        <VisuallyHidden as="h1">{t('nav:menu.wallDisplay')}</VisuallyHidden>
        <NoIssuesContainer>
          <NoIssuesTitle>{t('wallDashboard.allSystemsOperational')}</NoIssuesTitle>
          <NoIssuesSubtitle>{t('wallDashboard.noOpenIssuesRequiringAttention')}</NoIssuesSubtitle>
        </NoIssuesContainer>
        <WallSound lines={lines} />
      </WallContainer>
    );
  }

  // Show lines with issues using the same LineDashboard component
  return (
    <WallContainer>
      <VisuallyHidden as="h1">{t('nav:menu.wallDisplay')}</VisuallyHidden>
      <LineDashboard
        lines={linesWithOpenIssues}
        canManage={false} // Disable management features in wall display
        user={user}
        displayMode="wall" // Tell LineDashboard this is wall display
        getConnectionStatus={getConnectionStatus}
      />
      {/* A new urgent call sounds, once the display's sound is turned on */}
      <WallSound lines={lines} />
    </WallContainer>
  );
}

WallDashboard.propTypes = {
  // An area's id: only that area's lines show
  area: PropTypes.string,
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
  }).isRequired
};

export default WallDashboard;