// client/src/components/app/ResolutionManagement/index.js
// Issue Configuration: the lists a plant picks from when it reports, resolves or defers
// an issue (problems, root causes, actions taken, long-term reasons), one tab each.
// The page holds the tabs, the totals and the messages; each list's data and actions
// are in hooks/, and its tab in components/.

import React, { useState, useCallback, useMemo } from 'react';

import PropTypes from 'prop-types';

import styled from 'styled-components';
import { useTranslation } from 'react-i18next';

import { RefreshCw, XCircle, Activity, AlertTriangle, List, Calendar, Megaphone } from 'lucide-react';

import { hasPermission } from '../../../utils/permissions';
import { useCallKinds } from '../../../hooks';
import CallKindsTab from './components/CallKindsTab';
import UnlistedReports from './components/UnlistedReports';

import {
  PageContainer,
  Content,
  PageTitle,
  ErrorMessage,
  SuccessMessage,
  StatsGrid,
  StatCardComponent,
  LoadingSpinner,
  DashboardContainer,
  MainContent,
  DashboardSection,
  ActionButtons,
  MgmtStyledButton as StyledButton,
  MgmtSectionHeader as SectionHeader,
  MgmtSectionTitle as SectionTitle
} from '../common';

import { ProblemsTab } from './components/ProblemsTab';
import { OptionListTab } from './components/OptionListTab';
import BelongsToChoices from './components/BelongsToChoices';
import { useProblemList } from './hooks/useProblemList';
import { useOptionList } from './hooks/useOptionList';

import { ROOT_CAUSES, ACTIONS_TAKEN, LONG_TERM_REASONS } from './config/optionLists';

// How long "added", "deleted" and the like stay on screen
const SUCCESS_MS = 3000;

const TabContainer = styled.div`
  display: flex;
  gap: ${({ theme }) => theme.spacing[2]};
  margin-bottom: ${({ theme }) => theme.spacing[4]};
  border-bottom: 2px solid ${({ theme }) => theme.colors.neutral.border.light};
  padding-bottom: 0;
  overflow-x: auto;

  &::-webkit-scrollbar {
    display: none;
  }
`;

const Tab = styled.button`
  padding: ${({ theme }) => `${theme.spacing[3]} ${theme.spacing[4]}`};
  font-size: ${({ theme }) => theme.typography.fontSizes.base};
  font-weight: ${({ theme, $isActive }) =>
    $isActive ? theme.typography.fontWeights.semibold : theme.typography.fontWeights.medium};
  color: ${({ theme, $isActive }) =>
    $isActive ? theme.colors.primary.text : theme.colors.neutral.text.secondary};
  background: transparent;
  border: none;
  border-bottom: 3px solid ${({ theme, $isActive }) =>
    $isActive ? theme.colors.primary.main : 'transparent'};
  margin-bottom: -2px;
  cursor: pointer;
  transition: all ${({ theme }) => theme.transitions.base};
  white-space: nowrap;
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};

  &:hover {
    color: ${({ theme }) => theme.colors.primary.text};
  }
`;

const TabBadge = styled.span`
  background-color: ${({ theme, $isActive }) =>
    $isActive ? theme.colors.primary.main : theme.colors.neutral.background.dark};
  color: ${({ theme, $isActive }) =>
    $isActive ? theme.colors.primary.contrast : theme.colors.neutral.text.secondary};
  padding: ${({ theme }) => `${theme.spacing[1]} ${theme.spacing[2]}`};
  border-radius: ${({ theme }) => theme.borderRadius.full};
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
`;

