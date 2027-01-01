// client/src/components/app/TrainingManagement/TrainingDashboard.js
// Main dashboard for viewing assigned trainings and progress

import React, { useState, useEffect, useCallback } from 'react';
import PropTypes from 'prop-types';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
// Icons removed per user request
import { api } from '../../../utils/apiClient';
import {
  PageContainer,
  Content,
  PageTitle,
  ErrorMessage,
  DashboardContainer,
  Badge,
  StatsContainer,
  StatCardComponent,
  LoadingContainer,
  ListItemCard,
  FilterBar,
  FilterGroup,
  FilterLabel,
  FilterSelect,
  EmptyState,
  Button,
  Grid,
  ProgressBarContainer,
  ProgressBarFill
} from '../common';

// Import shared Training helpers
import { getCategoryVariant, formatDueDate, getStatusBadgeVariant, getStatusText, getProgress } from './trainingHelpers';
import { errorMessage } from '../../../i18n/errors';

const OVERDUE = 'overdue';

// ==================== STYLED COMPONENTS ====================
// Only Training-specific styles that don't exist in common

const TrainingCard = styled(ListItemCard)`
  cursor: pointer;
  padding: ${({ theme }) => theme.spacing[4]};
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.spacing[3]};
  transition: all ${({ theme }) => theme.transitions.base};
  border-left: 4px solid ${({ theme, $status }) => {
    switch ($status) {
      case 'completed': return theme.colors.status.success;
      case 'in_progress': return theme.colors.status.info;
      case 'overdue': return theme.colors.status.error;
      default: return theme.colors.primary.main;
    }
  }};

  &:hover {
    transform: translateY(-2px);
    box-shadow: ${({ theme }) => theme.shadows.md};
  }
`;

const TrainingHeader = styled.div`
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: ${({ theme }) => theme.spacing[2]};
`;

const TrainingTitle = styled.h3`
  font-size: ${({ theme }) => theme.typography.fontSizes.lg};
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  margin: 0;
  flex: 1;
`;

const TrainingMeta = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: ${({ theme }) => theme.spacing[2]};
  align-items: center;
`;

const MetaItem = styled.span`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[1]};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme, $overdue }) =>
    $overdue ? theme.colors.status.error : theme.colors.neutral.text.secondary};
  font-weight: ${({ $overdue }) => $overdue ? '500' : 'normal'};

  svg {
    flex-shrink: 0;
  }
`;

const RecurrenceBadge = styled.span`
  display: inline-flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[1]};
  padding: ${({ theme }) => `${theme.spacing[1]} ${theme.spacing[2]}`};
  background-color: ${({ theme }) => theme.colors.primary.light}15;
  color: ${({ theme }) => theme.colors.primary.text};
  border-radius: ${({ theme }) => theme.borderRadius.full};
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
`;

const CycleIndicator = styled.span`
  display: inline-flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[1]};
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  margin-left: ${({ theme }) => theme.spacing[2]};

  svg {
    flex-shrink: 0;
  }
`;

const TrainingDescription = styled.p`
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  margin: 0;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
`;

const TrainingFooter = styled.div`
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-top: auto;
  padding-top: ${({ theme }) => theme.spacing[3]};
  border-top: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
`;

// Progress bar wrapper to add margin
const ProgressWrapper = styled.div`
  flex: 1;
  margin-right: ${({ theme }) => theme.spacing[3]};
`;

// Styled progress bar with status-based coloring
const StyledProgressFill = styled(ProgressBarFill)`
  background-color: ${({ theme, $status }) => {
    if ($status === 'completed') return theme.colors.status.success;
    if ($status === 'overdue') return theme.colors.status.error;
    return theme.colors.primary.main;
  }};
