// client/src/components/app/IssueAnalytics/components/WaitingForParts.js
// Under "How fast issues get handled": how much of the period's fix time was spent waiting
// (for parts, or another of the plant's kinds of wait), by line, by problem and by kind. A 3-hour fix that was 20 minutes of work looks like a
// slow technician without it. Time to fix above stays the whole time; this is beside it.

// 1. React and React hooks
import React from 'react';
import { useTranslation } from 'react-i18next';

// 2. PropTypes
import PropTypes from 'prop-types';

// 3. Third-party libraries
import styled from 'styled-components';

// 5. API and utilities
import { localLabel } from '../../../../i18n/names';
import { formatMinutes } from '../config/issueAnalyticsConfig';

// 6. Custom hooks
import { useLanguage, usePlantTerms, useProblemName } from '../../../../hooks';
import { useList } from '../../../../hooks/useList';

// 7. Common components
import { ChartCard, ChartTitle, ChartsGrid, SecondaryText } from '../../common';

// The rows a list shows before "and N more"
const ROWS_SHOWN = 6;

const Rows = styled.ul`
  list-style: none;
  margin: ${({ theme }) => theme.spacing[2]} 0 0;
  padding: 0;

  li {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: ${({ theme }) => `${theme.spacing[1]} ${theme.spacing[3]}`};
    padding: ${({ theme }) => `${theme.spacing[2]} 0`};
    border-bottom: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
    font-size: ${({ theme }) => theme.typography.fontSizes.sm};
    color: ${({ theme }) => theme.colors.neutral.text.primary};
    overflow-wrap: anywhere;
  }
`;

function WaitList({ title, rows }) {
  const { t } = useTranslation('analytics');
  return (
    <ChartCard>
      <ChartTitle>{title}</ChartTitle>
      <Rows>
        {rows.slice(0, ROWS_SHOWN).map(row => (
          <li key={row.id}>
            <span>{row.label}</span>
            <span>{t('issues.partsWaitRow', { duration: formatMinutes(row.minutes), count: row.issues })}</span>
          </li>
        ))}
      </Rows>
      {rows.length > ROWS_SHOWN && <SecondaryText>{t('issues.partsWaitMore', { count: rows.length - ROWS_SHOWN })}</SecondaryText>}
    </ChartCard>
  );
}

WaitList.propTypes = {
  title: PropTypes.string.isRequired,
  rows: PropTypes.arrayOf(PropTypes.shape({ id: PropTypes.string, label: PropTypes.string, minutes: PropTypes.number, issues: PropTypes.number })).isRequired
};

/** @param {Object} partsWait - from the analytics: { issues, minutes, byLine, byProblem } */
function WaitingForParts({ partsWait }) {
  const { t } = useTranslation('analytics');
  const { language } = useLanguage();
  const terms = usePlantTerms();
  const problemName = useProblemName();
  const waitKinds = useList('wait_kinds');
  if (!partsWait?.issues) return null;

  return (
    <section aria-label={t('issues.partsWaitTitle')}>
      <ChartTitle as="h3">{t('issues.partsWaitTitle')}</ChartTitle>
      <SecondaryText>{t('issues.partsWaitSummary', { duration: formatMinutes(partsWait.minutes), count: partsWait.issues })}</SecondaryText>
      <ChartsGrid>
        <WaitList
          title={t('issues.partsWaitByLine', { line: terms.line })}
          rows={partsWait.byLine.map(row => ({ ...row, label: localLabel(row.label, row.names, language) }))}
        />
        <WaitList
          title={t('issues.partsWaitByProblem')}
          rows={partsWait.byProblem.map(row => ({ ...row, id: row.key, label: problemName(row.label) }))}
        />
        {/* By what it waited for, where there was more than one kind */}
        {(partsWait.byKind || []).length > 1 && (
          <WaitList
            title={t('issues.partsWaitByKind')}
            rows={partsWait.byKind.map(row => ({ ...row, id: row.key, label: waitKinds.nameOf(row.key) }))}
          />
        )}
      </ChartsGrid>
    </section>
  );
}

WaitingForParts.propTypes = {
  partsWait: PropTypes.shape({
    issues: PropTypes.number,
    minutes: PropTypes.number,
    byLine: PropTypes.array,
    byProblem: PropTypes.array,
    byKind: PropTypes.array
  })
};

export default WaitingForParts;
