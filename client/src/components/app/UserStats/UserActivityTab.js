// client/src/components/app/UserStats/UserActivityTab.js
// Activity Tracking Dashboard for users with MANAGE_USERS permission
// Shows user engagement metrics, inactive users, and activity trends

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import PropTypes from 'prop-types';
import styled, { useTheme } from 'styled-components';
import { useTranslation } from 'react-i18next';
import {
  Monitor,
  Smartphone,
  Tablet,
  User,
  ChevronUp,
  ChevronDown
} from 'lucide-react';
import { api, ApiError } from '../../../utils/apiClient';
import websocketClient from '../../../utils/websocketClient';
import { getDateRangeLabel } from '../../../utils/statsUtils';

// Import common components
import {
  Badge,
  LoadingContainer,
  ListContainer,
  ListItemCard,
  // Shared filter components
  FilterBar,
  FilterGroup,
  FilterLabel,
  CollapsibleFilterBar,
  SearchableFilterSelect,
  Button,
  StatsContainer,
  StatCardComponent,
  SecondaryText,
  SortControl,
  SortSelect,
  SortButton,
  EmptyState,
  MessageBanner,
  // Section Card components
  SectionCard,
  SectionCardHeader,
  SectionCardTitle,
  SectionCardHeaderControls,
  SectionCardContent
} from '../common';
import i18n from '../../../i18n';

// ==================== STYLED COMPONENTS (Only truly unique ones) ====================

// Extended stats grid for 5-column layout on large screens
const ActivityStatsGrid = styled(StatsContainer)`
  grid-template-columns: repeat(2, 1fr);

  @media (min-width: ${({ theme }) => theme.breakpoints.md}) {
    grid-template-columns: repeat(3, 1fr);
  }

  @media (min-width: ${({ theme }) => theme.breakpoints.lg}) {
    grid-template-columns: repeat(5, 1fr);
  }
`;

// User row extending ListItemCard with flex layout
const UserRow = styled(ListItemCard)`
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: ${({ theme }) => theme.spacing[2]};

  @media (min-width: ${({ theme }) => theme.breakpoints.md}) {
    flex-wrap: nowrap;
  }
`;

const UserInfo = styled.div`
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
  width: 32px;
  height: 32px;
  border-radius: ${({ theme }) => theme.borderRadius.full};
  background-color: ${({ theme, $color }) => {
    switch ($color) {
      case 'success': return theme.colors.status.success + '15';
      case 'warning': return theme.colors.status.warning + '15';
      case 'error': return theme.colors.status.error + '15';
      default: return theme.colors.primary.main + '15';
    }
  }};
  color: ${({ theme, $color }) => {
    switch ($color) {
      case 'success': return theme.colors.status.success;
      case 'warning': return theme.colors.status.warning;
      case 'error': return theme.colors.status.error;
      default: return theme.colors.primary.text;
    }
  }};
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;

  @media (min-width: ${({ theme }) => theme.breakpoints.sm}) {
    width: 36px;
    height: 36px;
  }
`;

const UserDetails = styled.div`
  display: flex;
  flex-direction: column;
  min-width: 0;
`;

const UserName = styled.div`
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;

  @media (min-width: ${({ theme }) => theme.breakpoints.sm}) {
    font-size: ${({ theme }) => theme.typography.fontSizes.base};
  }
`;

const UserMeta = styled(SecondaryText)`
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
`;

const UserStatsDisplay = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[3]};
  width: 100%;
  justify-content: flex-end;

  @media (min-width: ${({ theme }) => theme.breakpoints.md}) {
    width: auto;
    gap: ${({ theme }) => theme.spacing[4]};
  }
`;

const UserStatItem = styled.div`
  text-align: right;
  min-width: 60px;

  @media (min-width: ${({ theme }) => theme.breakpoints.sm}) {
    min-width: 80px;
  }
`;

const UserStatValue = styled.div`
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
  color: ${({ theme }) => theme.colors.neutral.text.primary};

  @media (min-width: ${({ theme }) => theme.breakpoints.sm}) {
    font-size: ${({ theme }) => theme.typography.fontSizes.base};
  }
`;

const UserStatLabel = styled(SecondaryText)`
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
`;

// Chart components
const ChartContainer = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.spacing[2]};
`;

