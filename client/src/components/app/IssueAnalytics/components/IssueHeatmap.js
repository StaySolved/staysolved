// client/src/components/app/IssueAnalytics/components/IssueHeatmap.js
// When issues get reported: weekday (rows) by hour of the day (columns), plant time.
// Darker cells mean more issues. Scrolls sideways on small screens.

// 1. React and React hooks
import React, { useMemo } from 'react';

// 2. PropTypes
import PropTypes from 'prop-types';

// 3. Third-party libraries
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';

// 7. Common components
import { ChartEmptyState } from '../../common';

// 6. Custom hooks
import { useLanguage } from '../../../../hooks';

const HOURS = Array.from({ length: 24 }, (_, h) => h);
// Monday to Sunday and the hours, short, in the person's language ("Mon", "12a"; "lun", "0")
const weekdays = language => Array.from({ length: 7 }, (_, i) =>
  new Intl.DateTimeFormat(language, { weekday: 'short', timeZone: 'UTC' }).format(new Date(Date.UTC(2024, 0, 1 + i))));
const hourLabel = (h, language) => new Intl.DateTimeFormat(language, { hour: 'numeric', timeZone: 'UTC' })
  .format(new Date(Date.UTC(2024, 0, 1, h)))
  .replace(/\s?([ap])\.?\s?m\.?$/i, (_, x) => x.toLowerCase());

// ==================== STYLED COMPONENTS ====================

const Scroller = styled.div`
  overflow-x: auto;
  padding-bottom: ${({ theme }) => theme.spacing[2]};
`;

const Grid = styled.div`
  display: grid;
  grid-template-columns: 40px repeat(24, minmax(18px, 1fr));
  gap: 2px;
  min-width: 520px;
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
`;

const RowLabel = styled.div`
  display: flex;
  align-items: center;
`;

const HourLabel = styled.div`
  text-align: center;
`;

// Blue with opacity by share of the busiest cell; empty cells stay light grey
const Cell = styled.div`
  aspect-ratio: 1;
  min-height: 18px;
  border-radius: 3px;
  background: ${({ $level, theme }) => ($level === 0
    ? theme.colors.neutral.border.light
    : `rgba(59, 130, 246, ${0.15 + $level * 0.85})`)};
`;

const Legend = styled.div`
  margin-top: ${({ theme }) => theme.spacing[2]};
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
`;

// ==================== COMPONENT ====================

function IssueHeatmap({ cells }) {
  const { t } = useTranslation('analytics');
  const { language } = useLanguage();
  const { counts, max } = useMemo(() => {
    const map = new Map(cells.map(c => [`${c.weekday}-${c.hour}`, c.count]));
    return { counts: map, max: Math.max(0, ...cells.map(c => c.count)) };
  }, [cells]);

  if (max === 0) {
    return <ChartEmptyState><span>{t('issues.noIssuesInThisPeriod')}</span></ChartEmptyState>;
  }

  return (
    <>
      <Scroller>
        <Grid role="table" aria-label={t('issues.issuesByWeekdayAndHour')}>
          <div />
          {HOURS.map(h => <HourLabel key={h}>{h % 3 === 0 ? hourLabel(h, language) : ''}</HourLabel>)}
          {weekdays(language).map((day, i) => (
            <React.Fragment key={day}>
              <RowLabel>{day}</RowLabel>
              {HOURS.map((h) => {
                const count = counts.get(`${i + 1}-${h}`) || 0;
                return (
                  <Cell
                    key={h}
                    $level={count / max}
                    title={t('issues.heatCell', { day, hour: hourLabel(h, language), count })}
                  />
                );
              })}
            </React.Fragment>
          ))}
        </Grid>
      </Scroller>
      <Legend>{t('issues.heatLegend', { max })}</Legend>
    </>
  );
}

IssueHeatmap.propTypes = {
  cells: PropTypes.arrayOf(PropTypes.shape({
    weekday: PropTypes.number,
    hour: PropTypes.number,
    count: PropTypes.number
  })).isRequired
};

export default IssueHeatmap;
