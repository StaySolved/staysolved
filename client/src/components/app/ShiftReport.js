// client/src/components/app/ShiftReport.js
// Shift report page with analytics, issue tracking, and CSV export

import React, { useState, useCallback, useMemo } from 'react';
import PropTypes from 'prop-types';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import {
  BarChart,
  Bar,
  LineChart,
  Line,
  PieChart as RechartsPieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer
} from 'recharts';

// Hooks
import { useShiftReportData, usePlantTerms, useProblemName, useLocalName, useResolutionNames, useCrewsOn, useViews } from '../../hooks';
import { hasPermission } from '../../utils/permissions';
import { formatDate, plantToday } from '../../i18n/format';

// Common components
import {
  PageContainer,
  Content,
  PageTitle,
  ErrorMessage,
  EmptyState,
  StatsGrid,
  StatCardComponent,
  DashboardContainer,
  MainContent,
  DashboardSection,
  LoadingSpinner,
  Badge,
  SecondaryText,
  // Tabs
  TabContainer,
  Tab,
  TabContent,
  ScrollableTabList,
  // Charts
  ChartCard,
  ChartTitle,
  ChartContainer,
  ChartEmptyState,
  ExpandableChart,
  // Table
  Table,
  Th,
  Td,
  // Filters
  FilterBar,
  FilterGroup,
  FilterLabel,
  FilterInput,
  FilterRow,
  CollapsibleFilterBar,
  SearchableFilterSelect,
  // Dashboard section title
  SectionTitle as DashboardSectionTitle,
  // Responsive Data Components
  ResponsiveTableContainer,
  MobileCardsList,
  StatusCard,
  StatusCardHeader,
  StatusCardTitle,
  StatusCardDetail,
  StatusCardLabel,
  StatusIndicatorCell,
  StatusTh,
  BoldTd,
  EmptyTableCell,
  ViewBar
} from './common';

// Timezone utilities
import { 
  getTimezoneAbbreviation,
  lastFinishedShift
} from '../../utils/timezone/timezoneUtils';

// Issue constants
import { SHIFT_KEYS, SHIFTS } from '../../constants/facility';
import ShiftHandoverNote from './ShiftHandoverNote';
import ShiftAbsences from './ShiftAbsences';
import ShiftStartOverview from './ShiftStartOverview';

// =============================================================================
// SHIFT REPORT SPECIFIC STYLED COMPONENTS
// Only truly page-specific components that don't belong in common
// =============================================================================

// Section spacing - simple margin wrapper for vertical rhythm
const SectionSpacing = styled.div`
  margin-top: ${({ theme }) => theme.spacing[4]};
`;

// =============================================================================
// CONSTANTS
// =============================================================================

// Chart colors - using theme-aligned values
// Note: Recharts requires direct hex values, not theme functions
const CHART_COLORS = {
  // Status colors (aligned with theme.colors.status)
  RESOLVED: '#00d084',    // theme.colors.status.success
  IN_PROGRESS: '#ffb100', // theme.colors.status.warning
  OPEN: '#dc3545',        // theme.colors.status.error
  primary: '#03063d',     // theme.colors.primary.main
};

// Root cause slices are coloured by position (root causes are admin-defined)
const ROOT_CAUSE_PALETTE = ['#8b5cf6', '#ec4899', '#14b8a6', '#f97316', '#6366f1', '#0ea5e9', '#84cc16', '#9ca3af'];

// =============================================================================
// HELPER FUNCTIONS
// =============================================================================

const getStatusVariant = (status) => {
  switch (status?.toUpperCase()) {
    case 'RESOLVED': return 'success';
    case 'IN_PROGRESS': return 'warning';
    case 'OPEN': return 'error';
    default: return 'neutral';
  }
};

const getFormattedStatus = (status) => {
  if (!status) return 'UNKNOWN';
  return status.toUpperCase();
};

// =============================================================================
// COMPONENT
// =============================================================================

