// client/src/components/app/QualityManagement/QualityAnalytics.js
// Quality Analytics Dashboard - displays trends, disposition breakdowns, and metrics

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import PropTypes from 'prop-types';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { useList } from '../../../hooks/useList';

// Icons removed per design requirements

import { api } from '../../../utils/apiClient';

import { usePlantTerms, usePlantSettings } from '../../../hooks';
import { 
  PageContainer, 
  Content,
  PageTitle,
  ErrorMessage,
  LoadingSpinner,
  DashboardSection,
  DashboardContainer,
  MainContent,
  SecondaryText,
  Badge,
  ListContainer,
  ListItemCard,
  // Shared filter components
  FilterBar,
  FilterGroup,
  FilterLabel,
  CollapsibleFilterBar,
  SearchableFilterSelect,
  // Stats components  
  StatsContainer,
  StatCardComponent,
  // Shared chart components
  ChartsGrid,
  ChartCard,
  ChartTitle,
  ChartContainer,
  ChartEmptyState,
  DataTableContainer,
  DataTable,
  ExpandableChart,
  tooltipStyles,
  CHART_COLORS
} from '../common';

import {
  LineChart, Line, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend,
  ResponsiveContainer, PieChart, Pie, Cell
} from 'recharts';
import { FACILITY_TIMEZONE } from '../../../constants/facility';
import i18n from '../../../i18n';
import { errorMessage } from '../../../i18n/errors';
import { hasPermission } from '../../../utils/permissions';

// ==================== CONSTANTS ====================

// A disposition's colour follows what it counts as (the plant names its own dispositions)
const MEANING_COLORS = {
  scrapped: '#ef4444',   // Red - danger
  reworked: '#f59e0b',   // Amber - warning
  sorted: '#0ea5e9',     // Sky blue - info
  released: '#22c55e',   // Green - success
  concession: '#84cc16', // Lime: released, with a condition
  downgraded: '#a16207', // Brown
  returned: '#8b5cf6',   // Purple
  mixed: '#64748b'       // Slate - split across several dispositions
};
const MEANING_BADGES = { released: 'success', concession: 'success', scrapped: 'danger', reworked: 'warning' };

// ==================== HELPER FUNCTIONS ====================

const formatFacilityDate = (dateStr, options = {}) => {
  const defaultOptions = { 
    timeZone: FACILITY_TIMEZONE,
    month: 'short', 
    day: 'numeric',
    ...options
  };
  return new Date(dateStr).toLocaleDateString(i18n.language, defaultOptions);
};

const formatDateTime = (dateStr) => {
  if (!dateStr) return '—';
  return new Date(dateStr).toLocaleString(i18n.language, {
    timeZone: FACILITY_TIMEZONE,
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit'
  });
};

// ==================== STYLED COMPONENTS ====================
// Only styles specific to Quality Analytics

const SectionHeader = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: ${({ theme }) => theme.spacing[2]};
  margin-bottom: ${({ theme }) => theme.spacing[4]};
  color: ${({ theme }) => theme.colors.primary.text};
  font-size: ${({ theme }) => theme.typography.fontSizes.lg};
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
`;

const SectionHeaderNote = styled.span`
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  font-weight: ${({ theme }) => theme.typography.fontWeights.normal};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
`;

const RecentDispositionsCard = styled(DashboardSection)`
  margin-top: ${({ theme }) => theme.spacing[4]};
`;

const DispositionItem = styled(ListItemCard)`
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[3]};
  border-left: 3px solid ${({ $means }) => MEANING_COLORS[$means] || '#6b7280'};

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    flex-direction: column;
    align-items: flex-start;
  }
`;

const DispositionContent = styled.div`
  flex: 1;
  min-width: 0;
`;

const DispositionTitle = styled.div`
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  margin-bottom: ${({ theme }) => theme.spacing[1]};
`;

const DispositionMeta = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: ${({ theme }) => theme.spacing[2]};
  align-items: center;
`;

const ToolingBreakdownCard = styled(DashboardSection)`
  margin-top: ${({ theme }) => theme.spacing[4]};
`;

const PartBreakdownCard = styled(DashboardSection)`
  margin-top: ${({ theme }) => theme.spacing[4]};
`;

// ==================== MAIN COMPONENT ====================

