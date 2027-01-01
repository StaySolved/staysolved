// client/src/components/app/Timeline/TimelineSummaryStats.js

import React from 'react';
import PropTypes from 'prop-types';
import { useTranslation } from 'react-i18next';
import { usePlantSettings } from '../../../hooks';
import { shownKinds } from './TimelineEventTypeToggles';
import { StatsContainer, StatCard, StatInfo, StatTitle, StatValue } from '../../app/common/Stats/StatsGrid';

const STAT_ITEMS = [
  { key: 'issues',      variant: 'red' },
  { key: 'changeovers', variant: 'blue', module: 'changeovers' },
  { key: 'parameters',  variant: 'purple', module: 'parameters' },
  { key: 'quality',     variant: 'orange', module: 'quality' },
  { key: 'workNotes',   variant: 'green' }
];

// searching: with a search set, the counts are of its matches, and a 0 says nothing about the line
function TimelineSummaryStats({ summary, searching = false }) {
  const { t } = useTranslation('reports');
  const { isModuleOn } = usePlantSettings();
  if (!summary) return null;
  const shown = shownKinds(STAT_ITEMS, isModuleOn).filter(item => !searching || summary[item.key] > 0);
  if (!shown.length) return null;

  return (
    <StatsContainer>
      {shown.map(item => (
        <StatCard key={item.key}>
          <StatInfo>
            <StatTitle>{t(`timeline.stats.${item.key}`)}</StatTitle>
            <StatValue $variant={item.variant}>{summary[item.key] || 0}</StatValue>
          </StatInfo>
        </StatCard>
      ))}
    </StatsContainer>
  );
}

TimelineSummaryStats.propTypes = {
  // A count for each kind of entry, by key
  summary: PropTypes.objectOf(PropTypes.number),
  searching: PropTypes.bool
};

export default TimelineSummaryStats;
