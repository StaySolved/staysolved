// client/src/components/app/TrainingManagement/index.js
// Consolidated Training Management - Trainings, Assignments, Reports
// Follows AssetManagement/index.js tab pattern

import React, { useEffect, useMemo, useCallback } from 'react';
import PropTypes from 'prop-types';
import { useNavigate, useParams, useLocation } from 'react-router-dom';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { BookOpen, UserPlus, BarChart3, Settings } from 'lucide-react';
import { hasPermission } from '../../../utils/permissions';
import { mixins } from '../../../styles/app/theme';
import {
  PageContainer,
  Content,
  PageTitle,
  TabContainer,
  TabList,
  Tab,
  TabContent,
  DashboardContainer
} from '../common';

// Tab Components
import TrainingList from './TrainingList';
import TrainingAssignments from './TrainingAssignments';
import TrainingReports from './TrainingReports';
import i18n from '../../../i18n';

const MainContent = styled.div`
  ${mixins.flexColumn};
  gap: ${({ theme }) => theme.spacing[4]};
  min-width: 0;
  width: 100%;
`;

const EmptyState = styled.div`
  ${mixins.flexCenter};
  flex-direction: column;
  padding: ${({ theme }) => theme.spacing[8]};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  text-align: center;
  gap: ${({ theme }) => theme.spacing[3]};

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    padding: ${({ theme }) => theme.spacing[6]};
  }
`;

const EmptyStateIcon = styled.div`
  color: ${({ theme }) => theme.colors.neutral.text.hint};
`;

const EmptyStateText = styled.div`
  font-size: ${({ theme }) => theme.typography.fontSizes.base};
`;

const EmptyStateSubtext = styled.div`
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.neutral.text.hint};
`;

// Tab configuration
const TAB_CONFIG = [
  {
    id: 'trainings',
    get label() { return i18n.t('training:trainingManagement.trainings'); },
    icon: BookOpen,
    path: '/training/manage/trainings',
    permissions: ['MANAGE_TRAINING']
  },
  {
    id: 'assignments',
    get label() { return i18n.t('training:trainingManagement.assignments'); },
    icon: UserPlus,
    path: '/training/manage/assignments',
    permissions: ['ASSIGN_TRAINING', 'MANAGE_TRAINING']
  },
  {
    id: 'reports',
    get label() { return i18n.t('training:trainingManagement.reports'); },
    icon: BarChart3,
    path: '/training/manage/reports',
    permissions: ['VIEW_TRAINING_REPORTS']
  }
];

function TrainingManagementPage({ user }) {
  const { t } = useTranslation('training');
  const navigate = useNavigate();
  const location = useLocation();
  const { tab, subtab } = useParams();

  // When on /training/manage/assignments/:subtab, tab param won't be set
  // but we can detect it from the URL path
  const resolvedTab = tab || (subtab ? 'assignments' : undefined);

  // Determine available tabs based on permissions
  const availableTabs = useMemo(() => {
    return TAB_CONFIG.filter(tabConfig => {
      return tabConfig.permissions.some(permission => hasPermission(user, permission));
    });
  }, [user]);

  // Determine active tab from URL or default to first available
  const activeTab = useMemo(() => {
    if (resolvedTab && availableTabs.some(t => t.id === resolvedTab)) {
      return resolvedTab;
    }
    return availableTabs.length > 0 ? availableTabs[0].id : null;
  }, [resolvedTab, availableTabs]);

  // Update URL when tab changes
  const handleTabChange = useCallback((tabId) => {
    const tabConfig = TAB_CONFIG.find(t => t.id === tabId);
    if (tabConfig) {
      navigate(tabConfig.path, { replace: true });
    }
  }, [navigate]);

  // Redirect to correct URL on mount if no tab specified
  useEffect(() => {
    if (location.pathname === '/training/manage' && activeTab) {
      const tabConfig = TAB_CONFIG.find(t => t.id === activeTab);
      if (tabConfig) {
        navigate(tabConfig.path, { replace: true });
      }
    }
  }, [location.pathname, activeTab, navigate]);

  // If user has no permissions
  if (availableTabs.length === 0) {
    return (
      <PageContainer>
        <Content>
          <PageTitle>{t('trainingManagement.trainingManagement')}</PageTitle>
          <EmptyState>
            <EmptyStateIcon>
              <Settings size={48} />
            </EmptyStateIcon>
            <EmptyStateText>{t('trainingManagement.accessRestricted')}</EmptyStateText>
            <EmptyStateSubtext>
              {t('trainingManagement.youDonTHavePermission')}
            </EmptyStateSubtext>
          </EmptyState>
        </Content>
      </PageContainer>
    );
  }

  return (
    <PageContainer>
      <Content>
        <PageTitle>{t('trainingManagement.trainingManagement')}</PageTitle>
        <DashboardContainer>
          <MainContent>
            {/* Tab Navigation */}
            <TabContainer>
              <TabList>
                {availableTabs.map(tabConfig => {
                  const IconComponent = tabConfig.icon;
                  return (
                    <Tab
                      key={tabConfig.id}
                      $active={activeTab === tabConfig.id}
                      onClick={() => handleTabChange(tabConfig.id)}
                    >
                      <IconComponent size={18} />
                      {tabConfig.label}
                    </Tab>
                  );
                })}
              </TabList>
            </TabContainer>

            {/* Tab Content */}
            <TabContent>
              {activeTab === 'trainings' && hasPermission(user, 'MANAGE_TRAINING') && (
                <TrainingList user={user} embedded />
              )}

              {activeTab === 'assignments' && (
                hasPermission(user, 'ASSIGN_TRAINING') || hasPermission(user, 'MANAGE_TRAINING')
              ) && (
                <TrainingAssignments user={user} embedded />
              )}

              {activeTab === 'reports' && hasPermission(user, 'VIEW_TRAINING_REPORTS') && (
                <TrainingReports user={user} embedded />
              )}
            </TabContent>
          </MainContent>
        </DashboardContainer>
      </Content>
    </PageContainer>
  );
}

TrainingManagementPage.propTypes = {
  user: PropTypes.shape({
    id: PropTypes.string,
    name: PropTypes.string,
    email: PropTypes.string,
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

export default TrainingManagementPage;

// Re-export components for direct imports
export { default as TrainingDashboard } from './TrainingDashboard';
export { default as TrainingList } from './TrainingList';
export { default as TrainingDetails } from './TrainingDetails';
export { default as TrainingBuilder } from './TrainingBuilder';
export { default as TrainingQuizModal } from './TrainingQuizModal';
export { default as TrainingReports } from './TrainingReports';

// Export shared helpers and constants for use in other modules if needed
export {
  TRAINING_TYPES,
  CATEGORIES,
  getTypeLabel,
  getCategoryVariant,
  getStatusBadgeVariant,
  formatDate,
  formatTime,
  formatTimeSpent,
  formatDueDate,
  getYouTubeEmbedUrl,
  getVimeoEmbedUrl
} from './trainingHelpers';