function ShiftReport({ user }) {
  const { t } = useTranslation('reports');
  // Its filters live in its address: it opens the way the person left it, and keeps their views
  const views = useViews('/shift-report');
  const terms = usePlantTerms();
  const problemName = useProblemName();
  const localName = useLocalName();
  const { rootCauseName, actionName } = useResolutionNames();
  const {
    filterState,
    updateFilter,
    lines,
    loading,
    error,
    filteredIssues,
    shiftSummary,
    issuesByLine,
    rootCauseDistribution,
    trendData,
    getSelectedLineName
  } = useShiftReportData();

  const [selectedTab, setSelectedTab] = useState('issues');
  // The crews on the shift the report is about, when it is one shift on one date
  const crewsOn = useCrewsOn(filterState.dateView === 'single' ? filterState.date : null, SHIFTS[filterState.shift] ? filterState.shift : null);

  // The start-of-shift cards tell what is waiting now, so they go with a report of now:
  // today, or the day of the shift that just ended
  const showsStartOfShift = filterState.dateView === 'single'
    && (filterState.date === plantToday() || filterState.date === lastFinishedShift()?.date);

  // Calculate active filter count for CollapsibleFilterBar badge
  const activeFilterCount = useMemo(() => {
    let count = 0;
    if (filterState.selectedLine !== 'all') count++;
    if (filterState.shift !== 'all') count++;
    if (filterState.dateView === 'range') count++;
    return count;
  }, [filterState.selectedLine, filterState.shift, filterState.dateView]);

  const handleTabChange = useCallback((tabId) => {
    setSelectedTab(tabId);
  }, []);

  const getDisplayDateRange = useCallback(() => {
    if (filterState.dateView === 'single') {
      return formatDate(filterState.date + 'T12:00:00Z', 'longDate');
    } else {
      const startDisplay = formatDate(filterState.date + 'T12:00:00Z', 'longDate');
      const endDisplay = formatDate(filterState.endDate + 'T12:00:00Z', 'longDate');
      return `${startDisplay} - ${endDisplay}`;
    }
  }, [filterState.date, filterState.endDate, filterState.dateView]);

  if (loading && filteredIssues.length === 0) {
    return (
      <PageContainer>
        <Content>
          <PageTitle>{t('shiftReport.shiftReport')}</PageTitle>
          <LoadingSpinner message={t('shiftReport.loadingShiftReportData')} />
        </Content>
      </PageContainer>
    );
  }

  return (
    <PageContainer>
      <Content>
        <PageTitle>{t('shiftReport.shiftReport')}</PageTitle>
        <ViewBar page="/shift-report" views={views} user={user} />
        
        <DashboardContainer>
          {error && <ErrorMessage>{error}</ErrorMessage>}

          {/* One shift on one date: its handover note, to read first */}
          {filterState.dateView === 'single' && SHIFTS[filterState.shift] && (
            <ShiftHandoverNote
              date={filterState.date}
              shift={filterState.shift}
              // With the crew the plant's patterns put on it that day, where they name one
              shiftName={crewsOn.length
                ? t('common:shifts.withCrew', { shift: SHIFTS[filterState.shift].name, crews: crewsOn.map(crew => localName(crew, 'name')).join(', ') })
                : SHIFTS[filterState.shift].name}
              canWrite={hasPermission(user, 'WRITE_HANDOVER')}
            />
          )}

          {/* Who is absent on that shift: read by all, ticked by whoever may mark people absent */}
          {filterState.dateView === 'single' && SHIFTS[filterState.shift] && (
            <ShiftAbsences date={filterState.date} shift={filterState.shift} canMark={hasPermission(user, 'MARK_ABSENT')} />
          )}

          {/* While the report shows today or the shift that just ended: what else is waiting */}
          {showsStartOfShift && <ShiftStartOverview user={user} />}

          <MainContent>
            <DashboardSection>
              {/* Filters - Collapsible on mobile for compact view */}
              <CollapsibleFilterBar 
                title={t('shiftReport.reportFilters')} 
                activeFilterCount={activeFilterCount}
              >
                <FilterBar>
                  <FilterGroup>
                    <FilterLabel>{terms.line}</FilterLabel>
                    <SearchableFilterSelect 
                      value={filterState.selectedLine} 
                      onChange={(e) => updateFilter('selectedLine', e.target.value)}
                      options={lines
                        .sort((a, b) => (a.name || '').localeCompare(b.name || ''))
                        .map(line => ({ value: line._id, label: line.name }))}
                      allLabel={t('analytics:issues.allLines', { lines: terms.lower.lines })}
                      allValue="all"
                      placeholder={t('analytics:issues.searchLines', { lines: terms.lower.lines })}
                    />
                  </FilterGroup>
                  
                  <FilterGroup>
                    <FilterLabel>{t('shiftReport.shift')}</FilterLabel>
                    <SearchableFilterSelect 
                      value={filterState.shift} 
                      onChange={(e) => updateFilter('shift', e.target.value)}
                      options={SHIFT_KEYS.map(key => ({
                        value: key,
                        label: `${SHIFTS[key].name} (${SHIFTS[key].compactHours})`
                      }))}
                      allLabel={t('shiftReport.allShifts')}
                      allValue="all"
                      placeholder={t('shiftReport.selectShift')}
                    />
                  </FilterGroup>
                  
                  <FilterGroup>
                    <FilterLabel>{t('shiftReport.dateRange')}</FilterLabel>
                    <SearchableFilterSelect
                      value={filterState.dateView}
                      onChange={(e) => updateFilter('dateView', e.target.value)}
                      options={[
                        { value: 'single', label: t('shiftReport.singleDate') },
                        { value: 'range', label: t('shiftReport.dateRange') }
                      ]}
                      showAllOption={false}
                      placeholder={t('shiftReport.selectDateView')}
                    />
                  </FilterGroup>
                  
                  {filterState.dateView === 'single' ? (
                    <FilterGroup>
                      <FilterLabel>{t('shiftReport.date')}</FilterLabel>
                      <FilterInput
                        type="date"
                        value={filterState.date}
                        onChange={(e) => updateFilter('date', e.target.value)}
                      />
                    </FilterGroup>
                  ) : (
                    <FilterRow>
                      <FilterGroup>
                        <FilterLabel>{t('shiftReport.start')}</FilterLabel>
                        <FilterInput
                          type="date"
                          value={filterState.date}
                          onChange={(e) => updateFilter('date', e.target.value)}
                        />
                      </FilterGroup>
                      <FilterGroup>
                        <FilterLabel>{t('shiftReport.end')}</FilterLabel>
                        <FilterInput
                          type="date"
                          value={filterState.endDate}
                          onChange={(e) => updateFilter('endDate', e.target.value)}
                        />
                      </FilterGroup>
                    </FilterRow>
                  )}
                </FilterBar>
              </CollapsibleFilterBar>
              

              {/* Summary */}
              <SectionSpacing>
                <DashboardSectionTitle>{t('shiftReport.summary')}</DashboardSectionTitle>
                <SecondaryText>
                  {filterState.selectedLine !== 'all' && `${getSelectedLineName()} • `}
                  {getDisplayDateRange()} ({getTimezoneAbbreviation()})
                </SecondaryText>
                
                <StatsGrid>
                  <StatCardComponent
                    title={t('shiftReport.totalIssues')}
                    value={shiftSummary.totalIssues}
                    variant="blue"
                  />
                  <StatCardComponent
                    title={t('shiftReport.resolved')}
                    value={shiftSummary.resolvedIssues}
                    variant="green"
                  />
                  <StatCardComponent
                    title={t('shiftReport.open')}
                    value={shiftSummary.openIssues}
                    variant="red"
                  />
                  <StatCardComponent
                    title={t('shiftReport.inProgress')}
                    value={shiftSummary.inProgressIssues}
                    variant="yellow"
                  />
                </StatsGrid>
              </SectionSpacing>

              {/* Data Analysis */}
              <SectionSpacing>
                <DashboardSectionTitle>{t('shiftReport.dataAnalysis')}</DashboardSectionTitle>
                
                <TabContainer>
                  <ScrollableTabList>
                    <Tab 
                      $active={selectedTab === 'issues'} 
                      onClick={() => handleTabChange('issues')}
                    >
                      {t('shiftReport.issuesByLine', { line: terms.line })}
                    </Tab>
                    <Tab 
                      $active={selectedTab === 'trends'} 
                      onClick={() => handleTabChange('trends')}
                    >
                      {t('shiftReport.issueTrends')}
                    </Tab>
                    <Tab 
                      $active={selectedTab === 'rootCauses'} 
                      onClick={() => handleTabChange('rootCauses')}
                    >
                      {t('shiftReport.rootCauses')}
                    </Tab>
                  </ScrollableTabList>
                </TabContainer>
                
                <TabContent>
                  {selectedTab === 'issues' && (
                    <ChartCard>
                      <ChartTitle>{t('shiftReport.topLines', { lines: terms.lines })}</ChartTitle>
                      
                      {issuesByLine.length ? (
                        <ExpandableChart title={t('shiftReport.topLines', { lines: terms.lines })}>
                          <ChartContainer $height="250px">
                            <ResponsiveContainer width="100%" height="100%">
                              <BarChart data={issuesByLine.map(m => ({ ...m, lineName: localName(m, 'lineName') }))} margin={{ top: 5, right: 20, left: 0, bottom: 5 }}>
                                <CartesianGrid strokeDasharray="3 3" />
                                <XAxis 
                                  dataKey="lineName" 
                                  angle={-45} 
                                  textAnchor="end" 
                                  interval={0}
                                  tick={{ fontSize: 11 }}
                                />
                                <YAxis tick={{ fontSize: 12 }} />
                                <Tooltip />
                                <Legend />
                                <Bar dataKey="open" name={t('shiftReport.open')} stackId="a" fill={CHART_COLORS.OPEN} />
                                <Bar dataKey="in_progress" name={t('shiftReport.inProgress')} stackId="a" fill={CHART_COLORS.IN_PROGRESS} />
                                <Bar dataKey="resolved" name={t('shiftReport.resolved')} stackId="a" fill={CHART_COLORS.RESOLVED} />
                              </BarChart>
                            </ResponsiveContainer>
                          </ChartContainer>
                        </ExpandableChart>
                      ) : (
                        <ChartEmptyState>{t('shiftReport.noDataAvailableForSelected')}</ChartEmptyState>
                      )}
                    </ChartCard>
                  )}
                  
                  {selectedTab === 'trends' && (
                    <ChartCard>
                      <ChartTitle>{t('shiftReport.issueTrendOverTime')}</ChartTitle>
                      
                      {trendData.length ? (
                        <ExpandableChart title={t('shiftReport.issueTrendOverTime')}>
                          <ChartContainer $height="250px">
                            <ResponsiveContainer width="100%" height="100%">
                              <LineChart data={trendData} margin={{ top: 5, right: 20, left: 0, bottom: 5 }}>
                                <CartesianGrid strokeDasharray="3 3" />
                                <XAxis 
                                  dataKey="date" 
                                  tick={{ fontSize: 11 }}
                                  tickFormatter={(dateStr) => {
                                    const date = new Date(dateStr);
                                    return formatDate(date, 'shortDate');
                                  }}
                                />
                                <YAxis tick={{ fontSize: 12 }} />
                                <Tooltip labelFormatter={(dateStr) => formatDate(dateStr + 'T12:00:00Z', 'longDate')} />
                                <Legend />
                                <Line type="monotone" dataKey="open" name={t('shiftReport.open')} stroke={CHART_COLORS.OPEN} />
                                <Line type="monotone" dataKey="in_progress" name={t('shiftReport.inProgress')} stroke={CHART_COLORS.IN_PROGRESS} />
                                <Line type="monotone" dataKey="resolved" name={t('shiftReport.resolved')} stroke={CHART_COLORS.RESOLVED} />
                                <Line type="monotone" dataKey="total" name={t('shiftReport.total')} stroke={CHART_COLORS.primary} strokeWidth={2} />
                              </LineChart>
                            </ResponsiveContainer>
                          </ChartContainer>
                        </ExpandableChart>
                      ) : (
                        <ChartEmptyState>{t('shiftReport.noTrendDataAvailable')}</ChartEmptyState>
                      )}
                    </ChartCard>
                  )}
                  
                  {selectedTab === 'rootCauses' && (
                    <ChartCard>
                      <ChartTitle>{t('shiftReport.rootCauseDistribution')}</ChartTitle>
                      
                      {rootCauseDistribution.length ? (
                        <ExpandableChart title={t('shiftReport.rootCauseDistribution')}>
                          <ChartContainer $height="250px">
                            <ResponsiveContainer width="100%" height="100%">
                              <RechartsPieChart margin={{ top: 5, right: 20, left: 0, bottom: 5 }}>
                                <Pie
                                  data={rootCauseDistribution.map(item => ({
                                    ...item,
                                    name: rootCauseName(item.id)
                                  }))}
                                  cx="50%"
                                  cy="50%"
                                  labelLine={true}
                                  label={({ name, percent }) => `${name}: ${(percent * 100).toFixed(0)}%`}
                                  outerRadius={80}
                                  fill="#8884d8"
                                  dataKey="value"
                                >
                                  {rootCauseDistribution.map((entry, index) => (
                                    <Cell key={`cell-${index}`} fill={ROOT_CAUSE_PALETTE[index % ROOT_CAUSE_PALETTE.length]} />
                                  ))}
                                </Pie>
                                <Tooltip formatter={(value, name) => [value, name]} />
                                <Legend />
                              </RechartsPieChart>
                            </ResponsiveContainer>
                          </ChartContainer>
                        </ExpandableChart>
                      ) : (
                        <ChartEmptyState>{t('shiftReport.noRootCauseDataAvailable')}</ChartEmptyState>
                      )}
                    </ChartCard>
                  )}
                </TabContent>
              </SectionSpacing>

              {/* Issues List - Using responsive table/mobile cards pattern from common */}
              <SectionSpacing>
                <DashboardSectionTitle>{t('shiftReport.issuesList')}</DashboardSectionTitle>
                
                {/* Mobile view - cards */}
                <MobileCardsList>
                  {filteredIssues.length > 0 ? (
                    filteredIssues.map((issue) => (
                      <StatusCard key={issue._id} $status={getFormattedStatus(issue.status)}>
                        <StatusCardHeader>
                          <StatusCardTitle>{localName(issue.line, 'name') || t('shiftReport.unknownLine')}</StatusCardTitle>
                          <Badge $variant={getStatusVariant(issue.status)}>
                            {getFormattedStatus(issue.status)}
                          </Badge>
                        </StatusCardHeader>
                        
                        <StatusCardDetail>
                          <StatusCardLabel>{t('shiftReport.issue')}</StatusCardLabel>
                          {problemName(issue.description) || t('shiftReport.noDescription')}
                        </StatusCardDetail>
                        
                        {issue.resolution?.actionsTaken?.length > 0 && (
                          <StatusCardDetail>
                            <StatusCardLabel>{t('shiftReport.actionsTaken')}</StatusCardLabel>
                            {issue.resolution.actionsTaken.map(actionName).join(', ')}
                          </StatusCardDetail>
                        )}
                        
                        {issue.resolution?.additionalComments && (
                          <StatusCardDetail>
                            <StatusCardLabel>{t('shiftReport.comments')}</StatusCardLabel>
                            {issue.resolution.additionalComments}
                          </StatusCardDetail>
                        )}
                        
                        <StatusCardDetail>
                          <StatusCardLabel>{t('shiftReport.reportedBy')}</StatusCardLabel>
                          {issue.createdBy?.name || t('common:words.unknown')}
                        </StatusCardDetail>
                        
                        {(issue.resolvedBy?.[0]?.name || issue.resolution?.resolvedBy?.name) && (
                          <StatusCardDetail>
                            <StatusCardLabel>{t('shiftReport.resolvedBy')}</StatusCardLabel>
                            {issue.resolvedBy?.[0]?.name || issue.resolution?.resolvedBy?.name}
                          </StatusCardDetail>
                        )}
                        
                        <StatusCardDetail>
                          <StatusCardLabel>{t('shiftReport.reported')}</StatusCardLabel>
                          {formatDate(issue.createdAt, 'dateTime')}
                        </StatusCardDetail>
                      </StatusCard>
                    ))
                  ) : (
                    <EmptyState message={t('shiftReport.noIssuesOn', { date: getDisplayDateRange() })} />
                  )}
                </MobileCardsList>
                
                {/* Desktop view - table */}
                <ResponsiveTableContainer>
                  <Table>
                    <thead>
                      <tr>
                        <StatusTh></StatusTh>
                        <Th>{terms.line}</Th>
                        <Th>{t('shiftReport.issue2')}</Th>
                        <Th>{t('shiftReport.actionsTaken2')}</Th>
                        <Th>{t('shiftReport.comments2')}</Th>
                        <Th>{t('shiftReport.reportedBy2')}</Th>
                        <Th>{t('shiftReport.resolvedBy2')}</Th>
                        <Th>{t('shiftReport.reportedAt')}</Th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredIssues.length > 0 ? (
                        filteredIssues.map((issue) => (
                          <tr key={issue._id}>
                            <StatusIndicatorCell $status={getFormattedStatus(issue.status)} />
                            <BoldTd>{localName(issue.line, 'name') || t('shiftReport.unknownLine')}</BoldTd>
                            <Td>{problemName(issue.description) || t('shiftReport.noDescription')}</Td>
                            <Td>{issue.resolution?.actionsTaken?.map(actionName).join(', ') || '—'}</Td>
                            <Td>{issue.resolution?.additionalComments || '—'}</Td>
                            <Td>{issue.createdBy?.name || t('common:words.unknown')}</Td>
                            <Td>{issue.resolvedBy?.[0]?.name || issue.resolution?.resolvedBy?.name || '—'}</Td>
                            <Td>{formatDate(issue.createdAt, 'dateTime')}</Td>
                          </tr>
                        ))
                      ) : (
                        <tr>
                          <EmptyTableCell colSpan="8">
                            {t('shiftReport.noIssuesOn', { date: getDisplayDateRange() })}
                          </EmptyTableCell>
                        </tr>
                      )}
                    </tbody>
                  </Table>
                </ResponsiveTableContainer>
              </SectionSpacing>
            </DashboardSection>
          </MainContent>
        </DashboardContainer>
      </Content>
    </PageContainer>
  );
}

ShiftReport.propTypes = {
  user: PropTypes.shape({
    id: PropTypes.string,
    name: PropTypes.string,
    permissions: PropTypes.array
  })
};

export default ShiftReport;
