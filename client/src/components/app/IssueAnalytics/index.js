// client/src/components/app/IssueAnalytics/index.js
// Issue Analytics: where problems come from and how fast they get fixed.
// Every number comes from the issues' own timestamps, so nothing here is called downtime.
// Filters live in the URL, so a view can be shared. Layout follows Quality Analytics.

// 1. React and React hooks
import React, { useState, useEffect, useCallback, useMemo } from 'react';

// 2. PropTypes
import PropTypes from 'prop-types';

// 3. Third-party libraries
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router-dom';

// 5. API and utilities
import { api } from '../../../utils/apiClient';
import { hasPermission } from '../../../utils/permissions';

// 6. Custom hooks
import { usePlantTerms, usePlantSettings, useLineStations, useLocalName, useProblemName, useLanguage, useViews, useAddressFilters } from '../../../hooks';
import i18n from '../../../i18n';
import { formatDate } from '../../../i18n/format';
import { localLabel } from '../../../i18n/names';
import { useIssueAnalytics } from './hooks/useIssueAnalytics';

// 7. Common components
import {
  PageContainer, Content, PageTitle, ErrorMessage, LoadingSpinner, InfoBox, Button,
  DashboardSection, DashboardContainer, MainContent, SectionTitle,
  ViewBar, CollapsibleFilterBar, FilterBar, FilterGroup, FilterLabel, FilterInput, FilterRow, SearchableFilterSelect,
  StatsContainer, StatCardComponent,
  ChartsGrid, ChartCard, ChartTitle, SecondaryText
} from '../common';

// 9. Local/child components
import ParetoChart from './components/ParetoChart';
import BarIssuesModal from './components/BarIssuesModal';
import DidItHold from './components/DidItHold';
import WaitingForParts from './components/WaitingForParts';
import WhoCanFixWhat from './components/WhoCanFixWhat';
import IssueHeatmap from './components/IssueHeatmap';
import WeeklyTrendChart from './components/WeeklyTrendChart';
import TopProblemsTable from './components/TopProblemsTable';
import MedianTimesChart from './components/MedianTimesChart';

// 10. Local constants/config
import { SHIFT_KEYS, SHIFTS, shiftLabel } from '../../../constants/facility';
import { RANGE_OPTIONS, FILTER_DEFAULTS, TRIAL_RUNS, formatMinutes } from './config/issueAnalyticsConfig';

// A function, because the plant's shift hours load after login
// A shift as the charts name it: under the plant's name for it today (in the person's
// language for a starter shift); one the plant has since removed under the name it had
const shiftName = (row, t) => SHIFTS[row.key]?.name || t('issues.shiftRemoved', { name: row.label });

const shiftOptions = () => SHIFT_KEYS.map(key => ({ value: key, label: `${SHIFTS[key].name} (${SHIFTS[key].hours})` }));

// ==================== STYLED COMPONENTS ====================

// Chart title with a small control on the right (view toggle or back button)
const ChartHeader = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: ${({ theme }) => theme.spacing[2]};
  margin-bottom: ${({ theme }) => theme.spacing[2]};

  h3, h4 {
    margin: 0;
  }
`;

// Under the Pareto: its bars open the issues behind them
const BarHint = styled.p`
  margin: ${({ theme }) => theme.spacing[2]} 0 0;
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
`;

const ToggleRow = styled.div`
  display: flex;
  gap: ${({ theme }) => theme.spacing[1]};
`;

// The note that trial runs are counted apart, with its button beside the words
const TrialNote = styled(InfoBox)`
  align-items: center;
  flex-wrap: wrap;