function QualityAnalytics({ user }) {
  // The tooling filter only for people who may list tooling (asking anyway is refused, and
  // each refusal is written to the security log)
  const canSeeTooling = hasPermission(user, 'VIEW_TOOLING') || hasPermission(user, 'MANAGE_TOOLING');
  const { t } = useTranslation('quality');
  // The plant's dispositions, in its own words; "mixed" is a split across several
  const dispositions = useList('dispositions');
  const { nameOf, meansOf } = dispositions;
  const saysDisposition = useCallback(status => (status === 'mixed' ? t('qualityAnalytics.mixed') : nameOf(status)), [nameOf, t]);
  const meansDisposition = useCallback(status => (status === 'mixed' ? 'mixed' : meansOf(status)), [meansOf]);
  const terms = usePlantTerms();
  // Consolidated state
  const [state, setState] = useState({
    analytics: null,
    recentDispositions: [],
    lines: [],
    toolings: [],
    loading: true,
    error: null
  });
  
  // Filter state. The time range stays null until someone picks one: the demo opens on
  // its whole history (as Issue Analytics does), anywhere else on the last 30 days
  const { demoMode } = usePlantSettings();
  const defaultRange = demoMode ? '90' : '30';
  const [filters, setFilters] = useState({
    dateRange: null,
    lineId: 'all',
    toolingId: 'all'
  });
  const dateRange = filters.dateRange || defaultRange;

  // Calculate active filter count for CollapsibleFilterBar badge
  const activeFilterCount = useMemo(() => {
    let count = 0;
    if (dateRange !== defaultRange) count++;
    if (filters.lineId !== 'all') count++;
    if (filters.toolingId !== 'all') count++;
    return count;
  }, [dateRange, defaultRange, filters.lineId, filters.toolingId]);

  // Fetch analytics data
  const fetchAnalyticsData = useCallback(async () => {
    try {
      setState(prev => ({
        ...prev,
        loading: true,
        error: null
      }));

      const params = { dateRange };
      if (filters.lineId !== 'all') {
        params.lineId = filters.lineId;
      }
      if (filters.toolingId !== 'all') {
        params.toolingId = filters.toolingId;
      }

      const [analyticsRes, dispositionsRes, linesRes, toolingsRes] = await Promise.all([
        api.quality.getAnalytics(params),
        api.quality.getRecentDispositions({ limit: 10 }),
        // The two lists only fill the filters: someone who may see quality but not the tooling
        // list (a quality technician) still gets the page. The whole page failed for them.
        api.lines.getAll({ fields: 'basic' }).catch(() => ({})),
        (canSeeTooling ? api.toolings.getAll() : Promise.resolve({})).catch(() => ({}))
      ]);

      setState(prev => ({
        ...prev,
        analytics: analyticsRes.data || analyticsRes,
        recentDispositions: dispositionsRes.data?.dispositions || dispositionsRes.dispositions || [],
        lines: linesRes.data?.lines || linesRes.lines || [],
        toolings: toolingsRes.data?.toolings || toolingsRes.toolings || [],
        loading: false
      }));

    } catch (err) {
      console.error('Failed to fetch quality analytics:', err);
      setState(prev => ({
        ...prev,
        error: errorMessage(err, 'quality:qualityAnalytics.failedToLoadQualityAnalytics'),
        loading: false
      }));
    }
  }, [dateRange, filters.lineId, filters.toolingId, canSeeTooling]);

  useEffect(() => {
    fetchAnalyticsData();
  }, [fetchAnalyticsData]);

  // Event handlers
  const handleFilterChange = useCallback((key, value) => {
    setFilters(prev => ({ ...prev, [key]: value }));
  }, []);

  // Prepare chart data - memoized for performance
  const trendChartData = useMemo(() => {
    if (!state.analytics?.trends?.length) return [];
    return state.analytics.trends.map(day => ({
      date: formatFacilityDate(day.date),
      'Quality Issues': day.totalIssues,
      'On Hold': day.productOnHold,
      'Dispositioned': day.dispositioned
    }));
  }, [state.analytics?.trends]);

  const dispositionPieData = useMemo(() => {
    if (!state.analytics?.dispositionBreakdown?.length) return [];
    return state.analytics.dispositionBreakdown.map(d => ({
      name: saysDisposition(d.status),
      value: d.count,
      color: MEANING_COLORS[meansDisposition(d.status)] || CHART_COLORS.primary
    }));
  }, [state.analytics?.dispositionBreakdown, saysDisposition, meansDisposition]);

  const lineBarData = useMemo(() => {
    if (!state.analytics?.lineBreakdown?.length) return [];
    return state.analytics.lineBreakdown.map(m => ({
      name: m.lineName,
      'Total Issues': m.totalIssues,
      'On Hold': m.onHold,
      'Dispositioned': m.dispositioned
    }));
  }, [state.analytics?.lineBreakdown]);

  // Loading state
  if (state.loading) {
    return (
      <PageContainer>
        <Content>
          <LoadingSpinner message={t('qualityAnalytics.loadingQualityAnalytics')} />
        </Content>
      </PageContainer>
    );
  }

  const summary = state.analytics?.summary || {};
  const holdTimeMetrics = state.analytics?.holdTimeMetrics || {};

  return (
    <PageContainer>
      <Content>
        {/* Header */}
        <PageTitle>{t('qualityAnalytics.qualityAnalytics')}</PageTitle>

        {/* Filters - Collapsible */}
        <CollapsibleFilterBar 
          title={t('qualityAnalytics.filters')} 
          activeFilterCount={activeFilterCount}
        >
          <FilterBar>
            <FilterGroup>
              <FilterLabel>{t('qualityAnalytics.timeRange')}</FilterLabel>
              <SearchableFilterSelect
                value={dateRange}
                onChange={(e) => handleFilterChange('dateRange', e.target.value)}
                options={[
                  { value: '7', label: t('qualityAnalytics.last7Days') },
                  { value: '14', label: t('qualityAnalytics.last14Days') },
                  { value: '30', label: t('qualityAnalytics.last30Days') },
                  { value: '60', label: t('qualityAnalytics.last60Days') },
                  { value: '90', label: t('qualityAnalytics.last90Days') }
                ]}
                showAllOption={false}
                placeholder={t('qualityAnalytics.selectTimeRange')}
              />
            </FilterGroup>
            
            <FilterGroup>
              <FilterLabel>{terms.line}</FilterLabel>
              <SearchableFilterSelect
                value={filters.lineId}
                onChange={(e) => handleFilterChange('lineId', e.target.value)}
                options={state.lines
                  .sort((a, b) => (a.name || '').localeCompare(b.name || ''))
                  .map(line => ({ value: line._id, label: line.name }))}
                allLabel={t('qualityAnalytics.all', { lines: terms.lines })}
                allValue="all"
                placeholder={t('qualityAnalytics.search', { lines: terms.lower.lines })}
              />
            </FilterGroup>

            <FilterGroup>
              <FilterLabel>{terms.tooling}</FilterLabel>
              <SearchableFilterSelect
                value={filters.toolingId}
                onChange={(e) => handleFilterChange('toolingId', e.target.value)}
                options={state.toolings
                  .sort((a, b) => (a.name || '').localeCompare(b.name || ''))
                  .map(tooling => ({ value: tooling._id, label: tooling.name }))}
                allLabel={t('qualityAnalytics.all2', { toolings: terms.toolings })}
                allValue="all"
                placeholder={t('qualityAnalytics.search2', { toolings: terms.lower.toolings })}
              />
            </FilterGroup>
          </FilterBar>
        </CollapsibleFilterBar>

        {state.error && <ErrorMessage>{state.error}</ErrorMessage>}

        <DashboardContainer>
          <MainContent>
            {/* Summary Statistics - Using shared StatsContainer */}
            <StatsContainer>
              <StatCardComponent
                title={t('qualityAnalytics.totalQualityIssues')}
                value={summary.totalQualityIssues || 0}
                variant="blue"
              />
              <StatCardComponent
                title={t('qualityAnalytics.productOnHold')}
                value={summary.productOnHold || 0}
                variant="orange"
              />
              <StatCardComponent
                title={t('qualityAnalytics.dispositioned')}
                value={summary.dispositioned || 0}
                variant="green"
              />
              <StatCardComponent
                title={t('qualityAnalytics.issuesResolved')}
                value={summary.issuesResolved || 0}
                variant="green"
              />
            </StatsContainer>

            {/* Hold Time Metrics Section */}
            {holdTimeMetrics.totalDispositioned > 0 && (
              <StatsContainer>
                <StatCardComponent
                  title={t('qualityAnalytics.avgHoldTimeHrs')}
                  value={holdTimeMetrics.avgHoldTimeHours || '—'}
                  variant="blue"
                />
                <StatCardComponent
                  title={t('qualityAnalytics.minHoldTimeHrs')}
                  value={holdTimeMetrics.minHoldTimeHours || '—'}
                  variant="green"
                />
                <StatCardComponent
                  title={t('qualityAnalytics.maxHoldTimeHrs')}
                  value={holdTimeMetrics.maxHoldTimeHours || '—'}
                  variant="orange"
                />
                <StatCardComponent
                  title={t('qualityAnalytics.totalDispositioned')}
                  value={holdTimeMetrics.totalDispositioned}
                  variant="blue"
                />
              </StatsContainer>
            )}

            {/* Analytics Charts Section */}
            <DashboardSection>
              <SectionHeader>
                {t('qualityAnalytics.analyticsTrends')}
              </SectionHeader>
              
              <ChartsGrid>
                {/* Trend Chart */}
                <ChartCard>
                  <ChartTitle>
                    {t('qualityAnalytics.qualityIssueTrends')}
                  </ChartTitle>
                  {trendChartData.length > 0 ? (
                    <ExpandableChart 
                      title={t('qualityAnalytics.qualityIssueTrends')}
                    >
                      <ChartContainer $height="300px">
                        <ResponsiveContainer width="100%" height="100%">
                          <LineChart data={trendChartData}>
                            <CartesianGrid strokeDasharray="3 3" stroke="#f3f4f6" />
                            <XAxis dataKey="date" tick={{ fontSize: 12 }} stroke="#6b7280" />
                            <YAxis tick={{ fontSize: 12 }} stroke="#6b7280" />
                            <Tooltip contentStyle={tooltipStyles} />
                            <Legend />
                            <Line 
                              type="monotone" 
                              dataKey="Quality Issues" 
                              stroke={CHART_COLORS.primary} 
                              strokeWidth={2}
                              dot={{ r: 4, fill: CHART_COLORS.primary }}
                              activeDot={{ r: 6 }}
                            />
                            <Line 
                              type="monotone" 
                              dataKey="On Hold" name={t('qualityAnalytics.onHoldShort')} 
                              stroke={CHART_COLORS.warning} 
                              strokeWidth={2}
                              dot={{ r: 4, fill: CHART_COLORS.warning }}
                            />
                            <Line 
                              type="monotone" 
                              dataKey="Dispositioned" name={t('qualityAnalytics.dispositioned')} 
                              stroke={CHART_COLORS.success} 
                              strokeWidth={2}
                              dot={{ r: 4, fill: CHART_COLORS.success }}
                            />
                          </LineChart>
                        </ResponsiveContainer>
                      </ChartContainer>
                    </ExpandableChart>
                  ) : (
                    <ChartEmptyState>
                      <span>{t('qualityAnalytics.noTrendDataAvailableFor')}</span>
                    </ChartEmptyState>
                  )}
                </ChartCard>

                {/* Disposition Pie Chart */}
                <ChartCard>
                  <ChartTitle>
                    {t('qualityAnalytics.dispositionBreakdown')}
                  </ChartTitle>
                  {dispositionPieData.length > 0 ? (
                    <ExpandableChart 
                      title={t('qualityAnalytics.dispositionBreakdown')}
                    >
                      <ChartContainer $height="300px">
                        <ResponsiveContainer width="100%" height="100%">
                          <PieChart>
                            <Pie
                              data={dispositionPieData}
                              cx="50%"
                              cy="45%"
                              labelLine={false}
                              label={({ percent }) => `${(percent * 100).toFixed(0)}%`}
                              outerRadius={80}
                              dataKey="value"
                            >
                              {dispositionPieData.map((entry, index) => (
                                <Cell key={`cell-${index}`} fill={entry.color} />
                              ))}
                            </Pie>
                            <Tooltip contentStyle={tooltipStyles} />
                            <Legend verticalAlign="bottom" height={36} iconType="circle" />
                          </PieChart>
                        </ResponsiveContainer>
                      </ChartContainer>
                    </ExpandableChart>
                  ) : (
                    <ChartEmptyState>
                      <span>{t('qualityAnalytics.noDispositionDataAvailable')}</span>
                    </ChartEmptyState>
                  )}
                </ChartCard>
              </ChartsGrid>

              {/* Line Breakdown Chart - Full Width */}
              <ChartCard style={{ marginTop: '24px' }}>
                <ChartTitle>
                  {t('qualityAnalytics.qualityIssuesBy', { line: terms.line })}
                </ChartTitle>
                {lineBarData.length > 0 ? (
                  <ExpandableChart 
                    title={t('qualityAnalytics.qualityIssuesBy', { line: terms.line })}
                  >
                    <ChartContainer $height="300px">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={lineBarData} margin={{ top: 5, right: 20, left: 10, bottom: 60 }}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#f3f4f6" />
                          <XAxis 
                            dataKey="name" 
                            tick={{ fontSize: 12 }} 
                            stroke="#6b7280"
                            angle={-45}
                            textAnchor="end"
                            height={80}
                          />
                          <YAxis tick={{ fontSize: 12 }} stroke="#6b7280" />
                          <Tooltip contentStyle={tooltipStyles} />
                          <Legend />
                          <Bar dataKey="Total Issues" name={t('qualityAnalytics.totalIssues')} fill={CHART_COLORS.primary} />
                          <Bar dataKey="On Hold" name={t('qualityAnalytics.onHoldShort')} fill={CHART_COLORS.warning} />
                          <Bar dataKey="Dispositioned" name={t('qualityAnalytics.dispositioned')} fill={CHART_COLORS.success} />
                        </BarChart>
                      </ResponsiveContainer>
                    </ChartContainer>
                  </ExpandableChart>
                ) : (
                  <ChartEmptyState>
                    <span>{t('qualityAnalytics.noDataAvailable', { line: terms.lower.line })}</span>
                  </ChartEmptyState>
                )}
              </ChartCard>
            </DashboardSection>

            {/* Tooling Breakdown Table */}
            {state.analytics?.toolingBreakdown?.length > 0 && (
              <ToolingBreakdownCard>
                <SectionHeader>
                  <span>{t('qualityAnalytics.topAffected', { toolings: terms.toolings })}</span>
                  <SectionHeaderNote>{t('qualityAnalytics.showingTop10')}</SectionHeaderNote>
                </SectionHeader>
                <DataTableContainer>
                  <DataTable>
                    <thead>
                      <tr>
                        <th>{terms.tooling}</th>
                        <th>{t('qualityAnalytics.totalIssues')}</th>
                        <th>{t('qualityAnalytics.scrapped')}</th>
                        <th>{t('qualityAnalytics.reworked')}</th>
                        <th>{t('qualityAnalytics.released')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {state.analytics.toolingBreakdown.map(tooling => (
                        <tr key={tooling.toolingId}>
                          <td style={{ fontWeight: 500 }}>{tooling.toolingName}</td>
                          <td><Badge $variant="info">{tooling.totalIssues}</Badge></td>
                          <td>
                            {tooling.scrapped > 0 ? (
                              <Badge $variant="danger">{tooling.scrapped}</Badge>
                            ) : '—'}
                          </td>
                          <td>
                            {tooling.reworked > 0 ? (
                              <Badge $variant="warning">{tooling.reworked}</Badge>
                            ) : '—'}
                          </td>
                          <td>
                            {tooling.released > 0 ? (
                              <Badge $variant="success">{tooling.released}</Badge>
                            ) : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </DataTable>
                </DataTableContainer>
              </ToolingBreakdownCard>
            )}

            {/* Part Breakdown Table - Shows quantities for new data, issue counts for legacy */}
            {state.analytics?.partBreakdown?.length > 0 && (
              <PartBreakdownCard>
                <SectionHeader>
                  <span>{t('qualityAnalytics.topAffectedParts')}</span>
                  <SectionHeaderNote>{t('qualityAnalytics.showingTop10')}</SectionHeaderNote>
                </SectionHeader>
                <DataTableContainer>
                  <DataTable>
                    <thead>
                      <tr>
                        <th>{t('qualityAnalytics.partNumber')}</th>
                        <th>{t('qualityAnalytics.issues')}</th>
                        <th>{t('qualityAnalytics.scrapped')}</th>
                        <th>{t('qualityAnalytics.reworked')}</th>
                        <th>{t('qualityAnalytics.released')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {state.analytics.partBreakdown.map(part => {
                        // Determine if this part has quantity data (new format) or issue counts (legacy)
                        const hasQtyData = part.hasQuantityData || (part.scrappedQty > 0 || part.reworkedQty > 0 || part.releasedQty > 0);
                        
                        return (
                          <tr key={part.partNumber}>
                            <td style={{ fontWeight: 500 }}>{part.partNumber}</td>
                            <td><Badge $variant="info">{part.totalIssues}</Badge></td>
                            <td>
                              {hasQtyData ? (
                                // New format: show quantities with "pcs" suffix
                                part.scrappedQty > 0 ? (
                                  <Badge $variant="danger">{t('qualityAnalytics.pcs', { scrappedQty: part.scrappedQty })}</Badge>
                                ) : '—'
                              ) : (
                                // Legacy format: show issue counts with "~" prefix to indicate estimate
                                part.scrappedIssues > 0 ? (
                                  <Badge $variant="danger" title={t('qualityAnalytics.issuesNotExactCount')}>~{part.scrappedIssues}</Badge>
                                ) : '—'
                              )}
                            </td>
                            <td>
                              {hasQtyData ? (
                                part.reworkedQty > 0 ? (
                                  <Badge $variant="warning">{t('qualityAnalytics.pcs2', { reworkedQty: part.reworkedQty })}</Badge>
                                ) : '—'
                              ) : (
                                part.reworkedIssues > 0 ? (
                                  <Badge $variant="warning" title={t('qualityAnalytics.issuesNotExactCount')}>~{part.reworkedIssues}</Badge>
                                ) : '—'
                              )}
                            </td>
                            <td>
                              {hasQtyData ? (
                                part.releasedQty > 0 ? (
                                  <Badge $variant="success">{t('qualityAnalytics.pcs3', { releasedQty: part.releasedQty })}</Badge>
                                ) : '—'
                              ) : (
                                part.releasedIssues > 0 ? (
                                  <Badge $variant="success" title={t('qualityAnalytics.issuesNotExactCount')}>~{part.releasedIssues}</Badge>
                                ) : '—'
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </DataTable>
                </DataTableContainer>
                <SecondaryText $size="xs" style={{ marginTop: '8px', fontStyle: 'italic' }}>
                  {t('qualityAnalytics.valuesWithPcsShowActual')}
                </SecondaryText>
              </PartBreakdownCard>
            )}

            {/* Recent Dispositions List */}
            <RecentDispositionsCard>
              <SectionHeader>
                {t('qualityAnalytics.recentDispositions', { count: state.recentDispositions.length })}
              </SectionHeader>
              
              {state.recentDispositions.length > 0 ? (
                <ListContainer style={{ maxHeight: '400px', overflowY: 'auto' }}>
                  {state.recentDispositions.map(item => (
                    <DispositionItem 
                      key={item._id} 
                      $means={meansDisposition(item.qualityHold?.disposition?.status)}
                    >
                      <DispositionContent>
                        <DispositionTitle>{item.description}</DispositionTitle>
                        <DispositionMeta>
                          <SecondaryText $size="sm">
                            {item.line?.name || (item.standalone ? t(`placeHold.sources.${item.qualityHold?.source || 'other'}`) : t('qualityAnalytics.unknown'))}
                          </SecondaryText>
                          <Badge 
                            $variant={MEANING_BADGES[meansDisposition(item.qualityHold?.disposition?.status)] || 'info'}
                          >
                            {saysDisposition(item.qualityHold?.disposition?.status) || t('qualityAnalytics.unknown')}
                          </Badge>
                          <SecondaryText $size="xs">
                            {t('qualityAnalytics.byName', { name: item.qualityHold?.disposition?.dispositionedBy?.name || t('qualityAnalytics.unknown') })}
                          </SecondaryText>
                        </DispositionMeta>
                      </DispositionContent>
                      <SecondaryText $size="sm">
                        {formatDateTime(item.qualityHold?.disposition?.dispositionedAt)}
                      </SecondaryText>
                    </DispositionItem>
                  ))}
                </ListContainer>
              ) : (
                <ChartEmptyState>
                  <span>{t('qualityAnalytics.noRecentDispositions')}</span>
                </ChartEmptyState>
              )}
            </RecentDispositionsCard>
          </MainContent>
        </DashboardContainer>
      </Content>
    </PageContainer>
  );
}

QualityAnalytics.propTypes = {
  user: PropTypes.object
};

export default QualityAnalytics;