function ResolutionManagement({ user }) {
  const { t } = useTranslation('setup');
  const [activeTab, setActiveTab] = useState(null); // The first tab the person may see, until one is chosen
  const [searchQuery, setSearchQuery] = useState('');
  const [messages, setMessages] = useState({ error: '', success: '' });

  const canManageProblems = hasPermission(user, 'MANAGE_PROBLEMS');
  const canManageResolution = hasPermission(user, 'MANAGE_RESOLUTION_OPTIONS');

  // What the lists say back to the person, shown at the top of the page
  const feedback = useMemo(() => ({
    clear: () => setMessages({ error: '', success: '' }),
    error: text => setMessages(prev => ({ ...prev, error: text })),
    success: (text) => {
      setMessages(prev => ({ ...prev, success: text }));
      setTimeout(() => setMessages(prev => ({ ...prev, success: '' })), SUCCESS_MS);
    }
  }), []);

  const problems = useProblemList({ enabled: canManageProblems, feedback });
  const rootCauses = useOptionList(ROOT_CAUSES, { enabled: canManageResolution, feedback });
  const actionsTaken = useOptionList(ACTIONS_TAKEN, { enabled: canManageResolution, feedback });
  const longTermReasons = useOptionList(LONG_TERM_REASONS, { enabled: canManageResolution, feedback });
  const optionLists = [rootCauses, actionsTaken, longTermReasons];
  const { kinds: callKinds } = useCallKinds();

  const visibleTabs = [
    ...(canManageProblems
      ? [{ key: 'problems', label: t('resolutionManagement.problemCategories'), icon: AlertTriangle, count: problems.items.length }]
      : []),
    // What the floor can send beside a problem
    ...(canManageProblems ? [{ key: 'callKinds', label: t('callKinds.tab'), icon: Megaphone, count: callKinds.length }] : []),
    ...(canManageResolution
      ? optionLists.map(list => ({ key: list.key, label: t(list.words.tab), icon: list.icon, count: list.items.length }))
      : [])
  ];

  const currentTab = activeTab && visibleTabs.some(tab => tab.key === activeTab)
    ? activeTab
    : visibleTabs[0]?.key || 'problems';
  const openList = optionLists.find(list => list.key === currentTab);

  const refreshAll = useCallback(() => {
    if (canManageProblems) problems.refetch();
    if (canManageResolution) {
      rootCauses.refetch();
      actionsTaken.refetch();
      longTermReasons.refetch();
    }
  }, [canManageProblems, canManageResolution, problems.refetch, rootCauses.refetch, actionsTaken.refetch, longTermReasons.refetch]); // eslint-disable-line react-hooks/exhaustive-deps

  const isLoading = problems.loading || optionLists.some(list => list.loading);

  if (isLoading) {
    return (
      <PageContainer>
        <Content>
          <PageTitle>{t('resolutionManagement.issueConfiguration')}</PageTitle>
          <DashboardContainer>
            <LoadingSpinner message={t('resolutionManagement.loadingConfiguration')} />
          </DashboardContainer>
        </Content>
      </PageContainer>
    );
  }

  return (
    <PageContainer>
      <Content>
        <PageTitle>{t('resolutionManagement.issueConfiguration')}</PageTitle>

        {messages.error && (
          <ErrorMessage role="alert">
            {messages.error}
          </ErrorMessage>
        )}

        {messages.success && (
          <SuccessMessage role="alert">
            {messages.success}
          </SuccessMessage>
        )}

        <DashboardContainer>
          <MainContent>
            <DashboardSection>
              <ActionButtons>
                <StyledButton onClick={refreshAll} $variant="outline">
                  <RefreshCw size={16} />
                  {t('resolutionManagement.refresh')}
                </StyledButton>
              </ActionButtons>

              <SectionHeader>
                <Activity size={20} />
                <SectionTitle>{t('resolutionManagement.overview')}</SectionTitle>
              </SectionHeader>

              <StatsGrid>
                {canManageProblems && (
                  <>
                    <StatCardComponent
                      title={t('resolutionManagement.totalProblems')}
                      value={problems.items.length}
                      icon={List}
                      variant="blue"
                      subtitle={t('resolutionManagement.active', { active: problems.activeCount })}
                    />
                    <StatCardComponent
                      title={t('resolutionManagement.addedThisMonth')}
                      value={problems.addedThisMonth}
                      icon={Calendar}
                      variant="green"
                      subtitle={t('resolutionManagement.recentAdditions')}
                    />
                  </>
                )}
                {canManageResolution && (
                  <>
                    <StatCardComponent
                      title={t(rootCauses.words.tab)}
                      value={rootCauses.items.length}
                      icon={rootCauses.icon}
                      variant={canManageProblems ? 'purple' : 'blue'}
                      subtitle={t('resolutionManagement.active', { active: rootCauses.activeCount })}
                    />
                    <StatCardComponent
                      title={t(actionsTaken.words.tab)}
                      value={actionsTaken.items.length}
                      icon={actionsTaken.icon}
                      variant="green"
                      subtitle={t('resolutionManagement.active', { active: actionsTaken.activeCount })}
                    />
                    <StatCardComponent
                      title={t(longTermReasons.words.tab)}
                      value={longTermReasons.items.length}
                      icon={longTermReasons.icon}
                      variant="purple"
                      subtitle={t('resolutionManagement.active', { active: longTermReasons.activeCount })}
                    />
                    <StatCardComponent
                      title={t('resolutionManagement.inactiveOptions')}
                      value={optionLists.reduce((sum, list) => sum + list.inactiveCount, 0)}
                      icon={XCircle}
                      variant="orange"
                      subtitle={t('resolutionManagement.hiddenFromUsers')}
                    />
                  </>
                )}
              </StatsGrid>

              <TabContainer>
                {visibleTabs.map((tab) => {
                  const Icon = tab.icon;
                  return (
                    <Tab
                      key={tab.key}
                      $isActive={currentTab === tab.key}
                      onClick={() => { setActiveTab(tab.key); setSearchQuery(''); }}
                    >
                      <Icon size={18} />
                      {tab.label}
                      <TabBadge $isActive={currentTab === tab.key}>{tab.count}</TabBadge>
                    </Tab>
                  );
                })}
              </TabContainer>

              {currentTab === 'callKinds' && <CallKindsTab />}

              {/* Reported in a person's own words: for the keeper of the list to make problems of */}
              {currentTab === 'problems' && canManageProblems && <UnlistedReports problems={problems.items} onNamed={problems.refetch} />}

              {currentTab === 'problems' && (
                <ProblemsTab list={problems} search={searchQuery} onSearch={setSearchQuery} />
              )}

              {openList && (
                <OptionListTab key={openList.key} list={openList} search={searchQuery} onSearch={setSearchQuery} />
              )}
            </DashboardSection>

            {/* What a problem can belong to that is not a thing in the plant (asked at resolve and defer) */}
            {canManageResolution && <BelongsToChoices />}
          </MainContent>
        </DashboardContainer>
      </Content>
    </PageContainer>
  );
}

ResolutionManagement.propTypes = {
  user: PropTypes.object
};

export default ResolutionManagement;