`;

// ==================== HELPERS ====================

const timeSubtitle = (stats) => {
  if (!stats?.count) return i18n.t('analytics:issues.noTimedIssues');
  return i18n.t('analytics:issues.timeSubtitle', { p90: formatMinutes(stats.p90), count: stats.count });
};

// ==================== COMPONENT ====================

function IssueAnalytics({ user = null }) {
  const { t } = useTranslation('analytics');
  const terms = usePlantTerms();
  const { language } = useLanguage();
  const localName = useLocalName();
  // A crew as the chart names it: in the person's language today, or as it was called when it was removed
  const crewName = row => localName(row, 'label');
  const problemName = useProblemName();
  const [searchParams] = useSearchParams();
  const [lines, setLines] = useState([]);
  // ?pareto=cause opens the Pareto on root causes (the demo tour's first stop)
  const [causeView, setCauseView] = useState(() => (searchParams.get('pareto') === 'cause' ? 'rootCause' : 'problem'));
  const [drillLineId, setDrillLineId] = useState(null);
  // The Pareto bar whose issues are listed
  const [openBar, setOpenBar] = useState(null);

  // The demo opens on 3 months, so visitors see its whole story
  const { demoMode, isModuleOn } = usePlantSettings();
  // PM tasks suggested for root causes that keep coming back (PM page), for whoever manages PM
  // areas: the window behind a root cause's bar points to the one for that cause
  const canSuggestPm = hasPermission(user, 'MANAGE_CHECKS') && isModuleOn('pm');
  const [pmSuggestions, setPmSuggestions] = useState([]);
  useEffect(() => {
    if (!canSuggestPm) return;
    api.pm.suggestions.get().then(res => setPmSuggestions(res.data?.open || [])).catch(() => {});
  }, [canSuggestPm]);
  const defaults = useMemo(() => ({ ...FILTER_DEFAULTS, ...(demoMode && { range: '90' }) }), [demoMode]);

  // Opened the way the person left it, with their saved views (the filters live in the address)
  const views = useViews('/issue-analytics');

  const { filters, setFilters } = useAddressFilters(defaults);

  const { data, loading, error } = useIssueAnalytics(filters);
  const { stations } = useLineStations(filters.line || null);

  useEffect(() => {
    api.lines.getAll()
      .then(res => setLines(res.data?.lines || []))
      .catch(err => console.error('Failed to load machines:', err));
  }, []);

  // Drill-down follows the line filter
  useEffect(() => { setDrillLineId(filters.line || null); }, [filters.line]);

  const setFilter = useCallback((key, value) => setFilters({
    [key]: value === 'all' ? '' : value,
    ...(key === 'line' && { station: '' }),
    ...(key === 'range' && value !== 'custom' && { from: '', to: '' })
  }), [setFilters]);

  const activeFilterCount = useMemo(
    () => ['line', 'station', 'shift'].filter(k => filters[k]).length + (filters.range !== defaults.range ? 1 : 0),
    [filters, defaults]
  );

  const lineOptions = useMemo(
    () => [...lines]
      .sort((a, b) => (a.name || '').localeCompare(b.name || ''))
      .map(m => ({ value: m._id, label: localName(m, 'name') })),
    [lines, localName]
  );

  const lineChart = useMemo(() => {
    if (!data) return { title: '', rows: [] };
    const drilled = drillLineId && data.byLine.find(m => m.id === drillLineId);
    if (drilled) {
      return {
        title: t('issues.byStation', { line: localLabel(drilled.label, drilled.names, language) }),
        rows: drilled.stations.map(s => ({ ...s, label: s.label ? localLabel(s.label, s.names, language) : t('issues.noStationGiven') })),
        drilled: true
      };
    }
    return {
      title: t('issues.issuesByLine', { line: terms.lower.line }),
      rows: data.byLine.map(m => ({ ...m, label: localLabel(m.label, m.names, language) })),
      drilled: false
    };
  }, [data, drillLineId, terms, t, language]);

  const filterSummary = useMemo(() => {
    const period = filters.range === 'custom'
      ? (filters.from && filters.to
        ? t('issues.fromTo', { from: formatDate(`${filters.from}T12:00:00Z`, 'longDate'), to: formatDate(`${filters.to}T12:00:00Z`, 'longDate') })
        : t('issues.customDatesLower'))
      : t(`issues.rangeLower.${filters.range}`, { defaultValue: '' });
    const line = localName(lines.find(m => m._id === filters.line), 'name');
    return [period, line || t('issues.allLinesLower', { lines: terms.lower.lines }), filters.shift && shiftLabel(filters.shift)].filter(Boolean).join(', ');
  }, [filters, lines, terms, t, localName]);

  // Bars show names in the person's language; `own` keeps the plant's own for the issue list
  const causeData = useMemo(() => (causeView === 'problem'
    ? (data?.byProblem || []).map(r => ({ ...r, own: r.label, label: problemName(r.label) }))
    : (data?.byRootCause || []).map(r => ({ ...r, own: r.label, label: localLabel(r.label, r.names, language) }))
  ), [causeView, data, problemName, language]);

  // The issues and fixes behind a bar; for a root cause, with how many of its fixes came back
  const openCauseBar = useCallback(row => setOpenBar({
    kind: causeView, label: row.own, title: row.label, key: row.key,
    ...(causeView === 'rootCause' && { fixed: row.count, cameBack: row.cameBackWithinWeek || 0, tooNew: row.tooNewToJudge || 0, days: data?.summary?.cameBackDays })
  }), [causeView, data]);

  const handleLineBarClick = useCallback((row) => { if (row?.id) setDrillLineId(row.id); }, []);

  if (loading && !data) {
    return (
      <PageContainer>
        <Content>
          <LoadingSpinner message={t('issues.loadingIssueAnalytics')} />
        </Content>
      </PageContainer>
    );
  }

  const summary = data?.summary;

  return (
    <PageContainer>
      <Content>
        <PageTitle>{t('issues.issueAnalytics')}</PageTitle>

        {/* The page as the person left it, and their own saved views of it */}
        <ViewBar page="/issue-analytics" views={views} user={user} />

        {/* The folded bar still says which period the numbers cover */}
        <CollapsibleFilterBar title={t('issues.filtersSummary', { summary: filterSummary })} activeFilterCount={activeFilterCount}>
          <FilterBar>
            <FilterGroup>
              <FilterLabel>{t('issues.dates')}</FilterLabel>
              <SearchableFilterSelect
                value={filters.range}
                onChange={e => setFilter('range', e.target.value)}
                options={RANGE_OPTIONS.map(o => ({ ...o, label: t(`issues.ranges.${o.value}`) }))}
                showAllOption={false}
                placeholder={t('issues.selectDates')}
              />
            </FilterGroup>
            {filters.range === 'custom' && (
              <FilterRow>
                <FilterGroup>
                  <FilterLabel>{t('issues.from')}</FilterLabel>
                  <FilterInput type="date" value={filters.from} onChange={e => setFilter('from', e.target.value)} />
                </FilterGroup>
                <FilterGroup>
                  <FilterLabel>{t('issues.to')}</FilterLabel>
                  <FilterInput type="date" value={filters.to} onChange={e => setFilter('to', e.target.value)} />
                </FilterGroup>
              </FilterRow>
            )}
            <FilterGroup>
              <FilterLabel>{terms.line}</FilterLabel>
              <SearchableFilterSelect
                value={filters.line || 'all'}
                onChange={e => setFilter('line', e.target.value)}
                options={lineOptions}
                allLabel={t('issues.allLines', { lines: terms.lower.lines })}
                allValue="all"
                placeholder={t('issues.searchLines', { lines: terms.lower.lines })}
              />
            </FilterGroup>
            {filters.line && stations.length > 0 && (
              <FilterGroup>
                <FilterLabel>{t('issues.station')}</FilterLabel>
                <SearchableFilterSelect
                  value={filters.station || 'all'}
                  onChange={e => setFilter('station', e.target.value)}
                  options={stations.map(s => ({ value: s._id, label: localName(s, 'name') }))}
                  allLabel={t('issues.allStations')}
                  allValue="all"
                  placeholder={t('issues.searchStations')}
                />
              </FilterGroup>
            )}
            <FilterGroup>
              <FilterLabel>{t('issues.shift')}</FilterLabel>
              <SearchableFilterSelect
                value={filters.shift || 'all'}
                onChange={e => setFilter('shift', e.target.value)}
                options={shiftOptions()}
                allLabel={t('issues.allShifts')}
                allValue="all"
                placeholder={t('issues.selectShift')}
              />
            </FilterGroup>
          </FilterBar>
        </CollapsibleFilterBar>

        {error && <ErrorMessage>{error}</ErrorMessage>}

        {summary && (
          <DashboardContainer>
            <MainContent>
              <StatsContainer>
                <StatCardComponent
                  title={t('issues.issues')}
                  value={summary.issues}
                  subtitle={t('issues.stillOpen', { count: summary.open })}
                  variant="blue"
                />
                <StatCardComponent
                  title={t('issues.medianTimeToRespond')}
                  value={formatMinutes(summary.respond.median)}
                  subtitle={timeSubtitle(summary.respond)}
                  variant="orange"
                />
                <StatCardComponent
                  title={t('issues.medianTimeToFix')}
                  value={formatMinutes(summary.fix.median)}
                  subtitle={timeSubtitle(summary.fix)}
                  variant="green"
                />
                <StatCardComponent
                  title={t('issues.repeatIssues')}
                  value={`${summary.repeatPct}%`}
                  subtitle={t('issues.cameBackAfterBeingReported')}
                  variant="purple"
                />
              </StatsContainer>

              {/* The issues of trial runs are counted apart: said here, with the way to them and back */}
              {filters.runs === TRIAL_RUNS ? (
                <TrialNote $variant="warning" data-testid="trial-view">
                  <span>{t('issues.trialOnly')}</span>
                  <Button type="button" $variant="secondary" $size="sm" onClick={() => setFilter('runs', '')}>{t('issues.trialBack')}</Button>
                </TrialNote>
              ) : summary.trialIssues > 0 && (
                <TrialNote $variant="info" data-testid="trial-left-out">
                  <span>{t('issues.trialLeftOut', { count: summary.trialIssues })}</span>
                  <Button type="button" $variant="secondary" $size="sm" onClick={() => setFilter('runs', TRIAL_RUNS)}>{t('issues.trialShow')}</Button>
                </TrialNote>
              )}

              {/* The calls that are not problems (waiting for material, need help), each kind counted apart */}
              {summary.otherCalls?.length > 0 && (
                <TrialNote $variant="info" data-testid="other-calls">
                  <span>
                    {t('issues.otherCalls')}{' '}
                    {summary.otherCalls.map(kind => (kind.medianMinutesToClose !== null
                      ? t('issues.otherCallTimed', { name: localName(kind, 'name'), count: kind.count, minutes: Math.round(kind.medianMinutesToClose) })
                      : t('issues.otherCall', { name: localName(kind, 'name'), count: kind.count }))).join(' · ')}
                  </span>
                </TrialNote>
              )}

              {(summary.fixFromReportCount > 0 || summary.untimedCount > 0) && (
                <InfoBox $variant="info">
                  {t('issues.timesExplained')}
                  {summary.fixFromReportCount > 0 && ` ${t('issues.neverStarted', { count: summary.fixFromReportCount })}`}
                  {summary.untimedCount > 0 && ` ${t('issues.untimed', { count: summary.untimedCount })}`}
                </InfoBox>
              )}

              <DashboardSection>
                <SectionTitle>{t('issues.whereIssuesComeFrom')}</SectionTitle>
                <ChartsGrid>
                  <ChartCard data-tour="pareto">
                    <ChartHeader>
                      <ChartTitle>{t(causeView === 'problem' ? 'issues.issuesByProblem' : 'issues.issuesByRootCause')}</ChartTitle>
                      <ToggleRow>
                        <Button $size="sm" $variant={causeView === 'problem' ? 'primary' : 'outline'} onClick={() => setCauseView('problem')}>
                          {t('issues.problem')}
                        </Button>
                        <Button $size="sm" $variant={causeView === 'rootCause' ? 'primary' : 'outline'} onClick={() => setCauseView('rootCause')}>
                          {t('issues.rootCause')}
                        </Button>
                      </ToggleRow>
                    </ChartHeader>
                    <ParetoChart
                      title={t(causeView === 'problem' ? 'issues.issuesByProblem' : 'issues.issuesByRootCause')}
                      data={causeData}
                      emptyMessage={t(causeView === 'problem' ? 'issues.noIssuesInThisPeriod' : 'issues.noRootCausesInPeriod')}
                      onBarClick={openCauseBar}
                    />
                    {causeData.length > 0 && <BarHint>{t('issues.clickABarToSee')}</BarHint>}
                    {/* Fixes whose cause nobody knows yet: counted, and left out of the causes */}
                    {causeView === 'rootCause' && data?.notKnownYet?.count > 0 && (
                      <SecondaryText data-testid="not-known-yet">{t('issues.notKnownYet', { count: data.notKnownYet.count })}</SecondaryText>
                    )}
                    {causeView === 'rootCause' && <DidItHold rows={causeData} held={summary?.held} days={summary?.cameBackDays} onOpen={openCauseBar} />}
                  </ChartCard>

                  <ChartCard>
                    <ChartHeader>
                      <ChartTitle>{lineChart.title}</ChartTitle>
                      {lineChart.drilled && !filters.line && (
                        <Button $variant="outline" $size="sm" onClick={() => setDrillLineId(null)}>
                          {t('issues.allLines', { lines: terms.lower.lines })}
                        </Button>
                      )}
                    </ChartHeader>
                    <ParetoChart
                      title={lineChart.title}
                      data={lineChart.rows}
                      emptyMessage={t('issues.noIssuesInThisPeriod')}
                      onBarClick={lineChart.drilled ? null : handleLineBarClick}
                    />
                  </ChartCard>
                </ChartsGrid>
              </DashboardSection>

              <DashboardSection>
                <SectionTitle>{t('issues.howFastIssuesGetHandled')}</SectionTitle>
                <ChartCard data-tour="shift-times">
                  <ChartTitle>{t('issues.medianTimesByShift')}</ChartTitle>
                  <MedianTimesChart
                    title={t('issues.medianTimesByShift')}
                    summary={t('issues.summary.shifts', { shifts: data.byShift.map(s => `${shiftName(s, t)} ${formatMinutes(s.fix.median)}`).join(', ') })}
                    rows={data.byShift.map(s => ({ ...s, label: shiftName(s, t), detail: SHIFTS[s.key]?.hours || s.hours }))}
                  />
                </ChartCard>
                {/* By crew, for a plant that has crews: the crew the patterns said was on */}
                {data.byCrew?.length > 0 && (
                  <ChartCard data-testid="crew-times">
                    <ChartTitle>{t('issues.medianTimesByCrew')}</ChartTitle>
                    <SecondaryText>{t('issues.byCrewNote')}</SecondaryText>
                    <MedianTimesChart
                      title={t('issues.medianTimesByCrew')}
                      summary={t('issues.summary.crews', { crews: data.byCrew.map(c => `${crewName(c)} ${formatMinutes(c.fix.median)}`).join(', ') })}
                      rows={data.byCrew.map(c => ({ ...c, label: crewName(c) }))}
                    />
                  </ChartCard>
                )}
                {/* Of that time to fix, how much was waiting for parts (only when some was) */}
                <WaitingForParts partsWait={data.partsWait} />
              </DashboardSection>

              <DashboardSection>
                <SectionTitle>{t('issues.whenIssuesHappen')}</SectionTitle>
                <ChartsGrid>
                  <ChartCard>
                    <ChartTitle>{t('issues.issuesByWeekdayAndHour')}</ChartTitle>
                    <IssueHeatmap cells={data.heatmap} />
                  </ChartCard>
                  <ChartCard data-tour="weekly-trend">
                    <ChartTitle>{t('issues.issuesPerWeek')}</ChartTitle>
                    <WeeklyTrendChart trend={data.trend} range={data.range} />
                  </ChartCard>
                </ChartsGrid>
              </DashboardSection>

              <DashboardSection>
                <SectionTitle>{t('issues.topProblems')}</SectionTitle>
                <TopProblemsTable rows={data.top} range={data.range} shift={filters.shift || null} lineLabel={terms.line} />
              </DashboardSection>

              {/* It names people, so only for roles that hold its own permission */}
              {hasPermission(user, 'VIEW_KNOWLEDGE_REPORT') && (
                <WhoCanFixWhat
                  filters={filters}
                  onOpen={row => setOpenBar({ kind: 'problem', label: row.problem, title: row.title, key: row.problemKey, lineId: row.lineId })}
                />
              )}
            </MainContent>
          </DashboardContainer>
        )}
      </Content>
      <BarIssuesModal bar={openBar} filters={filters} suggestions={pmSuggestions} onClose={() => setOpenBar(null)} />
    </PageContainer>
  );
}

IssueAnalytics.propTypes = {
  user: PropTypes.object
};

export default IssueAnalytics;
