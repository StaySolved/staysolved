// client/src/components/app/SMED/components/ChangeoverTimesChart.js
// Changeover time per week for the most frequent tooling changes (median minutes).
// Shows whether SMED work is paying off, e.g. an allergen changeover getting shorter.

// 1. React and React hooks
import React, { useState, useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';

// 2. PropTypes
import PropTypes from 'prop-types';

// 3. Third-party libraries
import {
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer
} from 'recharts';

// 5. API and utilities
import { api } from '../../../../utils/apiClient';

// 7. Common components
import {
  ChartCard, ChartTitle, ChartContainer, ChartEmptyState, ExpandableChart, tooltipStyles, CHART_COLORS
} from '../../common';

// 10. Local constants/config
import { formatDuration } from '../utils/changeoverUtils';
import { formatDay } from '../../../../i18n/format';

const LINE_COLORS = [CHART_COLORS.primary, CHART_COLORS.warning, CHART_COLORS.success, CHART_COLORS.purple, CHART_COLORS.pink];
const DAYS = 91;

function TimesTooltip({ active = false, payload = [], label = '' }) {
  const { t } = useTranslation('smed');
  if (!active || !payload.length) return null;
  return (
    <div style={tooltipStyles}>
      <strong>{t('changeoverTimesChart.weekOf', { label })}</strong>
      {payload.map(p => (
        <div key={p.dataKey} style={{ color: p.color }}>
          {t('changeoverTimesChart.medianDone', { dataKey: p.dataKey, duration: formatDuration(p.value), value: p.payload[`${p.dataKey}__count`] })}
        </div>
      ))}
    </div>
  );
}

TimesTooltip.propTypes = {
  active: PropTypes.bool,
  payload: PropTypes.array,
  label: PropTypes.string
};

function ChangeoverTimesChart({ title }) {
  const { t } = useTranslation('smed');
  const [state, setState] = useState({ types: [], loading: true });

  useEffect(() => {
    let cancelled = false;
    api.changeovers.getTimes({ days: DAYS })
      .then((res) => { if (!cancelled) setState({ types: res.data?.types || [], loading: false }); })
      .catch((err) => {
        console.error('Failed to load changeover times:', err);
        if (!cancelled) setState({ types: [], loading: false });
      });
    return () => { cancelled = true; };
  }, []);

  // One row per week, one column per changeover type
  const data = useMemo(() => {
    const weeks = [...new Set(state.types.flatMap(t => t.weeks.map(w => w.week)))].sort();
    return weeks.map((week) => {
      const row = { label: formatDay(week, 'shortDate') };
      state.types.forEach((t) => {
        const found = t.weeks.find(w => w.week === week);
        if (found) {
          row[t.type] = found.medianMin;
          row[`${t.type}__count`] = found.count;
        }
      });
      return row;
    });
  }, [state.types]);

  return (
    <ChartCard>
      <ChartTitle>{title}</ChartTitle>
      {!state.loading && data.length === 0 && (
        <ChartEmptyState><span>{t('changeoverTimesChart.noCompletedChangeoversInThe')}</span></ChartEmptyState>
      )}
      {data.length > 0 && (
        <ExpandableChart title={title}>
          <ChartContainer $height="300px">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f3f4f6" />
                <XAxis dataKey="label" tick={{ fontSize: 12 }} stroke="#6b7280" />
                <YAxis unit="m" tick={{ fontSize: 12 }} stroke="#6b7280" />
                <Tooltip content={<TimesTooltip />} />
                <Legend />
                {state.types.map((t, i) => (
                  <Line
                    key={t.type}
                    type="monotone"
                    dataKey={t.type}
                    stroke={LINE_COLORS[i % LINE_COLORS.length]}
                    strokeWidth={2}
                    dot={{ r: 3 }}
                    connectNulls
                  />
                ))}
              </LineChart>
            </ResponsiveContainer>
          </ChartContainer>
        </ExpandableChart>
      )}
    </ChartCard>
  );
}

ChangeoverTimesChart.propTypes = {
  title: PropTypes.string.isRequired
};

export default ChangeoverTimesChart;
