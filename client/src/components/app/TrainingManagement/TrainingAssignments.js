// client/src/components/app/TrainingManagement/TrainingAssignments.js
// Consolidated Training Assignments page with 3 tabs:
// Individual Assignments, Role Training Config, Onboarding Templates
// Follows AssetManagement/index.js tab pattern

import React, { useEffect, useMemo, useCallback } from 'react';
import PropTypes from 'prop-types';
import { useNavigate, useParams, useLocation } from 'react-router-dom';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { UserPlus, Settings, GraduationCap } from 'lucide-react';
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
import IndividualAssignmentsTab from './IndividualAssignmentsTab';
import RoleTrainingConfig from './RoleTrainingConfig';
import OnboardingTemplates from './OnboardingTemplates';
import i18n from '../../../i18n';

// ==================== STYLED COMPONENTS ====================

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

// ==================== TAB CONFIGURATION ====================

const STANDALONE_TAB_CONFIG = [
  {
    id: 'individual',
    get label() { return i18n.t('training:trainingAssignments.individual'); },
    icon: UserPlus,
    path: '/training/assignments/individual',
    permissions: ['ASSIGN_TRAINING', 'MANAGE_TRAINING']
  },
  {
    id: 'role-config',
    get label() { return i18n.t('training:trainingAssignments.roleConfig'); },
    icon: Settings,
    path: '/training/assignments/role-config',
    permissions: ['MANAGE_TRAINING']
  },
  {
    id: 'onboarding',
    get label() { return i18n.t('training:trainingAssignments.onboarding'); },
    icon: GraduationCap,
    path: '/training/assignments/onboarding',
    permissions: ['MANAGE_TRAINING']
  }
];

const EMBEDDED_TAB_CONFIG = [
  {
    id: 'individual',
    get label() { return i18n.t('training:trainingAssignments.individual'); },
    icon: UserPlus,
    path: '/training/manage/assignments/individual',
    permissions: ['ASSIGN_TRAINING', 'MANAGE_TRAINING']
  },
  {
    id: 'role-config',
    get label() { return i18n.t('training:trainingAssignments.roleConfig'); },
    icon: Settings,
    path: '/training/manage/assignments/role-config',
    permissions: ['MANAGE_TRAINING']
  },
  {
    id: 'onboarding',
    get label() { return i18n.t('training:trainingAssignments.onboarding'); },
    icon: GraduationCap,
    path: '/training/manage/assignments/onboarding',
    permissions: ['MANAGE_TRAINING']
  }
];

// ==================== MAIN COMPONENT ====================

function TrainingAssignments({ user, embedded = false }) {
  const { t } = useTranslation('training');
  const navigate = useNavigate();
  const location = useLocation();
  const { tab, subtab } = useParams();

  const TAB_CONFIG = embedded ? EMBEDDED_TAB_CONFIG : STANDALONE_TAB_CONFIG;
  const basePath = embedded ? '/training/manage/assignments' : '/training/assignments';
  // When embedded, the parent route uses :tab=assignments and :subtab for the sub-tab
  const currentSubTab = embedded ? subtab : tab;

  // Determine available tabs based on permissions
  const availableTabs = useMemo(() => {
    return TAB_CONFIG.filter(tabConfig => {
      return tabConfig.permissions.some(permission => hasPermission(user, permission));
    });
  }, [user, TAB_CONFIG]);

  // Determine active tab from URL or default to first available
  const activeTab = useMemo(() => {
    if (currentSubTab && availableTabs.some(t => t.id === currentSubTab)) {
      return currentSubTab;
    }
    return availableTabs.length > 0 ? availableTabs[0].id : null;
  }, [currentSubTab, availableTabs]);

  // Update URL when tab changes
  const handleTabChange = useCallback((tabId) => {
    const tabConfig = TAB_CONFIG.find(t => t.id === tabId);
    if (tabConfig) {
      navigate(tabConfig.path, { replace: true });
    }
  }, [navigate, TAB_CONFIG]);

  // Redirect to correct URL on mount if no sub-tab specified
  useEffect(() => {
    if (location.pathname === basePath && activeTab) {
      const tabConfig = TAB_CONFIG.find(t => t.id === activeTab);
      if (tabConfig) {
        navigate(tabConfig.path, { replace: true });
      }
    }
  }, [location.pathname, activeTab, navigate, basePath, TAB_CONFIG]);

  // If user has no permissions
  if (availableTabs.length === 0) {
    const emptyContent = (
      <EmptyState>
        <EmptyStateIcon>
          <Settings size={48} />
        </EmptyStateIcon>
        <EmptyStateText>{t('trainingAssignments.accessRestricted')}</EmptyStateText>
        <EmptyStateSubtext>
          {t('trainingAssignments.youDonTHavePermission')}
        </EmptyStateSubtext>
      </EmptyState>
    );

    if (embedded) return emptyContent;

    return (
      <PageContainer>
        <Content>
          <PageTitle>{t('trainingAssignments.trainingAssignments')}</PageTitle>
          {emptyContent}
        </Content>
      </PageContainer>
    );
  }

  const content = (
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
          {activeTab === 'individual' && (
            hasPermission(user, 'ASSIGN_TRAINING') || hasPermission(user, 'MANAGE_TRAINING')
          ) && (
            <IndividualAssignmentsTab user={user} />
          )}

          {activeTab === 'role-config' && hasPermission(user, 'MANAGE_TRAINING') && (
            <RoleTrainingConfig user={user} />
          )}

          {activeTab === 'onboarding' && hasPermission(user, 'MANAGE_TRAINING') && (
            <OnboardingTemplates user={user} />
          )}
        </TabContent>
      </MainContent>
    </DashboardContainer>
  );

  if (embedded) return content;

  return (
    <PageContainer>
      <Content>
        <PageTitle>{t('trainingAssignments.trainingAssignments')}</PageTitle>
        {content}
      </Content>
    </PageContainer>
  );
}

TrainingAssignments.propTypes = {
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
  }).isRequired,
  embedded: PropTypes.bool
};

export default TrainingAssignments;
