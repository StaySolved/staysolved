// client/src/components/app/TrainingManagement/TrainingList.js
// Admin view for managing all trainings

import React, { useState, useEffect, useCallback } from 'react';
import PropTypes from 'prop-types';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { Edit2, Eye, EyeOff, Users, Trash2, Plus } from 'lucide-react';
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
  CollapsibleFilterBar,
  FilterBar,
  FilterGroup,
  FilterLabel,
  FilterSelect,
  FilterInput,
  EmptyState,
  Button,
  IconButton,
  IconActionButton,
  ConfirmationModal
} from '../common';
import { useUserPermissions } from '../../../utils/permissions';
import { useDeleteModal } from '../../hooks/useDeleteModal';

// Import shared Training helpers
import {
  getCategoryVariant,
  CATEGORIES
} from './trainingHelpers';

// Import shared table components
import { TableWrapper, StyledTable, StyledTh, StyledTd } from './TrainingPageComponents';
import { errorMessage } from '../../../i18n/errors';

// ==================== STYLED COMPONENTS ====================
// Only Training-specific styles that don't exist in common or shared

const TrainingTitleCell = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.spacing[1]};
`;

const TrainingTitleText = styled.span`
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
`;

const TrainingMeta = styled.span`
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
`;

const StatsCell = styled.div`
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[1]};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
`;

const StatRow = styled.div`
  display: flex;
  align-items: center;
  justify-content: center;
  gap: ${({ theme }) => theme.spacing[1]};
`;

const StatValue = styled.span`
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
`;

const StatLabel = styled.span`
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
`;

const ActionsCell = styled.div`
  display: flex;
  gap: ${({ theme }) => theme.spacing[1]};
  justify-content: center;
`;

// ==================== MAIN COMPONENT ====================

const ListActions = styled.div`
  display: flex;
  justify-content: flex-end;
