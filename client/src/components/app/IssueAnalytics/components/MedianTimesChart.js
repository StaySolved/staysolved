// client/src/components/app/IssueAnalytics/components/MedianTimesChart.js
// The median time to respond and to fix, side by side for each of a few groups: the
// plant's shifts, its crews. One chart for both, so they read the same.

// 1. React and React hooks
import React from 'react';

// 3. Third-party libraries
import PropTypes from 'prop-types';
import { useTranslation } from 'react-i18next';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from 'recharts';

// 7. Common components
import { ChartContainer, ChartEmptyState, ExpandableChart, tooltipStyles, CHART_COLORS } from '../../common';

// 10. Local constants/config
import { formatMinutes } from '../config/issueAnalyticsConfig';

function TimesTooltip({ active = false, payload = [] }) {
  const { t } = useTranslation('analytics');
  if (!active || !payload.length) return null;
  const row = payload[0].payload;
  return (
    <div style={tooltipStyles}>
      <strong>{row.label}</strong>{row.detail ? ` (${row.detail})` : ''}
      <div>{t('issues.issueCount', { count: row.count })}</div>
      <div>{t('issues.respondTooltip', { median: formatMinutes(row.respond.median), p90: formatMinutes(row.respond.p90) })}</div>
      <div>{t('issues.fixTooltip', { median: formatMinutes(row.fix.median), p90: formatMinutes(row.fix.p90) })}</div>
    </div>
  );
}

TimesTooltip.propTypes = {
  active: PropTypes.bool,
  payload: PropTypes.array
};

function MedianTimesChart({ title, summary, rows }) {
  const { t } = useTranslation('analytics');
  if (!rows.some(row => row.respond.count > 0 || row.fix.count > 0)) {
    return <ChartEmptyState><span>{t('issues.noIssuesWithTimesIn')}</span></ChartEmptyState>;
  }
  return (
    <ExpandableChart title={title} summary={summary}>
      <ChartContainer $height="300px">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={rows.map(row => ({ ...row, respondMin: row.respond.median, fixMin: row.fix.median }))}>
            <CartesianGrid strokeDasharray="3 3" stroke="#f3f4f6" />
            <XAxis dataKey="label" tick={{ fontSize: 12 }} stroke="#6b7280" />
            <YAxis tick={{ fontSize: 12 }} stroke="#6b7280" unit="m" />
            <Tooltip content={<TimesTooltip />} />
            <Legend />
            <Bar dataKey="respondMin" name={t('issues.timeToRespond')} fill={CHART_COLORS.warning} maxBarSize={60} />
            <Bar dataKey="fixMin" name={t('issues.timeToFix')} fill={CHART_COLORS.success} maxBarSize={60} />
          </BarChart>
        </ResponsiveContainer>
      </ChartContainer>
    </ExpandableChart>
  );
}

MedianTimesChart.propTypes = {
  title: PropTypes.string.isRequired,
  // What the chart says, in a sentence, for someone who cannot see it
  summary: PropTypes.string.isRequired,
  // Each group as the chart names it; detail is said beside the name in the tooltip (a shift's hours)
  rows: PropTypes.arrayOf(PropTypes.shape({
    key: PropTypes.string,
    label: PropTypes.string.isRequired,
    detail: PropTypes.string,
    count: PropTypes.number.isRequired,
    respond: PropTypes.object.isRequired,
    fix: PropTypes.object.isRequired
  })).isRequired
};

export default MedianTimesChart;
