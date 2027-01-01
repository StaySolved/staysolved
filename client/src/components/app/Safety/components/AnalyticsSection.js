// components/Safety/components/AnalyticsSection.js - ALIGNED WITH DASHBOARD STANDARDS

import React from 'react';
import PropTypes from 'prop-types';
import styled, { useTheme } from 'styled-components';
import { useTranslation } from 'react-i18next';
import i18n from '../../../../i18n';
import { BarChart3, Activity, PieChart } from 'lucide-react';
import { 
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer,
  PieChart as RechartssPieChart, Pie, Cell
} from 'recharts';
import { useIncidentTypes } from '../../../../hooks/useIncidentTypes';
import { mixins } from '../../../../styles/app/theme';

// Styled Components
const AnalyticsContainer = styled.div`
  margin-bottom: ${({ theme }) => theme.spacing[4]};
`;

const AnalyticsTitle = styled.h2`
  font-size: ${({ theme }) => theme.typography.fontSizes.xl};
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  margin-bottom: ${({ theme }) => theme.spacing[4]};
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
`;

const ChartContainer = styled.div`
  background-color: ${({ theme }) => theme.colors.neutral.background.light};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  box-shadow: ${({ theme }) => theme.shadows.sm};
  border: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
  padding: ${({ theme }) => theme.spacing[4]};

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    padding: ${({ theme }) => theme.spacing[3]};
  }
`;

const ChartTitle = styled.h3`
  font-size: ${({ theme }) => theme.typography.fontSizes.lg};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  margin-bottom: ${({ theme }) => theme.spacing[4]};
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
`;

const ChartContent = styled.div`
  height: 300px;
`;

const LoadingContainer = styled.div`
  ${mixins.flexCenter};
  padding: ${({ theme }) => theme.spacing[8]};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
`;

const LoadingSpinner = styled.div`
  display: inline-block;
  width: ${({ theme }) => theme.spacing[6]};
  height: ${({ theme }) => theme.spacing[6]};
  border: 2px solid ${({ theme }) => theme.colors.neutral.border.main};
  border-radius: 50%;
  border-top-color: ${({ theme }) => theme.colors.primary.main};
  animation: spin 1s ease-in-out infinite;
  margin-right: ${({ theme }) => theme.spacing[3]};

  @keyframes spin {
    to { transform: rotate(360deg); }
  }
`;

const EmptyStateContainer = styled.div`
  ${mixins.flexCenter};
  flex-direction: column;
  text-align: center;
  padding: ${({ theme }) => theme.spacing[8]};
`;

const EmptyStateIcon = styled.div`
  margin-bottom: ${({ theme }) => theme.spacing[4]};
  color: ${({ theme }) => theme.colors.neutral.text.hint};
`;

const EmptyStateTitle = styled.h3`
  font-size: ${({ theme }) => theme.typography.fontSizes.lg};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  margin-bottom: ${({ theme }) => theme.spacing[2]};
`;

const EmptyStateText = styled.p`
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  margin: 0;
`;

const ChartsGrid = styled.div`
  display: grid;
  grid-template-columns: 1fr;
  gap: ${({ theme }) => theme.spacing[4]};

  @media (min-width: ${({ theme }) => theme.breakpoints.lg}) {
    grid-template-columns: ${({ $hasTwoCharts }) => $hasTwoCharts ? '2fr 1fr' : '1fr'};
  }
`;

const CHART_COLORS = {
  primary: '#2563eb',
  secondary: '#7c3aed', 
  success: '#059669',
  warning: '#d97706',
  danger: '#dc2626',
  info: '#0891b2'
};

const PIE_COLORS = ['#2563eb', '#7c3aed', '#059669', '#d97706', '#dc2626', '#0891b2'];

function MonthlyTrendChart({ data, theme }) {
  const { t } = useTranslation('safety');
  const chartData = data?.map(item => ({
    month: new Date(Date.UTC(item._id.year, item._id.month - 1, 15)).toLocaleDateString(i18n.language, { month: 'short', year: 'numeric', timeZone: 'UTC' }),
    count: item.count
  })) || [];

  if (chartData.length === 0) {
    return (
      <ChartContainer>
        <ChartTitle>
          <Activity size={20} />
          {t('analyticsSection.incidentTrends')}
        </ChartTitle>
        <EmptyStateContainer>
          <EmptyStateText>{t('analyticsSection.noTrendDataAvailable')}</EmptyStateText>
        </EmptyStateContainer>
      </ChartContainer>
    );
  }

  return (
    <ChartContainer>
      <ChartTitle>
        <Activity size={20} />
        {t('analyticsSection.incidentTrends')}
      </ChartTitle>
      <ChartContent>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={chartData}>
            <CartesianGrid strokeDasharray="3 3" stroke="#f3f4f6" />
            <XAxis dataKey="month" stroke="#6b7280" fontSize={12} />
            <YAxis stroke="#6b7280" fontSize={12} allowDecimals={false} />
            <Tooltip
              contentStyle={{ backgroundColor: theme.colors.neutral.background.light, border: `1px solid ${theme.colors.neutral.border.light}`, borderRadius: '6px' }}
            />
            <Line
              type="monotone"
              dataKey="count"
              stroke={CHART_COLORS.primary}
              strokeWidth={3}
              name={t('analyticsSection.totalIncidents')}
              dot={{ fill: CHART_COLORS.primary, r: 4 }}
              activeDot={{ r: 6 }}
            />
          </LineChart>
        </ResponsiveContainer>
      </ChartContent>
    </ChartContainer>
  );
}

