// client/src/components/app/Timeline/TimelineEventTypeToggles.js

import React from 'react';
import PropTypes from 'prop-types';
import styled, { useTheme } from 'styled-components';
import { useTranslation } from 'react-i18next';
import { ToggleChip } from '../common';
import { usePlantSettings } from '../../../hooks';

const TOGGLE_ITEMS = [
  { key: 'issues',      themeKey: 'error' },
  { key: 'changeovers', themeKey: 'warning', module: 'changeovers' },
  { key: 'parameters',  themeKey: 'info', module: 'parameters' },
  { key: 'quality',     themeKey: 'error', module: 'quality' },
  { key: 'workNotes',   themeKey: 'success' },
  { key: 'notes',       themeKey: 'info' },
  { key: 'purchases',   themeKey: 'info', module: 'purchasing' }
];

/** The kinds of entry whose module is on: a switched-off module has nothing to show here */
export const shownKinds = (items, isModuleOn) => items.filter(item => !item.module || isModuleOn(item.module));

function TimelineEventTypeToggles({ activeTypes, onToggle, counts = {} }) {
  const { t } = useTranslation('reports');
  const theme = useTheme();
  const { isModuleOn } = usePlantSettings();

  return (
    <Container>
      {shownKinds(TOGGLE_ITEMS, isModuleOn).map(item => {
        const isActive = activeTypes.has(item.key);
        const count = counts[item.key] || 0;
        const color = theme.colors.status[item.themeKey];
        return (
          <ToggleChip
            key={item.key}
            $active={isActive}
            $color={color}
            onClick={() => onToggle(item.key)}
            type="button"
          >
            {t(`timeline.categories.${item.key}${item.short ? 'Short' : ''}`)}
            {count > 0 && <Count $active={isActive} $color={color}>{count}</Count>}
          </ToggleChip>
        );
      })}
    </Container>
  );
}

TimelineEventTypeToggles.propTypes = {
  // The kinds shown (a Set of TOGGLE_ITEMS keys)
  activeTypes: PropTypes.instanceOf(Set).isRequired,
  onToggle: PropTypes.func.isRequired,
  counts: PropTypes.objectOf(PropTypes.number)
};

export default TimelineEventTypeToggles;

// ==================== STYLED COMPONENTS ====================

const Container = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: ${({ theme }) => theme.spacing[2]};
  margin-bottom: ${({ theme }) => theme.spacing[4]};
`;


const Count = styled.span`
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  font-weight: ${({ theme }) => theme.typography.fontWeights.bold};
  background: ${({ $active, $color }) => $active ? 'rgba(255,255,255,0.25)' : `${$color}15`};
  color: ${({ $active }) => $active ? '#fff' : 'inherit'};
  padding: 0 6px;
  border-radius: ${({ theme }) => theme.borderRadius.full};
  min-width: 18px;
  text-align: center;
`;
