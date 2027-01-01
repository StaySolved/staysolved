// client/src/components/app/IssueAnalytics/components/ParetoChart.js
// Pareto chart: issue counts as bars, biggest first, with the running share of all
// issues as a line. Shows the first PARETO_MAX_BARS groups; the line still counts every group.

// 1. React and React hooks
import React, { useMemo } from 'react';
import { useTranslation } from 'react-i18next';

// 2. PropTypes
import PropTypes from 'prop-types';

// 3. Third-party libraries
import {
  ComposedChart, Bar, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer
} from 'recharts';

// 7. Common components
import { ChartContainer, ExpandableChart, ChartEmptyState, tooltipStyles, CHART_COLORS } from '../../common';

// 10. Local constants/config
import { PARETO_MAX_BARS, formatMinutes } from '../config/issueAnalyticsConfig';

// A name on the axis goes on up to three lines of about this many letters, whole words each
// (a name cut to "Oven belt worn or out of…" left the cause unsaid in a demo)
const LINE_LETTERS = 18;
const MAX_LINES = 3;
// With many bars (a root-cause chart has up to 12) the names stand steeper, on at most two
// longer lines: three lines at a gentle angle ran into the next bar's name, unreadable
const CROWDED_BARS = 6;
const STEEP = { angle: -60, letters: 24, lines: 2, height: 160 };
const GENTLE = { angle: -30, letters: LINE_LETTERS, lines: MAX_LINES, height: 110 };

// In pixels: about how wide a letter of a name is (in the widest font a device may show it
// in), how far apart its lines are, and the space above and below them
const LETTER_PX = 6.75;
const LINE_PX = 14;
const SPARE_PX = 12;

/** A text's words on lines of at most this many letters; a longer word keeps its own line */
function linesOf(words, letters) {
  const lines = [];
  for (const word of words) {
    const last = lines[lines.length - 1];
    if (last !== undefined && `${last} ${word}`.length <= letters) lines[lines.length - 1] = `${last} ${word}`;
    else lines.push(word);
  }
  return lines;
}

/**
 * A name broken into lines at its spaces. One too long for its lines gets longer lines, all
 * of about the same length, and never a last line that carries everything left over.
 */
export function wrapLabel(label, letters = LINE_LETTERS, maxLines = MAX_LINES) {
  const words = String(label).split(/\s+/).filter(Boolean);
  let width = letters;
  while (linesOf(words, width).length > maxLines) width += 1;
  return linesOf(words, width);
}

/** The room under the bars for the names: the look's own, or more where a longer name needs it */
export function axisRoom(labels, look) {
  const angle = Math.abs(look.angle) * (Math.PI / 180);
  const needed = labels.map((label) => {
    const lines = wrapLabel(label, look.letters, look.lines);
    const longest = Math.max(0, ...lines.map(line => line.length));
    return longest * LETTER_PX * Math.sin(angle) + (lines.length - 1) * LINE_PX * Math.cos(angle) + SPARE_PX;
  });
  return Math.ceil(Math.max(look.height, ...needed));
}

/** The axis label: the whole name, angled, on its lines */
function WrappedTick({ x = 0, y = 0, payload = {}, look = GENTLE }) {
  const lines = wrapLabel(payload.value || '', look.letters, look.lines);
  return (
    <g transform={`translate(${x},${y + 4})`}>
      <text transform={`rotate(${look.angle})`} textAnchor="end" fontSize={12} fill="#6b7280">
        {lines.map((line, at) => <tspan key={at} x={0} dy={at === 0 ? 0 : LINE_PX}>{line}</tspan>)}
      </text>
    </g>
  );
}

WrappedTick.propTypes = {
  x: PropTypes.number,
  y: PropTypes.number,
  payload: PropTypes.shape({ value: PropTypes.string }),
  look: PropTypes.shape({ angle: PropTypes.number, letters: PropTypes.number, lines: PropTypes.number })
};

function ParetoTooltip({ active = false, payload = [] }) {
  const { t } = useTranslation('analytics');
  if (!active || !payload.length) return null;
  const row = payload[0].payload;
  return (
    <div style={tooltipStyles}>
      <strong>{row.label}</strong>
      <div>{t('issues.issueCount', { count: row.count })}</div>
      <div>{t('issues.medianFixTooltip', { time: formatMinutes(row.fix?.median) })}</div>
      <div>{t('issues.runningShare', { pct: row.cumulativePct })}</div>
      {row.clickable && <div><em>{t('issues.clickToSeeItsStations')}</em></div>}
    </div>
  );
}

ParetoTooltip.propTypes = {
  active: PropTypes.bool,
  payload: PropTypes.array
};

function ParetoChart({ title, data, emptyMessage, onBarClick = null, height = '340px' }) {
  const { t } = useTranslation('analytics');
  const chartData = useMemo(
    () => data.slice(0, PARETO_MAX_BARS).map(row => ({ ...row, name: row.label, clickable: !!onBarClick })),
    [data, onBarClick]
  );

  const look = chartData.length > CROWDED_BARS ? STEEP : GENTLE;
  const room = axisRoom(chartData.map(row => row.name), look);
  // Names that take more room under the bars than usual make the box grow by as much
  const boxHeight = `${parseInt(height, 10) + room - GENTLE.height}px`;

  if (chartData.length === 0) {
    return <ChartEmptyState><span>{emptyMessage}</span></ChartEmptyState>;
  }

  return (
    <ExpandableChart
      title={title}
      summary={t('issues.summary.pareto', { items: chartData.slice(0, 3).map(row => `${row.label} ${row.count}`).join(', ') })}
    >
      <ChartContainer $height={boxHeight}>
        <ResponsiveContainer width="100%" height="100%">
          {/* Room on the left for the first angled label */}
          <ComposedChart data={chartData} margin={{ top: 5, right: 10, left: 70, bottom: 10 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#f3f4f6" />
            <XAxis dataKey="name" tick={<WrappedTick look={look} />} stroke="#6b7280" interval={0} height={room} />
            <YAxis yAxisId="count" allowDecimals={false} tick={{ fontSize: 12 }} stroke="#6b7280" />
            <YAxis yAxisId="share" orientation="right" domain={[0, 100]} unit="%" tick={{ fontSize: 12 }} stroke="#6b7280" />
            <Tooltip content={<ParetoTooltip />} />
            <Bar
              yAxisId="count"
              dataKey="count"
              name={t('issues.issues')}
              fill={CHART_COLORS.primary}
              maxBarSize={60}
              cursor={onBarClick ? 'pointer' : undefined}
              onClick={onBarClick ? (row) => onBarClick(row) : undefined}
            />
            <Line yAxisId="share" type="monotone" dataKey="cumulativePct" name={t('issues.runningShareLabel')} stroke={CHART_COLORS.warning} strokeWidth={2} dot={{ r: 3 }} />
          </ComposedChart>
        </ResponsiveContainer>
      </ChartContainer>
    </ExpandableChart>
  );
}

ParetoChart.propTypes = {
  title: PropTypes.string.isRequired,
  data: PropTypes.arrayOf(PropTypes.shape({
    label: PropTypes.string,
    count: PropTypes.number,
    cumulativePct: PropTypes.number
  })).isRequired,
  emptyMessage: PropTypes.string.isRequired,
  onBarClick: PropTypes.func,
  height: PropTypes.string
};

export default ParetoChart;