// One count a month: { _id: { year, month }, count }
const monthCountsType = PropTypes.arrayOf(PropTypes.shape({
  _id: PropTypes.shape({ year: PropTypes.number, month: PropTypes.number }),
  count: PropTypes.number
}));

// One count per kind of incident: { _id: the kind's key, count }
const kindCountsType = PropTypes.arrayOf(PropTypes.shape({
  _id: PropTypes.string,
  count: PropTypes.number
}));

MonthlyTrendChart.propTypes = {
  data: monthCountsType,
  // The app's theme (styled-components)
  theme: PropTypes.object.isRequired
};

function TypeDistributionChart({ data, theme }) {
  const { t } = useTranslation('safety');
  // The plant's kinds of incident, by name
  const kinds = useIncidentTypes();
  const chartData = data?.map((item, index) => ({
    name: kinds.nameOf(item._id),
    value: item.count,
    fill: PIE_COLORS[index % PIE_COLORS.length]
  })) || [];

  if (chartData.length === 0) {
    return (
      <ChartContainer>
        <ChartTitle>
          <PieChart size={20} />
          {t('analyticsSection.incidentsByType')}
        </ChartTitle>
        <EmptyStateContainer>
          <EmptyStateText>{t('analyticsSection.noTypeDataAvailable')}</EmptyStateText>
        </EmptyStateContainer>
      </ChartContainer>
    );
  }

  return (
    <ChartContainer>
      <ChartTitle>
        <PieChart size={20} />
        {t('analyticsSection.incidentsByType')}
      </ChartTitle>
      <ChartContent>
        <ResponsiveContainer width="100%" height="100%">
          <RechartssPieChart>
            <Tooltip
              contentStyle={{ backgroundColor: theme.colors.neutral.background.light, border: `1px solid ${theme.colors.neutral.border.light}`, borderRadius: '6px' }}
            />
            <Legend 
              verticalAlign="bottom" 
              height={36}
              iconType="circle"
            />
            <Pie
              data={chartData}
              cx="50%"
              cy="45%"
              outerRadius={80}
              dataKey="value"
              label={({ percent }) => `${(percent * 100).toFixed(0)}%`}
              labelLine={false}
            >
              {chartData.map((entry, index) => (
                <Cell key={`cell-${index}`} fill={entry.fill} />
              ))}
            </Pie>
          </RechartssPieChart>
        </ResponsiveContainer>
      </ChartContent>
    </ChartContainer>
  );
}

TypeDistributionChart.propTypes = {
  data: kindCountsType,
  // The app's theme (styled-components)
  theme: PropTypes.object.isRequired
};

export function AnalyticsSection({ analytics, loading }) {
  const { t } = useTranslation('safety');
  const theme = useTheme();

  if (loading) {
    return (
      <AnalyticsContainer>
        <AnalyticsTitle>
          <BarChart3 size={20} />
          {t('analyticsSection.analyticsTrends')}
        </AnalyticsTitle>
        <ChartContainer>
          <LoadingContainer>
            <LoadingSpinner />
            {t('analyticsSection.loadingAnalytics')}
          </LoadingContainer>
        </ChartContainer>
      </AnalyticsContainer>
    );
  }

  if (!analytics) {
    return (
      <AnalyticsContainer>
        <AnalyticsTitle>
          <BarChart3 size={20} />
          {t('analyticsSection.analyticsTrends')}
        </AnalyticsTitle>
        <ChartContainer>
          <EmptyStateContainer>
            <EmptyStateIcon>
              <BarChart3 size={48} />
            </EmptyStateIcon>
            <EmptyStateTitle>{t('analyticsSection.analyticsUnavailable')}</EmptyStateTitle>
            <EmptyStateText>{t('analyticsSection.analyticsDataCouldNotBe')}</EmptyStateText>
          </EmptyStateContainer>
        </ChartContainer>
      </AnalyticsContainer>
    );
  }

  const hasTypeDistribution = analytics.typeDistribution && analytics.typeDistribution.length > 0;

  return (
    <AnalyticsContainer>
      <AnalyticsTitle>
        <BarChart3 size={20} />
        {t('analyticsSection.analyticsTrends')}
      </AnalyticsTitle>
      
      <ChartsGrid $hasTwoCharts={hasTypeDistribution}>
        {/* Incident Trends */}
        <MonthlyTrendChart data={analytics.monthlyTrend} theme={theme} />
        
        {/* Type Distribution (if available) */}
        {hasTypeDistribution && (
          <TypeDistributionChart data={analytics.typeDistribution} theme={theme} />
        )}
      </ChartsGrid>
    </AnalyticsContainer>
  );
}

AnalyticsSection.propTypes = {
  analytics: PropTypes.shape({
    typeDistribution: kindCountsType,
    monthlyTrend: monthCountsType
  }),
  loading: PropTypes.bool
};
