// client/src/components/app/UserStats/UserStats.js
// User Performance Statistics Page
// Shows current user's stats and direct reports stats (or all users for HR admins)
// Users with MANAGE_USERS permission get an additional Activity Tracking tab

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import PropTypes from 'prop-types';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import {
  User,
  ChevronRight
} from 'lucide-react';
import UserActivityTab from './UserActivityTab';
import { api, ApiError } from '../../../utils/apiClient';
import { hasPermission } from '../../../utils/permissions';
import { formatDurationMs, getDateRangeLabel } from '../../../utils/statsUtils';
import { usePlantSettings } from '../context/PlantSettingsContext';

// Import common components
import {
  PageContainer,
  Content,
  PageTitle,
  ErrorMessage,
  DashboardContainer,
  Badge,
  LoadingContainer,
  // Shared filter components
  FilterBar,
  FilterGroup,
  FilterLabel,
  CollapsibleFilterBar,
  SearchableFilterSelect,
  Button,
  StatsContainer,
  StatCardComponent,
  ListContainer,
  ListItemCard,
  SecondaryText,
  SearchBox,
  EmptyState,
  // Common Tab components
  TabContainer,
  TabList,
  Tab,
  TabContent,
  // Section Card components
  SectionCard,
  SectionCardHeader,
  SectionCardTitle,
  SectionCardContent
} from '../common';
import { pressable } from '../../../utils/pressable';

// ==================== STYLED COMPONENTS (Only truly unique/extended ones) ====================

// Team Member Row - unique expandable list item pattern
const TeamMemberRow = styled(ListItemCard)`
  overflow: hidden;
  padding: 0;
`;

const TeamMemberHeader = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: ${({ theme }) => theme.spacing[3]};
  cursor: pointer;
  transition: background-color ${({ theme }) => theme.transitions.base};
  flex-wrap: wrap;
  gap: ${({ theme }) => theme.spacing[2]};

  &:hover {
    background-color: ${({ theme }) => theme.colors.neutral.background.main};
  }

  @media (min-width: ${({ theme }) => theme.breakpoints.sm}) {
    padding: ${({ theme }) => `${theme.spacing[3]} ${theme.spacing[4]}`};
  }
`;

const TeamMemberInfo = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  flex: 1;
  min-width: 0;

  @media (min-width: ${({ theme }) => theme.breakpoints.sm}) {
    gap: ${({ theme }) => theme.spacing[3]};
  }
`;

const UserAvatar = styled.div`
  width: 36px;
  height: 36px;
  border-radius: ${({ theme }) => theme.borderRadius.full};
  background-color: ${({ theme }) => theme.colors.primary.main}15;
  color: ${({ theme }) => theme.colors.primary.text};
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;

  @media (min-width: ${({ theme }) => theme.breakpoints.sm}) {
    width: 40px;
    height: 40px;
  }
`;

const TeamMemberDetails = styled.div`
  flex: 1;
  min-width: 0;
`;

const TeamMemberName = styled.div`
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;

  @media (min-width: ${({ theme }) => theme.breakpoints.sm}) {
    font-size: ${({ theme }) => theme.typography.fontSizes.base};
  }
`;

const TeamMemberRole = styled(SecondaryText)`
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
`;

const TeamMemberStats = styled.div`
  display: none;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[3]};

  @media (min-width: ${({ theme }) => theme.breakpoints.md}) {
    display: flex;
    gap: ${({ theme }) => theme.spacing[4]};
  }
`;

const StatItem = styled.div`
  text-align: center;
  min-width: 50px;

  @media (min-width: ${({ theme }) => theme.breakpoints.sm}) {
    min-width: 60px;
  }
`;

const StatItemValue = styled.div`
  font-size: ${({ theme }) => theme.typography.fontSizes.base};
  font-weight: ${({ theme }) => theme.typography.fontWeights.bold};
  color: ${({ theme, $variant }) => {
    switch ($variant) {
      case 'success': return theme.colors.status.success;
      case 'warning': return theme.colors.status.warning;
      case 'error': return theme.colors.status.error;
      default: return theme.colors.neutral.text.primary;
    }
  }};

  @media (min-width: ${({ theme }) => theme.breakpoints.sm}) {
    font-size: ${({ theme }) => theme.typography.fontSizes.lg};
  }
`;

