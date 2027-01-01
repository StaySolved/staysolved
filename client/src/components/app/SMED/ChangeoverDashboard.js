// client/src/components/app/SMED/ChangeoverDashboard.js
// Dashboard overview for SMED changeover management
// UPDATED: Real-time updates via WebSocket, improved card design

import React, { useState, useEffect, useCallback, useMemo } from 'react';

import PropTypes from 'prop-types';

import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router-dom';

import { X, ArrowDown } from 'lucide-react';

import { api, ApiError } from '../../../utils/apiClient';
import { hasPermission } from '../../../utils/permissions';
import websocketClient from '../../../utils/websocketClient';

import { usePlantTerms, useLocalName } from '../../../hooks';
import {
  formatDuration,
  getToolingsArray,
  getStatusLabel,
  kindSays,
  namesToolings,
  nextSays,
  truncateText,
  formatDate,
  getDateParam
} from './utils/changeoverUtils';

import {
  ChangeoverCard,
  ChangeoverCardBody,
  LineName,
  TransitionSection,
  ProgressSection,
  ProgressLabel
} from './components';
import ChangeoverTimesChart from './components/ChangeoverTimesChart';

import {
  PageContainer,
  Content,
  PageTitle,
  ErrorMessage,
  StatsGrid,
  StatCardComponent,
  CardWithBorder,
  CardHeader,
  CardTitle,
  CardContent,
  EmptyState,
  DashboardContainer,
  MainContent,
  DashboardSection,
  LoadingSpinner,
  ActionButtons,
  ContentGrid,
  Badge,
  MetaBadge,
  ListContainer,
  ProgressBarContainer,
  ProgressBarFill,
  Button,
  MessageBanner,
  SectionTitle,
  // Card status components
  StatusBanner,
  StatusBannerLabel,
  StatusBannerValue,
  NotesDisplay,
  // Dismissible banner components
  DismissibleBannerWrapper,
  DismissibleBannerContent,
  DismissButton,
  // Transition display components
  TransitionContainer,
  TransitionRow,
  TransitionLabel,
  TransitionValue,
  TransitionArrow
} from '../common';
import { pressable } from '../../../utils/pressable';

// ==================== STYLED COMPONENTS ====================
// Page-specific components only - common components imported above
// Card components imported from ./components/ChangeoverCardComponents.js

const ContentCardBody = styled(CardContent)`
  min-height: 300px;
`;

// ==================== HELPER FUNCTIONS ====================
// Note: Most helpers now imported from ./utils/changeoverUtils.js

// Dashboard-specific: Maps status to StatusBanner variant (includes 'overdue' variant)
const getStatusBannerVariant = (status, isOverdue) => {
  if (isOverdue) return 'overdue';
  return status;
};

// ==================== COMPONENT ====================