const ChartBar = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
`;

const ChartBarLabel = styled(SecondaryText)`
  width: 50px;
  text-align: right;
  flex-shrink: 0;

  @media (min-width: ${({ theme }) => theme.breakpoints.sm}) {
    width: 80px;
  }
`;

const ChartBarTrack = styled.div`
  flex: 1;
  height: 20px;
  background: ${({ theme }) => theme.colors.neutral.background.main};
  border-radius: ${({ theme }) => theme.borderRadius.sm};
  overflow: hidden;

  @media (min-width: ${({ theme }) => theme.breakpoints.sm}) {
    height: 24px;
  }
`;

const ChartBarFill = styled.div`
  height: 100%;
  background: ${({ theme }) => theme.colors.primary.main};
  border-radius: ${({ theme }) => theme.borderRadius.sm};
  width: ${({ $percent }) => `${$percent}%`};
  transition: width 0.3s ease;
`;

const ChartBarValue = styled(SecondaryText)`
  width: 80px;
  flex-shrink: 0;
  display: none;

  @media (min-width: ${({ theme }) => theme.breakpoints.sm}) {
    display: block;
  }
`;

// Currently Active chips
const ActiveUsersList = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: ${({ theme }) => theme.spacing[2]};
`;

const ActiveUserChip = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[1]};
  padding: ${({ theme }) => `${theme.spacing[1]} ${theme.spacing[2]}`};
  background: ${({ theme }) => theme.colors.status.success}15;
  border: 1px solid ${({ theme }) => theme.colors.status.success}30;
  border-radius: ${({ theme }) => theme.borderRadius.full};
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};

  @media (min-width: ${({ theme }) => theme.breakpoints.sm}) {
    gap: ${({ theme }) => theme.spacing[2]};
    padding: ${({ theme }) => `${theme.spacing[1]} ${theme.spacing[3]}`};
    font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  }
`;

const ActiveDot = styled.div`
  width: 6px;
  height: 6px;
  border-radius: ${({ theme }) => theme.borderRadius.full};
  background: ${({ theme }) => theme.colors.status.success};

  @media (min-width: ${({ theme }) => theme.breakpoints.sm}) {
    width: 8px;
    height: 8px;
  }