const StatItemLabel = styled(SecondaryText)`
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
`;

const ExpandIcon = styled.div`
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  transition: transform ${({ theme }) => theme.transitions.base};
  transform: ${({ $expanded }) => $expanded ? 'rotate(90deg)' : 'rotate(0)'};
`;

const TeamMemberExpanded = styled.div`
  padding: ${({ theme }) => theme.spacing[3]};
  background-color: ${({ theme }) => theme.colors.neutral.background.main};
  border-top: 1px solid ${({ theme }) => theme.colors.neutral.border.light};

  @media (min-width: ${({ theme }) => theme.breakpoints.sm}) {
    padding: ${({ theme }) => theme.spacing[4]};
  }
`;

const ExpandedSection = styled.div`
  margin-bottom: ${({ theme }) => theme.spacing[3]};

  &:last-child {
    margin-bottom: 0;
  }

  @media (min-width: ${({ theme }) => theme.breakpoints.sm}) {
    margin-bottom: ${({ theme }) => theme.spacing[4]};
  }
`;

const ExpandedSectionTitle = styled.h4`
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  margin: 0 0 ${({ theme }) => theme.spacing[2]} 0;
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};

  @media (min-width: ${({ theme }) => theme.breakpoints.sm}) {
    margin-bottom: ${({ theme }) => theme.spacing[3]};
  }
`;


// ==================== MAIN COMPONENT ====================