function ChangeoverDashboard({ user }) {
  const { t } = useTranslation('smed');
  const localName = useLocalName();
  const terms = usePlantTerms();
  const navigate = useNavigate();
  
  // Memoized permission checks
  const permissions = useMemo(() => ({
    canSchedule: hasPermission(user, 'MANAGE_SMED'),
    canExecute: hasPermission(user, 'EXECUTE_SMED'),
    canView: hasPermission(user, 'MANAGE_SMED') || hasPermission(user, 'EXECUTE_SMED')
  }), [user]);

  const [dashboardData, setDashboardData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [alertDismissed, setAlertDismissed] = useState(false);

  const fetchDashboardData = useCallback(async () => {
    if (!permissions.canView) return;

    try {
      setLoading(true);
      setError(null);
      const response = await api.changeovers.dashboard();
      setDashboardData(response.data);
      setAlertDismissed(false);
    } catch (err) {
      console.error('Dashboard data fetch error:', err);
      setError(err instanceof ApiError ? err.message : t('changeoverDashboard.failedToLoadDashboardData'));
    } finally {
      setLoading(false);
    }
  }, [permissions.canView, t]);

  // Initial data fetch
  useEffect(() => {
    fetchDashboardData();
  }, [fetchDashboardData]);

  // WebSocket subscription for real-time updates
  useEffect(() => {
    if (!permissions.canView) return;

    websocketClient.joinSMEDDashboard();

    const handleRealtimeUpdate = (update) => {
      if (update.type === 'CHANGEOVER_CHANGED' || 
          update.type === 'CHECKLIST_ITEM_UPDATED' ||
          update.type === 'CHECKLIST_STARTED') {
        fetchDashboardData();
      }
    };

    websocketClient.on('realtime:update', handleRealtimeUpdate);

    return () => {
      websocketClient.leaveSMEDDashboard();
      websocketClient.off('realtime:update', handleRealtimeUpdate);
    };
  }, [permissions.canView, fetchDashboardData]);

  // Navigate to changeover list with specific date
  const handleChangeoverClick = useCallback((changeover) => {
    const dateParam = getDateParam(changeover.scheduledStart);
    navigate(`/changeovers?date=${dateParam}`);
  }, [navigate]);

  // Navigate to completed changeover
  const handleCompletedClick = useCallback((changeover) => {
    const dateParam = getDateParam(changeover.actualCompletion || changeover.scheduledStart);
    navigate(`/changeovers?date=${dateParam}`);
  }, [navigate]);

  // Dismiss alert handler
  const handleDismissAlert = useCallback(() => {
    setAlertDismissed(true);
  }, []);

  // Render upcoming changeover card
  const renderUpcomingCard = (changeover) => {
    const fromToolings = getToolingsArray(changeover, 'from', localName);
    const toToolings = getToolingsArray(changeover, 'to', localName);
    const statusVariant = getStatusBannerVariant(changeover.status, changeover.isOverdue);
    const statusLabel = getStatusLabel(changeover.status, changeover.isOverdue);
    
    return (
      <ChangeoverCard 
        key={changeover.changeoverId}
        $clickable
        {...pressable(() => handleChangeoverClick(changeover))}
        title={t('changeoverDashboard.clickToViewDetails')}
      >
        <StatusBanner $variant={statusVariant}>
          <StatusBannerLabel>{statusLabel}</StatusBannerLabel>
          <StatusBannerValue>{formatDate(changeover.scheduledStart)}</StatusBannerValue>
        </StatusBanner>
        
        <ChangeoverCardBody>
          <LineName>
            {terms.line}: {changeover.lineId?.name || t('changeoverDashboard.unknown')}
          </LineName>
          
          {kindSays(changeover, localName) && <MetaBadge data-testid="changeover-kind">{kindSays(changeover, localName)}</MetaBadge>}
          {/* A space between the badges, so they don't read as one word ("ChangeoverThen:") */}
          {' '}
          {nextSays(changeover, localName) && (
            <MetaBadge data-testid="changeover-next" style={{ marginLeft: '8px' }}>
              {t(changeover.nextRun.trial ? 'nextRun.thenTrial' : 'nextRun.then', { what: nextSays(changeover, localName) })}
            </MetaBadge>
          )}

          {/* A wash-down or a coil change names no tooling: nothing to show from and to */}
          {namesToolings(changeover) && (
            <TransitionSection>
              <TransitionContainer>
                <TransitionRow>
                  <TransitionLabel>{t('changeoverDashboard.from')}</TransitionLabel>
                  <TransitionValue>
                    {fromToolings.map((tooling, i) => (
                      <div key={i}>{truncateText(tooling)}</div>
                    ))}
                  </TransitionValue>
                </TransitionRow>
              
                <TransitionArrow>
                  <ArrowDown size={16} />
                </TransitionArrow>
              
                <TransitionRow>
                  <TransitionLabel>{t('changeoverDashboard.to')}</TransitionLabel>
                  <TransitionValue>
                    {toToolings.map((tooling, i) => (
                      <div key={i}>{truncateText(tooling)}</div>
                    ))}
                  </TransitionValue>
                </TransitionRow>
              </TransitionContainer>
            </TransitionSection>
          )}
          
          {changeover.status === 'in_progress' && (changeover.checks || []).length > 0 && (() => {
            // Its checklist: the checks it asked for as it started
            const total = changeover.checks.reduce((sum, check) => sum + check.asks, 0);
            const completed = changeover.checks.reduce((sum, check) => sum + check.answered, 0);
            return (
              <ProgressSection>
                <ProgressLabel>
                  <span>{t('changeoverDashboard.taskProgress')}</span>
                  <span>{completed} / {total}</span>
                </ProgressLabel>
                <ProgressBarContainer>
                  <ProgressBarFill $percentage={total ? Math.round((completed / total) * 100) : 0} />
                </ProgressBarContainer>
              </ProgressSection>
            );
          })()}
          
          {changeover.notes && (
            <NotesDisplay>
              {truncateText(changeover.notes, 100)}
            </NotesDisplay>
          )}
        </ChangeoverCardBody>
      </ChangeoverCard>
    );
  };

  // Render completed changeover card
  const renderCompletedCard = (changeover) => {
    const fromToolings = getToolingsArray(changeover, 'from', localName);
    const toToolings = getToolingsArray(changeover, 'to', localName);
    
    return (
      <ChangeoverCard 
        key={changeover.changeoverId}
        $clickable
        {...pressable(() => handleCompletedClick(changeover))}
        title={t('changeoverDashboard.clickToViewDetails')}
      >
        <StatusBanner $variant="completed">
          <StatusBannerLabel>{t('changeoverDashboard.completed')}</StatusBannerLabel>
          <StatusBannerValue>{formatDate(changeover.actualCompletion)}</StatusBannerValue>
        </StatusBanner>
        
        <ChangeoverCardBody>
          <LineName>
            {terms.line}: {changeover.lineId?.name || t('changeoverDashboard.unknown')}
          </LineName>
          
          {kindSays(changeover, localName) && <MetaBadge data-testid="changeover-kind">{kindSays(changeover, localName)}</MetaBadge>}
          {/* A space between the badges, so they don't read as one word ("ChangeoverThen:") */}
          {' '}
          {nextSays(changeover, localName) && (
            <MetaBadge data-testid="changeover-next" style={{ marginLeft: '8px' }}>
              {t(changeover.nextRun.trial ? 'nextRun.thenTrial' : 'nextRun.then', { what: nextSays(changeover, localName) })}
            </MetaBadge>
          )}

          {/* A wash-down or a coil change names no tooling: nothing to show from and to */}
          {namesToolings(changeover) && (
            <TransitionSection>
              <TransitionContainer>
                <TransitionRow>
                  <TransitionLabel>{t('changeoverDashboard.from')}</TransitionLabel>
                  <TransitionValue>
                    {fromToolings.map((tooling, i) => (
                      <div key={i}>{truncateText(tooling)}</div>
                    ))}
                  </TransitionValue>
                </TransitionRow>
              
                <TransitionArrow>
                  <ArrowDown size={16} />
                </TransitionArrow>
              
                <TransitionRow>
                  <TransitionLabel>{t('changeoverDashboard.to')}</TransitionLabel>
                  <TransitionValue>
                    {toToolings.map((tooling, i) => (
                      <div key={i}>{truncateText(tooling)}</div>
                    ))}
                  </TransitionValue>
                </TransitionRow>
              </TransitionContainer>
            </TransitionSection>
          )}
          
          {changeover.actualDuration != null && (
            <MetaBadge style={{ marginTop: '8px' }}>
              {t('changeoverDashboard.duration', { duration: formatDuration(changeover.actualDuration) })}
            </MetaBadge>
          )}
          
          {changeover.notes && (
            <NotesDisplay>
              {truncateText(changeover.notes, 100)}
            </NotesDisplay>
          )}
        </ChangeoverCardBody>
      </ChangeoverCard>
    );
  };

  if (!permissions.canView) {
    return (
      <PageContainer>
        <Content>
          <PageTitle>{t('nav:menu.changeoverStatus')}</PageTitle>
          <DashboardContainer>
            <DashboardSection>
              <EmptyState 
                title={t('changeoverDashboard.accessDenied')}
                message={t('changeoverDashboard.youDoNotHavePermission')} 
              />
            </DashboardSection>
          </DashboardContainer>
        </Content>
      </PageContainer>
    );
  }

  if (loading && !dashboardData) {
    return (
      <PageContainer>
        <Content>
          <PageTitle>{t('nav:menu.changeoverStatus')}</PageTitle>
          <DashboardContainer>
            <DashboardSection>
              <LoadingSpinner message={t('changeoverDashboard.loadingDashboard')} />
            </DashboardSection>
          </DashboardContainer>
        </Content>
      </PageContainer>
    );
  }

  const overdueCount = dashboardData?.overdueCount || 0;

  return (
    <PageContainer>
      <Content>
        <PageTitle>{t('nav:menu.changeoverStatus')}</PageTitle>
        
        <DashboardContainer>
          {error && <ErrorMessage>{error}</ErrorMessage>}
          
          {/* Overdue Alert Banner */}
          {overdueCount > 0 && !alertDismissed && (
            <MessageBanner $variant="error">
              <DismissibleBannerWrapper>
                <DismissibleBannerContent>
                  <div className="alert-title">
                    {t('changeoverDashboard.overdueCount', { count: overdueCount })}
                  </div>
                  <div className="alert-message">
                    {overdueCount === 1 
                      ? t('changeoverDashboard.aChangeoverWasScheduledIn')
                      : t('changeoverDashboard.changeoversWereScheduledInThe', { overdueCount })
                    }
                  </div>
                </DismissibleBannerContent>
                <DismissButton 
                  onClick={handleDismissAlert}
                  title={t('changeoverDashboard.dismissAlert')}
                >
                  <X size={20} />
                </DismissButton>
              </DismissibleBannerWrapper>
            </MessageBanner>
          )}

          <MainContent>
            <DashboardSection>
              <ActionButtons>
                {permissions.canSchedule && (
                  <Button as={Link} to="/changeovers/schedule" $variant="primary">
                    {t('changeoverDashboard.scheduleChangeover')}
                  </Button>
                )}
                
                <Button as={Link} to="/changeovers" $variant="secondary">
                  {t('changeoverDashboard.viewAllChangeovers')}
                </Button>
              </ActionButtons>

              {dashboardData?.stats && (
                <>
                  <SectionTitle>{t('changeoverDashboard.statistics')}</SectionTitle>
                  <StatsGrid>
                    <StatCardComponent
                      title={t('changeoverDashboard.scheduled')}
                      value={dashboardData.stats.totalScheduled || 0}
                      variant="yellow"
                    />
                    <StatCardComponent
                      title={t('changeoverDashboard.inProgress')}
                      value={dashboardData.stats.inProgress || 0}
                      variant="blue"
                    />
                    <StatCardComponent
                      title={t('changeoverDashboard.completedToday')}
                      value={dashboardData.stats.completedToday || 0}
                      variant="green"
                    />
                    {dashboardData.stats.medianDuration > 0 && (
                      <StatCardComponent
                        title={t('changeoverDashboard.medianDuration', { days: dashboardData.stats.medianDays || 28 })}
                        value={formatDuration(dashboardData.stats.medianDuration)}
                        variant="purple"
                      />
                    )}
                  </StatsGrid>
                </>
              )}

              <SectionTitle>{t('changeoverDashboard.changeoverTimes')}</SectionTitle>
              <div data-tour="changeover-times">
                <ChangeoverTimesChart title={t('changeoverDashboard.medianChangeoverTimePerWeek', { tooling: terms.lower.tooling })} />
              </div>

              <SectionTitle>{t('changeoverDashboard.changeoverManagement')}</SectionTitle>
              
              <ContentGrid>
                <CardWithBorder>
                  <CardHeader>
                    <CardTitle>
                      {t('changeoverDashboard.upcomingChangeovers')}
                      {overdueCount > 0 && (
                        <Badge $variant="error" style={{ marginLeft: '8px' }}>
                          {t('changeoverDashboard.overdue', { overdueCount })}
                        </Badge>
                      )}
                    </CardTitle>
                  </CardHeader>
                  <ContentCardBody>
                    {dashboardData?.upcomingChangeovers?.length > 0 ? (
                      <ListContainer>
                        {dashboardData.upcomingChangeovers.map(renderUpcomingCard)}
                      </ListContainer>
                    ) : (
                      <EmptyState 
                        title={t('changeoverDashboard.noUpcomingChangeovers')}
                        message={t('changeoverDashboard.scheduleANewChangeoverTo')}
                      />
                    )}
                  </ContentCardBody>
                </CardWithBorder>

                <CardWithBorder>
                  <CardHeader>
                    <CardTitle>{t('changeoverDashboard.recentCompleted')}</CardTitle>
                  </CardHeader>
                  <ContentCardBody>
                    {dashboardData?.recentCompleted?.length > 0 ? (
                      <ListContainer>
                        {dashboardData.recentCompleted.map(renderCompletedCard)}
                      </ListContainer>
                    ) : (
                      <EmptyState 
                        title={t('changeoverDashboard.noRecentCompletions')}
                        message={t('changeoverDashboard.completedChangeoversWillAppearHere')}
                      />
                    )}
                  </ContentCardBody>
                </CardWithBorder>
              </ContentGrid>
            </DashboardSection>
          </MainContent>
        </DashboardContainer>
      </Content>
    </PageContainer>
  );
}

ChangeoverDashboard.propTypes = {
  user: PropTypes.shape({
    id: PropTypes.string.isRequired,
    permissions: PropTypes.arrayOf(PropTypes.string).isRequired,
  }).isRequired,
};

export default ChangeoverDashboard;