`;

const DeviceIcon = styled.span`
  display: flex;
  align-items: center;
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
`;


// ==================== HELPER FUNCTIONS ====================

const getDeviceIcon = (deviceType) => {
  switch (deviceType) {
    case 'mobile': return <Smartphone size={14} />;
    case 'tablet': return <Tablet size={14} />;
    case 'desktop': return <Monitor size={14} />;
    default: return <Monitor size={14} />;
  }
};

/**
 * Generic sort function for user data arrays
 * @param {Array} data - Array of user objects to sort
 * @param {string} field - Field name to sort by
 * @param {string} order - 'asc' or 'desc'
 * @param {Object} specialCases - Optional mapping of field names to value extractors for special handling
 */
const sortUserData = (data, field, order, specialCases = {}) => {
  return [...data].sort((a, b) => {
    let aVal, bVal;
    
    if (specialCases[field]) {
      aVal = specialCases[field](a);
      bVal = specialCases[field](b);
    } else {
      aVal = a[field] || 0;
      bVal = b[field] || 0;
    }
    
    return order === 'desc' ? bVal - aVal : aVal - bVal;
  });
};

/**
 * Reusable SortControls component for card headers
 */
const SortControls = ({ sort, setSort, options }) => (
  <SortControl>
    <SortSelect 
      value={sort.field} 
      onChange={(e) => setSort(prev => ({ ...prev, field: e.target.value }))}
    >
      {options.map(opt => (
        <option key={opt.value} value={opt.value}>{opt.label}</option>
      ))}
    </SortSelect>
    <SortButton 
      $active={sort.order === 'desc'}
      onClick={() => setSort(prev => ({ ...prev, order: 'desc' }))}
      title={i18n.t('common:userActivityTab.descending')}
    >
      <ChevronDown size={14} />
    </SortButton>
    <SortButton 
      $active={sort.order === 'asc'}
      onClick={() => setSort(prev => ({ ...prev, order: 'asc' }))}
      title={i18n.t('common:userActivityTab.ascending')}
    >
      <ChevronUp size={14} />
    </SortButton>
  </SortControl>
);

SortControls.propTypes = {
  sort: PropTypes.shape({ field: PropTypes.string, order: PropTypes.oneOf(['asc', 'desc']) }).isRequired,
  setSort: PropTypes.func.isRequired,
  options: PropTypes.arrayOf(PropTypes.shape({ value: PropTypes.string, label: PropTypes.string })).isRequired
};

// Sort options configurations
const RANKINGS_SORT_OPTIONS = [
  { value: 'totalActiveTimeMs', get label() { return i18n.t('common:userActivityTab.activeTime'); } },
  { value: 'totalSessions', get label() { return i18n.t('common:userActivityTab.sessions'); } },
  { value: 'daysActive', get label() { return i18n.t('common:userActivityTab.daysActive'); } }
];

const CONCERNS_SORT_OPTIONS = [
  { value: 'daysSinceActive', get label() { return i18n.t('common:userActivityTab.daysSinceActive'); } }
];

const STALE_LOGINS_SORT_OPTIONS = [
  { value: 'daysSinceLogin', get label() { return i18n.t('common:userActivityTab.daysSinceLogin'); } },
  { value: 'loginCount', get label() { return i18n.t('common:userActivityTab.loginCount'); } }
];

// ==================== MAIN COMPONENT ====================

const UserActivityTab = ({ user }) => {
  const { t } = useTranslation('common');
  const theme = useTheme();

  // State
  const [dateRange, setDateRange] = useState('30');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Sort state for each section
  const [rankingsSort, setRankingsSort] = useState({ field: 'totalActiveTimeMs', order: 'desc' });
  const [concernsSort, setConcernsSort] = useState({ field: 'daysSinceActive', order: 'desc' });
  const [staleLoginsSort, setStaleLoginsSort] = useState({ field: 'daysSinceLogin', order: 'desc' });
  
  // Role filter (applies to all 3 sections)
  const [roleFilter, setRoleFilter] = useState('all');

  // Fetch data
  const fetchData = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);

      const response = await api.activity.admin.getSummary({ dateRange });
      setData(response.data);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t('userActivityTab.failedToLoadActivityData'));
    } finally {
      setLoading(false);
    }
  }, [dateRange, t]);

  // Fetch on mount and when filters change
  useEffect(() => {
    fetchData();
  }, [fetchData]);

  // WebSocket: Subscribe to Activity dashboard updates for real-time sync
  useEffect(() => {
    websocketClient.joinActivityDashboard();

    const handleRealTimeUpdate = (update) => {
      const activityEvents = [
        'USER_ACTIVITY_SESSION_STARTED',
        'USER_ACTIVITY_SESSION_ENDED',
        'USER_ACTIVITY_UPDATED'
      ];

      if (activityEvents.includes(update.type)) {
        fetchData();
      }
    };

    websocketClient.on('realtime:update', handleRealTimeUpdate);

    return () => {
      websocketClient.leaveActivityDashboard();
      websocketClient.off('realtime:update', handleRealTimeUpdate);
    };
  }, [fetchData]);

  // Handlers
  const handleDateRangeChange = (e) => setDateRange(e.target.value);
  const handleRoleFilterChange = (e) => setRoleFilter(e.target.value);

  // Calculate active filter count for CollapsibleFilterBar badge
  const activeFilterCount = useMemo(() => {
    let count = 0;
    if (dateRange !== '30') count++;
    if (roleFilter !== 'all') count++;
    return count;
  }, [dateRange, roleFilter]);

  // Calculate max value for chart scaling
  const maxDailyTime = useMemo(() => {
    if (!data?.dailyTrends?.length) return 0;
    return Math.max(...data.dailyTrends.map(d => d.totalActiveTimeMs || 0));
  }, [data?.dailyTrends]);

  // Filter by role helper
  const filterByRole = useCallback((users) => {
    if (roleFilter === 'all') return users;
    return users.filter(u => {
      const userRoleId = u.userRoleId?.toString() || u.userRoleId;
      return userRoleId === roleFilter;
    });
  }, [roleFilter]);

  // Sorted user rankings
  const sortedUserStats = useMemo(() => {
    if (!data?.userStats) return [];
    const filtered = filterByRole(data.userStats);
    return sortUserData(filtered, rankingsSort.field, rankingsSort.order);
  }, [data?.userStats, rankingsSort, filterByRole]);

  // Sorted inactive users (combines inactive + never active)
  const sortedConcernUsers = useMemo(() => {
    const inactive = (data?.inactiveUsers || []).map(u => ({ ...u, type: 'inactive' }));
    const never = (data?.neverActiveUsers || []).map(u => ({ ...u, type: 'never', daysSinceActive: Infinity }));
    const combined = [...inactive, ...never];
    const filtered = filterByRole(combined);
    return sortUserData(filtered, concernsSort.field, concernsSort.order);
  }, [data?.inactiveUsers, data?.neverActiveUsers, concernsSort, filterByRole]);

  // Sorted stale logins
  const sortedStaleLogins = useMemo(() => {
    if (!data?.staleLoginUsers) return [];
    const filtered = filterByRole(data.staleLoginUsers);
    // Special case: neverLoggedIn users should sort to top when sorting by daysSinceLogin desc
    const specialCases = {
      daysSinceLogin: (u) => u.neverLoggedIn ? Infinity : (u.daysSinceLogin || 0)
    };
    return sortUserData(filtered, staleLoginsSort.field, staleLoginsSort.order, specialCases);
  }, [data?.staleLoginUsers, staleLoginsSort, filterByRole]);

  // Render loading state
  if (loading) {
    return <LoadingContainer>{t('userActivityTab.loadingActivityData')}</LoadingContainer>;
  }

  // Render error state - using MessageBanner from common
  if (error) {
    return (
      <div>
        <MessageBanner $variant="error">{error}</MessageBanner>
        <Button onClick={() => fetchData()}>{t('userActivityTab.retry')}</Button>
      </div>
    );
  }

  const { summary, dailyTrends, currentlyActive, availableRoles } = data || {};

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      {/* Filters - Collapsible */}
      <CollapsibleFilterBar
        title={t('userActivityTab.filters')}
        activeFilterCount={activeFilterCount}
      >
        <FilterBar>
          <FilterGroup>
            <FilterLabel>{t('userActivityTab.timePeriod')}</FilterLabel>
            <SearchableFilterSelect
              value={dateRange}
              onChange={handleDateRangeChange}
              options={[
                { value: '7', label: t('userActivityTab.last7Days') },
                { value: '30', label: t('userActivityTab.last30Days') },
                { value: '90', label: t('userActivityTab.last90Days') }
              ]}
              showAllOption={false}
              placeholder={t('userActivityTab.selectTimePeriod')}
            />
          </FilterGroup>

          {availableRoles && availableRoles.length > 0 && (
            <FilterGroup>
              <FilterLabel>{t('userActivityTab.role')}</FilterLabel>
              <SearchableFilterSelect
                value={roleFilter}
                onChange={handleRoleFilterChange}
                options={availableRoles.map(role => ({ value: role.id, label: role.name }))}
                allLabel={t('userActivityTab.allRoles')}
                allValue="all"
                placeholder={t('userActivityTab.searchRoles')}
              />
            </FilterGroup>
          )}
        </FilterBar>
      </CollapsibleFilterBar>

      {/* Summary Stats - using StatCardComponent from common */}
      <ActivityStatsGrid>
        <StatCardComponent
          title={t('userActivityTab.activeUsers')}
          value={summary?.activeUsers || 0}
          variant="info"
          subtitle={t('userActivityTab.ofTotal', { totalUsers: summary?.totalUsers || 0, adoptionRate: summary?.adoptionRate || 0 })}
        />
        <StatCardComponent
          title={t('userActivityTab.totalActiveTime')}
          value={summary?.totalActiveTimeFormatted || '0m'}
          variant="success"
          subtitle={getDateRangeLabel(dateRange).toLowerCase()}
        />
        <StatCardComponent
          title={t('userActivityTab.avgTimeUser')}
          value={summary?.avgTimePerUserFormatted || '0m'}
          variant="info"
          subtitle={t('userActivityTab.sessions2', { totalSessions: summary?.totalSessions || 0 })}
        />
        <StatCardComponent
          title={t('userActivityTab.inactiveUsers')}
          value={summary?.inactiveUserCount || 0}
          variant={summary?.inactiveUserCount > 0 ? 'warning' : 'success'}
          subtitle={t('userActivityTab.noActivity7Days')}
        />
        <StatCardComponent
          title={t('userActivityTab.staleLogins')}
          value={summary?.staleLoginCount || 0}
          variant={summary?.staleLoginCount > 0 ? 'warning' : 'success'}
          subtitle={t('userActivityTab.avgDays', { avgDaysSinceLogin: summary?.avgDaysSinceLogin || 0 })}
        />
      </ActivityStatsGrid>

      {/* Currently Active Users */}
      {currentlyActive && currentlyActive.length > 0 && (
        <SectionCard>
          <SectionCardHeader>
            <SectionCardTitle>
              {t('userActivityTab.currentlyActive', { count: currentlyActive.length })}
              <Badge $variant="success">{t('userActivityTab.live')}</Badge>
            </SectionCardTitle>
          </SectionCardHeader>
          <SectionCardContent>
            <ActiveUsersList>
              {currentlyActive.map((session) => (
                <ActiveUserChip key={session.sessionId}>
                  <ActiveDot />
                  <span>{session.userName}</span>
                  <DeviceIcon>{getDeviceIcon(session.deviceType)}</DeviceIcon>
                  <span style={{ opacity: 0.7 }}>{session.activeTimeFormatted}</span>
                </ActiveUserChip>
              ))}
            </ActiveUsersList>
          </SectionCardContent>
        </SectionCard>
      )}

      {/* Daily Activity Trend */}
      {dailyTrends && dailyTrends.length > 0 && (
        <SectionCard>
          <SectionCardHeader>
            <SectionCardTitle>{t('userActivityTab.dailyActivityTrend')}</SectionCardTitle>
          </SectionCardHeader>
          <SectionCardContent>
            <ChartContainer>
              {dailyTrends.slice(-10).map((day) => {
                const percent = maxDailyTime > 0
                  ? (day.totalActiveTimeMs / maxDailyTime) * 100
                  : 0;
                return (
                  <ChartBar key={day.date}>
                    <ChartBarLabel>{day.date.slice(5)}</ChartBarLabel>
                    <ChartBarTrack>
                      <ChartBarFill $percent={percent} />
                    </ChartBarTrack>
                    <ChartBarValue>
                      {t('userActivityTab.users', { totalActiveTimeFormatted: day.totalActiveTimeFormatted, uniqueUsers: day.uniqueUsers })}
                    </ChartBarValue>
                  </ChartBar>
                );
              })}
            </ChartContainer>
          </SectionCardContent>
        </SectionCard>
      )}

      {/* User Activity Rankings */}
      {sortedUserStats.length > 0 && (
        <SectionCard>
          <SectionCardHeader>
            <SectionCardTitle>{t('userActivityTab.userActivityRankings')}</SectionCardTitle>
            <SectionCardHeaderControls>
              <SortControls
                sort={rankingsSort}
                setSort={setRankingsSort}
                options={RANKINGS_SORT_OPTIONS}
              />
              <SecondaryText>{t('userActivityTab.users2', { count: sortedUserStats.length })}</SecondaryText>
            </SectionCardHeaderControls>
          </SectionCardHeader>
          <SectionCardContent>
            <ListContainer>
              {sortedUserStats.slice(0, 15).map((userStat, index) => (
                <UserRow key={userStat.userId}>
                  <UserInfo>
                    <UserAvatar $color={index < 3 ? 'success' : 'default'}>
                      <User size={18} />
                    </UserAvatar>
                    <UserDetails>
                      <UserName>#{index + 1} {userStat.userName}</UserName>
                      <UserMeta>{userStat.userRole}</UserMeta>
                    </UserDetails>
                  </UserInfo>
                  <UserStatsDisplay>
                    <UserStatItem>
                      <UserStatValue>{userStat.totalActiveTimeFormatted}</UserStatValue>
                      <UserStatLabel>{t('userActivityTab.activeTime')}</UserStatLabel>
                    </UserStatItem>
                    <UserStatItem>
                      <UserStatValue>{userStat.totalSessions}</UserStatValue>
                      <UserStatLabel>{t('userActivityTab.sessions')}</UserStatLabel>
                    </UserStatItem>
                    <UserStatItem>
                      <UserStatValue>{userStat.daysActive}</UserStatValue>
                      <UserStatLabel>{t('userActivityTab.days')}</UserStatLabel>
                    </UserStatItem>
                  </UserStatsDisplay>
                </UserRow>
              ))}
            </ListContainer>
          </SectionCardContent>
        </SectionCard>
      )}

      {/* Engagement Concerns */}
      {sortedConcernUsers.length > 0 && (
        <SectionCard>
          <SectionCardHeader>
            <SectionCardTitle>
              {t('userActivityTab.engagementConcerns')}
              <Badge $variant="warning">{t('userActivityTab.users2', { count: sortedConcernUsers.length })}</Badge>
            </SectionCardTitle>
            <SectionCardHeaderControls>
              <SortControls
                sort={concernsSort}
                setSort={setConcernsSort}
                options={CONCERNS_SORT_OPTIONS}
              />
            </SectionCardHeaderControls>
          </SectionCardHeader>
          <SectionCardContent>
            <ListContainer>
              {sortedConcernUsers.slice(0, 15).map((u) => (
                <UserRow key={u.userId}>
                  <UserInfo>
                    <UserAvatar $color={u.type === 'never' ? 'error' : 'warning'}>
                      <User size={18} />
                    </UserAvatar>
                    <UserDetails>
                      <UserName>{u.userName}</UserName>
                      <UserMeta>{u.userRole}</UserMeta>
                    </UserDetails>
                  </UserInfo>
                  <UserStatsDisplay>
                    <UserStatItem>
                      <UserStatValue style={{ color: u.type === 'never' ? theme.colors.status.error : theme.colors.status.warning }}>
                        {u.type === 'never' ? t('userActivityTab.never') : t('userActivityTab.days2', { daysSinceActive: Math.floor(u.daysSinceActive) })}
                      </UserStatValue>
                      <UserStatLabel>{t('userActivityTab.sinceActive')}</UserStatLabel>
                    </UserStatItem>
                  </UserStatsDisplay>
                </UserRow>
              ))}
            </ListContainer>
          </SectionCardContent>
        </SectionCard>
      )}

      {/* Stale Login Users */}
      {sortedStaleLogins.length > 0 && (
        <SectionCard>
          <SectionCardHeader>
            <SectionCardTitle>
              {t('userActivityTab.staleLogins')}
              <Badge $variant="warning">{t('userActivityTab.users2', { count: sortedStaleLogins.length })}</Badge>
            </SectionCardTitle>
            <SectionCardHeaderControls>
              <SortControls
                sort={staleLoginsSort}
                setSort={setStaleLoginsSort}
                options={STALE_LOGINS_SORT_OPTIONS}
              />
            </SectionCardHeaderControls>
          </SectionCardHeader>
          <SectionCardContent>
            <ListContainer>
              {sortedStaleLogins.slice(0, 15).map((u) => (
                <UserRow key={u.userId}>
                  <UserInfo>
                    <UserAvatar $color={u.neverLoggedIn ? 'error' : 'warning'}>
                      <User size={18} />
                    </UserAvatar>
                    <UserDetails>
                      <UserName>{u.userName}</UserName>
                      <UserMeta>{u.userRole}</UserMeta>
                    </UserDetails>
                  </UserInfo>
                  <UserStatsDisplay>
                    <UserStatItem>
                      <UserStatValue style={{ color: u.neverLoggedIn ? theme.colors.status.error : theme.colors.status.warning }}>
                        {u.neverLoggedIn ? t('userActivityTab.never') : t('userActivityTab.days3', { daysSinceLogin: u.daysSinceLogin })}
                      </UserStatValue>
                      <UserStatLabel>{t('userActivityTab.sinceLogin')}</UserStatLabel>
                    </UserStatItem>
                    <UserStatItem>
                      <UserStatValue>{u.loginCount || 0}</UserStatValue>
                      <UserStatLabel>{t('userActivityTab.logins')}</UserStatLabel>
                    </UserStatItem>
                  </UserStatsDisplay>
                </UserRow>
              ))}
            </ListContainer>
          </SectionCardContent>
        </SectionCard>
      )}

      {/* No data state - using EmptyState from common */}
      {sortedUserStats.length === 0 && (
        <EmptyState
          message={t('userActivityTab.noActivityDataAvailableFor')}
        >
          <SecondaryText style={{ marginTop: '8px' }}>
            {t('userActivityTab.activityTrackingStartsOnceUsers')}
          </SecondaryText>
        </EmptyState>
      )}
    </div>
  );
};

UserActivityTab.propTypes = {
  user: PropTypes.shape({
    id: PropTypes.string.isRequired,
    permissions: PropTypes.array
  }).isRequired
};

export default UserActivityTab;