`;

function TrainingList({ user, embedded = false }) {
  const { t } = useTranslation('training');
  const navigate = useNavigate();
  const [trainings, setTrainings] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const deleteModal = useDeleteModal({
    onDelete: (training) => api.training.delete(training._id),
    onSuccess: () => fetchTrainings(),
    onError: (err) => setError(errorMessage(err, 'training:trainingList.failedToDeleteTraining'))
  });
  
  const { hasPermission } = useUserPermissions(user);
  const canAssignTraining = hasPermission('ASSIGN_TRAINING') || hasPermission('MANAGE_TRAINING');
  const canManageTraining = hasPermission('MANAGE_TRAINING');

  // Check if user can delete a specific training
  const canDeleteTraining = (training) => {
    if (!user) return false;
    // Creator can delete their own training
    if (training.createdBy?._id === user.id || training.createdBy === user.id) {
      return true;
    }
    // Training managers can delete any training
    return canManageTraining;
  };

  const fetchTrainings = useCallback(async () => {
    setIsLoading(true);
    setError(null);

    try {
      const params = {
        search: searchTerm || undefined,
        category: categoryFilter || undefined,
        type: typeFilter || undefined,
        status: statusFilter || undefined,
        limit: 50
      };

      const response = await api.training.getAll(params);
      setTrainings(response.data?.trainings || response.trainings || []);
    } catch (err) {
      console.error('Error fetching trainings:', err);
      setError(errorMessage(err, 'training:trainingList.failedToLoadTrainings'));
    } finally {
      setIsLoading(false);
    }
  }, [searchTerm, categoryFilter, typeFilter, statusFilter]);

  useEffect(() => {
    fetchTrainings();
  }, [fetchTrainings]);

  const handlePublishToggle = async (training) => {
    try {
      await api.training.publish(training._id, !training.isPublished);
      fetchTrainings();
    } catch (err) {
      console.error('Error toggling publish status:', err);
      setError(errorMessage(err, 'training:trainingList.failedToUpdateTrainingStatus'));
    }
  };


  const navigateToEdit = (trainingId) => {
    navigate(`/training/manage/${trainingId}/edit`);
  };

  const navigateToAssign = (trainingId) => {
    // The assignment screen, with this training already picked
    navigate(`/training/manage/assignments/individual?training=${trainingId}`);
  };

  // Calculate stats
  const stats = {
    total: trainings.length,
    published: trainings.filter(t => t.isPublished).length,
    draft: trainings.filter(t => !t.isPublished).length,
    withQuiz: trainings.filter(t => t.quiz?.enabled).length
  };

  // Calculate active filter count for collapsible filter badge
  const activeFilterCount = [searchTerm, categoryFilter, typeFilter, statusFilter].filter(Boolean).length;

  const content = (
    <DashboardContainer>
      {!embedded && <PageTitle>{t('trainingList.trainingManagement')}</PageTitle>}

      {error && <ErrorMessage>{error}</ErrorMessage>}

      {canManageTraining && (
        <ListActions>
          <Button type="button" $variant="primary" onClick={() => navigate('/training/manage/new')}>
            <Plus size={18} aria-hidden="true" /> {t('trainingList.createTraining')}
          </Button>
        </ListActions>
      )}

      {/* Stats */}
      <StatsContainer>
            <StatCardComponent
              title={t('trainingList.totalTrainings')}
              value={stats.total}
              variant="blue"
            />
            <StatCardComponent
              title={t('trainingList.published')}
              value={stats.published}
              variant="green"
            />
            <StatCardComponent
              title={t('trainingList.drafts')}
              value={stats.draft}
              variant="orange"
            />
            <StatCardComponent
              title={t('trainingList.withQuiz')}
              value={stats.withQuiz}
              variant="purple"
            />
          </StatsContainer>

          {/* Collapsible Filters */}
          <CollapsibleFilterBar
            title={t('trainingList.filterSearch')}
            activeFilterCount={activeFilterCount}
            defaultOpen={false}
          >
            <FilterBar>
              <FilterGroup>
                <FilterLabel>{t('trainingList.search')}</FilterLabel>
                <FilterInput
                  type="text"
                  aria-label={t('trainingList.searchTrainings')}
                  placeholder={t('trainingList.searchTrainings')}
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                />
              </FilterGroup>
              <FilterGroup>
                <FilterLabel>{t('trainingList.category')}</FilterLabel>
                <FilterSelect
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value)}
                >
                  <option value="">{t('trainingList.allCategories')}</option>
                  {CATEGORIES.map(cat => (
                    <option key={cat.value} value={cat.value}>{cat.label}</option>
                  ))}
                </FilterSelect>
              </FilterGroup>
              <FilterGroup>
                <FilterLabel>{t('trainingList.type')}</FilterLabel>
                <FilterSelect
                  value={typeFilter}
                  onChange={(e) => setTypeFilter(e.target.value)}
                >
                  <option value="">{t('trainingList.allTypes')}</option>
                  <option value="video">{t('trainingList.video')}</option>
                  <option value="document">{t('trainingList.document')}</option>
                  <option value="link">{t('trainingList.externalLink')}</option>
                  <option value="in-app">{t('trainingList.inAppContent')}</option>
                </FilterSelect>
              </FilterGroup>
              <FilterGroup>
                <FilterLabel>{t('trainingList.status')}</FilterLabel>
                <FilterSelect
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                >
                  <option value="">{t('trainingList.allStatus')}</option>
                  <option value="published">{t('trainingList.published')}</option>
                  <option value="draft">{t('trainingList.draft')}</option>
                  <option value="inactive">{t('trainingList.inactive')}</option>
                </FilterSelect>
              </FilterGroup>
            </FilterBar>
          </CollapsibleFilterBar>

          {/* Training List */}
          {isLoading ? (
            <LoadingContainer>{t('trainingList.loadingTrainings')}</LoadingContainer>
          ) : trainings.length === 0 ? (
            <EmptyState
              title={t('trainingList.noTrainingsFound')}
              message={searchTerm || categoryFilter || typeFilter || statusFilter
                ? t('trainingList.noTrainingsMatchYourFilter')
                : (canManageTraining ? t('trainingList.createYourFirst') : t('trainingList.noTrainingsAvailable'))}
            />
          ) : (
            <TableWrapper>
              <StyledTable>
                <thead>
                  <tr>
                    <StyledTh style={{ width: '30%' }}>{t('trainingList.training')}</StyledTh>
                    <StyledTh style={{ width: '12%' }} $align="center">{t('trainingList.category')}</StyledTh>
                    <StyledTh style={{ width: '10%' }} $align="center">{t('trainingList.type')}</StyledTh>
                    <StyledTh style={{ width: '12%' }} $align="center">{t('trainingList.status')}</StyledTh>
                    <StyledTh style={{ width: '16%' }} $align="center">{t('trainingList.statistics')}</StyledTh>
                    <StyledTh style={{ width: '20%' }} $align="center">{t('trainingList.actions')}</StyledTh>
                  </tr>
                </thead>
                <tbody>
                  {trainings.map((training) => (
                    <tr key={training._id}>
                      <StyledTd>
                        <TrainingTitleCell>
                          <TrainingTitleText>{training.title}</TrainingTitleText>
                          <TrainingMeta>
                            {t('trainingList.minutes', { minutes: training.estimatedDuration })}
                            {training.quiz?.enabled && ` • ${t('trainingList.quizEnabled')}`}
                          </TrainingMeta>
                        </TrainingTitleCell>
                      </StyledTd>

                      <StyledTd $align="center">
                        <Badge $variant={getCategoryVariant(training.category)}>
                          {training.category}
                        </Badge>
                      </StyledTd>

                      <StyledTd $align="center">
                        <Badge $variant="neutral">{training.type}</Badge>
                      </StyledTd>

                      <StyledTd $align="center">
                        <Badge $variant={training.isPublished ? 'success' : 'warning'}>
                          {training.isPublished ? t('trainingList.published') : t('trainingList.draft')}
                        </Badge>
                      </StyledTd>

                      <StyledTd $align="center">
                        <StatsCell>
                          <StatRow>
                            <StatValue>{training.stats?.totalAssigned || 0}</StatValue>
                            <StatLabel>{t('trainingList.assigned')}</StatLabel>
                          </StatRow>
                          <StatRow>
                            <StatValue>{training.stats?.totalCompleted || 0}</StatValue>
                            <StatLabel>{t('trainingList.completed')}</StatLabel>
                          </StatRow>
                        </StatsCell>
                      </StyledTd>

                      <StyledTd $align="center">
                        <ActionsCell>
                          <IconButton
                            onClick={() => navigateToEdit(training._id)}
                            title={t('trainingList.editTraining')}
                          >
                            <Edit2 size={16} />
                          </IconButton>
                          <IconButton
                            onClick={() => handlePublishToggle(training)}
                            title={training.isPublished ? t('trainingList.unpublish') : t('trainingList.publish')}
                          >
                            {training.isPublished ? <EyeOff size={16} /> : <Eye size={16} />}
                          </IconButton>
                          {canAssignTraining && (
                            <IconButton
                              onClick={() => navigateToAssign(training._id)}
                              title={t('trainingList.assignUsers')}
                            >
                              <Users size={16} />
                            </IconButton>
                          )}
                          {canDeleteTraining(training) && (
                            <IconActionButton $variant="danger"
                              onClick={() => deleteModal.openDelete(training)}
                              title={t('trainingList.deleteTraining')}
                            >
                              <Trash2 size={16} />
                            </IconActionButton>
                          )}
                        </ActionsCell>
                      </StyledTd>
                    </tr>
                  ))}
                </tbody>
              </StyledTable>
            </TableWrapper>
          )}

          {/* Delete Confirmation Modal */}
          {deleteModal.isOpen && (
            <ConfirmationModal
              isOpen={deleteModal.isOpen}
              onClose={deleteModal.closeDelete}
              onConfirm={deleteModal.confirmDelete}
              title={t('trainingList.deleteTraining2')}
              message={t('trainingList.areYouSureYouWant', { title: deleteModal.deleteTarget?.title })}
              confirmText={t('trainingList.delete')}
              confirmVariant="danger"
              isLoading={deleteModal.isDeleting}
            />
          )}
    </DashboardContainer>
  );

  if (embedded) return content;

  return (
    <PageContainer>
      <Content>
        {content}
      </Content>
    </PageContainer>
  );
}

TrainingList.propTypes = {
  user: PropTypes.shape({
    id: PropTypes.string,
    name: PropTypes.string,
    permissions: PropTypes.array
  }),
  embedded: PropTypes.bool
};

export default TrainingList;