`;

// ==================== MAIN COMPONENT ====================

function TrainingDashboard({ user }) {
  const { t } = useTranslation('training');
  const navigate = useNavigate();
  const [assignments, setAssignments] = useState([]);
  const [stats, setStats] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);
  const [statusFilter, setStatusFilter] = useState('');
  const fetchData = useCallback(async () => {
    setIsLoading(true);
    setError(null);

    try {
      const [assignmentsRes, statsRes] = await Promise.all([
        api.training.assignments.getMy({ status: statusFilter || undefined }),
        api.training.assignments.getMyStats()
      ]);

      setAssignments(assignmentsRes.data?.assignments || assignmentsRes.assignments || []);
      setStats(statsRes.data?.stats || statsRes.stats || null);
    } catch (err) {
      console.error('Error fetching training data:', err);
      setError(errorMessage(err, 'training:trainingDashboard.failedToLoadTrainingData'));
    } finally {
      setIsLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const handleTrainingClick = (assignment) => {
    navigate(`/training/${assignment._id}`);
  };

  return (
    <PageContainer>
      <Content>
        <DashboardContainer>
          <PageTitle>
            {t('trainingDashboard.myTraining')}
          </PageTitle>

          {error && <ErrorMessage>{error}</ErrorMessage>}

          {/* Stats Section */}
          {stats && (
            <StatsContainer>
              <StatCardComponent
                title={t('trainingDashboard.totalAssigned')}
                value={stats.totalAssigned}
                variant="blue"
              />
              <StatCardComponent
                title={t('trainingDashboard.completed')}
                value={stats.completed}
                variant="green"
              />
              <StatCardComponent
                title={t('trainingDashboard.inProgress')}
                value={stats.inProgress}
                variant="orange"
              />
              <StatCardComponent
                title={t('trainingDashboard.overdue')}
                value={stats.overdue}
                variant="red"
              />
            </StatsContainer>
          )}

          {/* Filters */}
          <FilterBar>
            <FilterGroup>
              <FilterLabel>{t('trainingDashboard.status')}</FilterLabel>
              <FilterSelect
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
              >
                <option value="">{t('trainingDashboard.allTrainings')}</option>
                <option value="assigned">{t('trainingDashboard.notStarted')}</option>
                <option value="in_progress">{t('trainingDashboard.inProgress')}</option>
                <option value="completed">{t('trainingDashboard.completed')}</option>
              </FilterSelect>
            </FilterGroup>
            <Button $variant="secondary" onClick={fetchData} disabled={isLoading}>
              {t('trainingDashboard.refresh')}
            </Button>
          </FilterBar>

          {/* Training List */}
          {isLoading ? (
            <LoadingContainer>{t('trainingDashboard.loadingYourTrainings')}</LoadingContainer>
          ) : assignments.length === 0 ? (
            <EmptyState
              title={t('trainingDashboard.noTrainingsAssigned')}
              message={statusFilter
                ? t('trainingDashboard.noTrainingsMatchYourFilter')
                : t('trainingDashboard.youDonTHaveAny')}
            />
          ) : (
            <Grid $minWidth="320px" style={{ marginTop: '16px' }}>
              {assignments.map((assignment) => {
                const progress = getProgress(assignment);
                const status = assignment.isOverdue ? OVERDUE : assignment.status;
                
                return (
                  <TrainingCard
                    key={assignment._id}
                    $status={status}
                    onClick={() => handleTrainingClick(assignment)}
                  >
                    <TrainingHeader>
                      <TrainingTitle>{assignment.training?.title}</TrainingTitle>
                      <Badge $variant={getCategoryVariant(assignment.training?.category)}>
                        {assignment.training?.category}
                      </Badge>
                    </TrainingHeader>

                    <TrainingDescription>
                      {assignment.training?.description}
                    </TrainingDescription>

                    <TrainingMeta>
                      <MetaItem>
                        {t('trainingDashboard.min', { estimatedDuration: assignment.training?.estimatedDuration })}
                      </MetaItem>
                      {assignment.training?.quiz?.enabled && (
                        <MetaItem>
                          {t('trainingDashboard.quizRequired')}
                        </MetaItem>
                      )}
                      {assignment.dueDate && (
                        <MetaItem $overdue={assignment.isOverdue}>
                          {formatDueDate(assignment.dueDate, assignment.daysUntilDue)}
                        </MetaItem>
                      )}
                      {assignment.recurrence?.isRecurring && (
                        <RecurrenceBadge>
                          {assignment.recurrence.frequencyLabel || t('trainingDashboard.recurring')}
                        </RecurrenceBadge>
                      )}
                    </TrainingMeta>

                    {/* Show cycle info for recurring trainings */}
                    {assignment.recurrence?.isRecurring && (
                      <CycleIndicator>
                        {t('trainingDashboard.cycle', { currentCycle: assignment.recurrence.currentCycle })}
                        {assignment.totalCompletions > 0 && (
                          <span> {t('trainingDashboard.completed2', { totalCompletions: assignment.totalCompletions })}</span>
                        )}
                      </CycleIndicator>
                    )}

                    <TrainingFooter>
                      <ProgressWrapper>
                        <ProgressBarContainer style={{ height: '6px' }}>
                          <StyledProgressFill $percentage={progress} $status={status} />
                        </ProgressBarContainer>
                      </ProgressWrapper>
                      <Badge $variant={getStatusBadgeVariant(status)}>
                        {getStatusText(assignment)}
                      </Badge>
                    </TrainingFooter>
                  </TrainingCard>
                );
              })}
            </Grid>
          )}
        </DashboardContainer>
      </Content>
    </PageContainer>
  );
}

TrainingDashboard.propTypes = {
  user: PropTypes.shape({
    id: PropTypes.string,
    name: PropTypes.string,
    permissions: PropTypes.array
  })
};

export default TrainingDashboard;