const UserStats = ({ user }) => {
  const { t } = useTranslation('common');
  // Check if user has MANAGE_USERS permission for Activity tab
  // Other people's numbers and the activity tab are a plant choice, off by default (Plant
  // Settings). With it off this page is the person's own numbers only.
  const { options } = usePlantSettings();
  const teamStatsOn = options?.activityStats === true;
  const canManageUsers = useMemo(() =>
    teamStatsOn && hasPermission(user, 'MANAGE_USERS')
  , [user, teamStatsOn]);

  // Tab state
  const [activeTab, setActiveTab] = useState('performance');

  // State
  const [dateRange, setDateRange] = useState('30');
  const [roleFilter, setRoleFilter] = useState('all');
  const [sortBy, setSortBy] = useState('name');
  const [sortOrder, setSortOrder] = useState('asc');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedUsers, setExpandedUsers] = useState({});

  // Fetch data
  const fetchData = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);

      if (!teamStatsOn) {
        const mine = await api.userStats.getMyStats({ dateRange });
        setData({ currentUser: mine.data, directReports: null, isAdmin: false, availableRoles: [] });
        return;
      }

      const response = await api.userStats.getTeamStats({
        dateRange,
        roleId: roleFilter,
        sortBy,
        sortOrder
      });
      setData(response.data);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t('userStats.failedToLoadStatistics'));
    } finally {
      setLoading(false);
    }
  }, [dateRange, roleFilter, sortBy, sortOrder, t, teamStatsOn]);

  // Fetch on mount and when filters change
  useEffect(() => {
    fetchData();
  }, [fetchData]);

  // Handlers
  const handleDateRangeChange = (e) => setDateRange(e.target.value);
  const handleRoleFilterChange = (e) => setRoleFilter(e.target.value);
  const handleSortByChange = (e) => {
    const newSortBy = e.target.value;
    setSortBy(newSortBy);
    setSortOrder(newSortBy === 'name' ? 'asc' : 'desc');
  };
  const handleSortOrderChange = (e) => setSortOrder(e.target.value);

  const toggleUserExpanded = useCallback((userId) => {
    setExpandedUsers(prev => ({
      ...prev,
      [userId]: !prev[userId]
    }));
  }, []);

  // Filter direct reports by search
  const filteredDirectReports = useMemo(() => {
    if (!data?.directReports) return [];
    if (!searchQuery) return data.directReports;
    
    const query = searchQuery.toLowerCase();
    return data.directReports.filter(report => 
      report.user.name?.toLowerCase().includes(query) ||
      report.user.role?.toLowerCase().includes(query) ||
      report.user.email?.toLowerCase().includes(query)
    );
  }, [data?.directReports, searchQuery]);

  const hasFiltersApplied = roleFilter !== 'all' || searchQuery;

  // Calculate active filter count for CollapsibleFilterBar badge
  const activeFilterCount = useMemo(() => {
    let count = 0;
    if (dateRange !== '30') count++;
    if (roleFilter !== 'all') count++;
    if (sortBy !== 'name') count++;
    if (sortOrder !== 'asc') count++;
    return count;
  }, [dateRange, roleFilter, sortBy, sortOrder]);

  // Render loading state
  if (loading) {
    return (
      <PageContainer>
        <Content>
          <DashboardContainer>
            <LoadingContainer>{t('userStats.loadingStatistics')}</LoadingContainer>
          </DashboardContainer>
        </Content>
      </PageContainer>
    );
  }

  // Render error state
  if (error) {
    return (
      <PageContainer>
        <Content>
          <DashboardContainer>
            <ErrorMessage>{error}</ErrorMessage>
            <Button onClick={() => fetchData()}>{t('userStats.retry')}</Button>
          </DashboardContainer>
        </Content>
      </PageContainer>
    );
  }

  const { currentUser, directReports, isAdmin, availableRoles } = data || {};

  return (
    <PageContainer>
      <Content>
        <DashboardContainer>
          {/* Page Header */}
          <PageTitle>
            {canManageUsers && activeTab === 'activity'
              ? t('userStats.userActivityTracking')
              : t('userStats.performanceStatistics')
            }
          </PageTitle>

          {/* Tabs - Using common Tab components */}
          {canManageUsers && (
            <TabContainer>
              <TabList>
                <Tab 
                  $active={activeTab === 'performance'}
                  onClick={() => setActiveTab('performance')}
                >
                  {t('userStats.performanceStats')}
                </Tab>
                <Tab 
                  $active={activeTab === 'activity'}
                  onClick={() => setActiveTab('activity')}
                >
                  {t('userStats.activityTracking')}
                </Tab>
              </TabList>
            </TabContainer>
          )}

          {/* Tab Content */}
          <TabContent>
            {canManageUsers && activeTab === 'activity' ? (
              <UserActivityTab user={user} />
            ) : (
              <>
                {/* Filters - Collapsible */}
                <CollapsibleFilterBar
                  title={t('userStats.filters')}
                  activeFilterCount={activeFilterCount}
                >
                  <FilterBar>
                    <FilterGroup>
                      <FilterLabel>{t('userStats.timePeriod')}</FilterLabel>
                      <SearchableFilterSelect
                        value={dateRange}
                        onChange={handleDateRangeChange}
                        options={[
                          { value: '7', label: t('userStats.last7Days') },
                          { value: '30', label: t('userStats.last30Days') },
                          { value: '90', label: t('userStats.last90Days') },
                          { value: '365', label: t('userStats.lastYear') },
                          { value: 'all', label: t('userStats.allTime') }
                        ]}
                        showAllOption={false}
                        placeholder={t('userStats.selectTimePeriod')}
                      />
                    </FilterGroup>

                    {isAdmin && availableRoles && availableRoles.length > 0 && (
                      <FilterGroup>
                        <FilterLabel>{t('userStats.role')}</FilterLabel>
                        <SearchableFilterSelect
                          value={roleFilter}
                          onChange={handleRoleFilterChange}
                          options={availableRoles.map(role => ({ value: role.id, label: role.name }))}
                          allLabel={t('userStats.allRoles')}
                          allValue="all"
                          placeholder={t('userStats.searchRoles')}
                        />
                      </FilterGroup>
                    )}

                    <FilterGroup>
                      <FilterLabel>{t('userStats.sortBy')}</FilterLabel>
                      <SearchableFilterSelect
                        value={sortBy}
                        onChange={handleSortByChange}
                        options={[
                          { value: 'name', label: t('userStats.name') },
                          { value: 'issuesReported', label: t('userStats.issuesReported') },
                          { value: 'issuesResolved', label: t('userStats.issuesResolved') },
                          { value: 'qualityIssuesResolved', label: t('userStats.qualityIssues') }
                        ]}
                        showAllOption={false}
                        placeholder={t('userStats.selectSortField')}
                      />
                    </FilterGroup>

                    <FilterGroup>
                      <FilterLabel>{t('userStats.order')}</FilterLabel>
                      <SearchableFilterSelect
                        value={sortOrder}
                        onChange={handleSortOrderChange}
                        options={[
                          { value: 'asc', label: t('userStats.ascending') },
                          { value: 'desc', label: t('userStats.descending') }
                        ]}
                        showAllOption={false}
                        placeholder={t('userStats.selectOrder')}
                      />
                    </FilterGroup>
                  </FilterBar>
                </CollapsibleFilterBar>

                {/* Summary Stats - Using StatCardComponent from common */}
                {currentUser && (
                  <>
                    <StatsContainer>
                      <StatCardComponent
                        title={t('userStats.issuesReported')}
                        value={currentUser.stats.issuesReported}
                        variant="info"
                        subtitle={currentUser.stats.reportedRank
                          ? t('userStats.rankOf', { reportedRank: currentUser.stats.reportedRank, totalUsersReported: currentUser.stats.totalUsersReported })
                          : t('userStats.noRankingYet')}
                      />
                      <StatCardComponent
                        title={t('userStats.issuesResolved')}
                        value={currentUser.stats.issuesResolved}
                        variant="success"
                        subtitle={currentUser.stats.resolvedRank
                          ? t('userStats.rankOf2', { resolvedRank: currentUser.stats.resolvedRank, totalUsersResolved: currentUser.stats.totalUsersResolved })
                          : t('userStats.noRankingYet')}
                      />
                      <StatCardComponent
                        title={t('userStats.qualityIssues')}
                        value={currentUser.stats.qualityIssuesResolved}
                        variant="warning"
                        subtitle={t('userStats.issuesWithQualityHolds')}
                      />
                      <StatCardComponent
                        title={t('userStats.avgResolutionTime')}
                        value={formatDurationMs(currentUser.stats.avgResolutionTimeMs)}
                        variant="info"
                        subtitle={t('userStats.timeToResolveIssues')}
                      />
                    </StatsContainer>
                    <SecondaryText style={{ textAlign: 'right', marginTop: '-12px', marginBottom: '16px' }}>
                      {t('userStats.yourStatisticsFor', { value: getDateRangeLabel(dateRange).toLowerCase() })}
                    </SecondaryText>
                  </>
                )}

                {/* Direct Reports / All Users Section */}
                {teamStatsOn && (
                <SectionCard>
                  <SectionCardHeader>
                    <SectionCardTitle>
                      {isAdmin ? t('userStats.allUsers') : t('userStats.directReports')}
                      {isAdmin && <Badge $variant="info">{t('userStats.adminView')}</Badge>}
                    </SectionCardTitle>
                    <SecondaryText>
                      {t('userStats.userCount', { count: filteredDirectReports.length })}
                      {hasFiltersApplied && data?.summary?.totalViewableUsers !== filteredDirectReports.length &&
                        t('userStats.filteredFrom', { totalViewableUsers: data?.summary?.totalViewableUsers || 0 })
                      }
                    </SecondaryText>
                  </SectionCardHeader>
                  <SectionCardContent>
                    {/* Search filter - using SearchBox from common */}
                    {directReports && directReports.length > 3 && (
                      <SearchBox
                        placeholder={t('userStats.searchTeamMembers')}
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        maxWidth="300px"
                        margin={3}
                      />
                    )}

                    {filteredDirectReports.length === 0 ? (
                      <EmptyState
                        message={directReports?.length === 0
                          ? t('userStats.youDonTHaveAny')
                          : t('userStats.noTeamMembersMatchYour')
                        }
                      >
                        {hasFiltersApplied && (
                          <Button
                            $variant="secondary"
                            onClick={() => { setRoleFilter('all'); setSearchQuery(''); }}
                            style={{ marginTop: '12px' }}
                          >
                            {t('userStats.clearFilters')}
                          </Button>
                        )}
                      </EmptyState>
                    ) : (
                      <ListContainer>
                        {filteredDirectReports.map((report) => {
                          const isExpanded = expandedUsers[report.user._id];

                          return (
                            <TeamMemberRow key={report.user._id}>
                              <TeamMemberHeader {...pressable(() => toggleUserExpanded(report.user._id))}>
                                <TeamMemberInfo>
                                  <UserAvatar>
                                    <User size={20} />
                                  </UserAvatar>
                                  <TeamMemberDetails>
                                    <TeamMemberName>{report.user.name}</TeamMemberName>
                                    <TeamMemberRole>{report.user.role || t('userStats.noRole')}</TeamMemberRole>
                                  </TeamMemberDetails>
                                </TeamMemberInfo>

                                <TeamMemberStats>
                                  <StatItem>
                                    <StatItemValue>{report.stats.issuesReported}</StatItemValue>
                                    <StatItemLabel>{t('userStats.reported')}</StatItemLabel>
                                  </StatItem>
                                  <StatItem>
                                    <StatItemValue $variant="success">{report.stats.issuesResolved}</StatItemValue>
                                    <StatItemLabel>{t('userStats.resolved')}</StatItemLabel>
                                  </StatItem>
                                  <StatItem>
                                    <StatItemValue>{report.stats.qualityIssuesResolved}</StatItemValue>
                                    <StatItemLabel>{t('userStats.quality')}</StatItemLabel>
                                  </StatItem>
                                </TeamMemberStats>

                                <ExpandIcon $expanded={isExpanded}>
                                  <ChevronRight size={20} />
                                </ExpandIcon>
                              </TeamMemberHeader>

                              {isExpanded && (
                                <TeamMemberExpanded>
                                  <ExpandedSection>
                                    <ExpandedSectionTitle>
                                      {t('userStats.performanceDetails', { date: getDateRangeLabel(dateRange) })}
                                    </ExpandedSectionTitle>
                                    <StatsContainer>
                                      <StatCardComponent
                                        title={t('userStats.reported')}
                                        value={report.stats.issuesReported}
                                        variant="info"
                                        subtitle={report.stats.reportedRank ? `#${report.stats.reportedRank}` : undefined}
                                      />
                                      <StatCardComponent
                                        title={t('userStats.resolved')}
                                        value={report.stats.issuesResolved}
                                        variant="success"
                                        subtitle={report.stats.resolvedRank ? `#${report.stats.resolvedRank}` : undefined}
                                      />
                                      <StatCardComponent
                                        title={t('userStats.qualityIssues')}
                                        value={report.stats.qualityIssuesResolved}
                                        variant="warning"
                                      />
                                      <StatCardComponent
                                        title={t('userStats.avgResolution')}
                                        value={formatDurationMs(report.stats.avgResolutionTimeMs)}
                                        variant="info"
                                      />
                                    </StatsContainer>
                                  </ExpandedSection>
                                </TeamMemberExpanded>
                              )}
                            </TeamMemberRow>
                          );
                        })}
                      </ListContainer>
                    )}
                  </SectionCardContent>
                </SectionCard>
                )}
              </>
            )}
          </TabContent>
        </DashboardContainer>
      </Content>
    </PageContainer>
  );
};

UserStats.propTypes = {
  user: PropTypes.shape({
    id: PropTypes.string.isRequired,
    name: PropTypes.string.isRequired,
    email: PropTypes.string.isRequired,
    permissions: PropTypes.array
  }).isRequired
};

export default UserStats;
