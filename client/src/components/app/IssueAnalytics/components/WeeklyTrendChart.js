// client/src/components/app/IssueAnalytics/components/WeeklyTrendChart.js
// Issues per week (bars) with the median time to fix (line). Weeks start on Monday,
// plant time; weeks with no issues show as zero. The first and last weeks are often only
// partly inside the date range, so they're drawn lighter and labelled, instead of looking
// like dips.

// 1. React and React hooks
import React, { useMemo } from 'react';
import { useTranslation } from 'react-i18next';

// 2. PropTypes
import PropTypes from 'prop-types';

// 3. Third-party libraries
import {
  ComposedChart, Bar, Cell, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer
} from 'recharts';

// 7. Common components
import { ChartContainer, ExpandableChart, ChartEmptyState, tooltipStyles, CHART_COLORS } from '../../common';

// 10. Local constants/config
import { addDays, plantMidnight, startOfPlantWeek } from '../../../../utils/timezone/timezoneUtils';
import { formatMinutes } from '../config/issueAnalyticsConfig';
import { formatDate } from '../../../../i18n/format';

function TrendTooltip({ active = false, payload = [] }) {
  const { t } = useTranslation('analytics');
  if (!active || !payload.length) return null;
  const row = payload[0].payload;
  return (
    <div style={tooltipStyles}>
      <strong>{t('issues.weekOf', { week: row.week })}</strong>
      {row.partial && <div>{t('issues.onlyPartOfThisWeek')}</div>}
      <div>{t('issues.issueCount', { count: row.count })}</div>
      <div>{t('issues.medianFixTooltip', { time: formatMinutes(row.fixMedian) })}</div>
    </div>
  );
}

TrendTooltip.propTypes = {
  active: PropTypes.bool,
  payload: PropTypes.array
};

function WeeklyTrendChart({ trend, range }) {
  const { t } = useTranslation('analytics');
  const data = useMemo(() => {
    const byWeek = new Map(trend.map(w => [w.week, w]));
    const rows = [];
    const start = new Date(range.start).getTime();
    const end = new Date(range.end).getTime();
    if (Number.isNaN(start) || Number.isNaN(end)) return rows;
    // The plant's own weeks, as the server counted them
    for (let key = startOfPlantWeek(range.start); plantMidnight(key).getTime() < end; key = addDays(key, 7)) {
      const week = plantMidnight(key);
      const found = byWeek.get(key);
      const partial = week.getTime() < start || plantMidnight(addDays(key, 7)).getTime() > end;
      rows.push({
        week: formatDate(week, 'shortDate'),
        label: partial ? t('issues.partWeek', { week: formatDate(week, 'shortDate') }) : formatDate(week, 'shortDate'),
        partial,
        count: found?.count || 0,
        fixMedian: found?.fix?.median ?? null
      });
    }
    return rows;
  }, [trend, range, t]);

  if (!trend.length) {
    return <ChartEmptyState><span>{t('issues.noIssuesInThisPeriod')}</span></ChartEmptyState>;
  }

  return (
    <ExpandableChart
      title={t('issues.issuesPerWeek')}
      summary={t('issues.summary.weekly', { weeks: data.filter(r => !r.partial).slice(-4).map(r => `${r.week} ${r.count}`).join(', ') })}
    >
      <ChartContainer $height="300px">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={data}>
            <CartesianGrid strokeDasharray="3 3" stroke="#f3f4f6" />
            <XAxis dataKey="label" tick={{ fontSize: 12 }} stroke="#6b7280" />
            <YAxis yAxisId="count" allowDecimals={false} tick={{ fontSize: 12 }} stroke="#6b7280" />
            <YAxis yAxisId="minutes" orientation="right" unit="m" tick={{ fontSize: 12 }} stroke="#6b7280" />
            <Tooltip content={<TrendTooltip />} />
            <Legend />
            <Bar yAxisId="count" dataKey="count" name={t('issues.issues')} fill={CHART_COLORS.primary} maxBarSize={60}>
              {data.map(row => (
                <Cell key={row.label} fill={CHART_COLORS.primary} fillOpacity={row.partial ? 0.4 : 1} />
              ))}
            </Bar>
            <Line yAxisId="minutes" type="monotone" dataKey="fixMedian" name={t('issues.medianTimeToFix')} stroke={CHART_COLORS.success} strokeWidth={2} dot={{ r: 3 }} connectNulls />
          </ComposedChart>
        </ResponsiveContainer>
      </ChartContainer>
    </ExpandableChart>
  );
}

WeeklyTrendChart.propTypes = {
  trend: PropTypes.arrayOf(PropTypes.shape({
    week: PropTypes.string,
    count: PropTypes.number,
    fix: PropTypes.shape({ median: PropTypes.number })
  })).isRequired,
  range: PropTypes.shape({ start: PropTypes.string, end: PropTypes.string }).isRequired
};

export default WeeklyTrendChart;
