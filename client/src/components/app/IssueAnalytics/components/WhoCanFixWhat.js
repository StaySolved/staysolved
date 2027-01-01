// client/src/components/app/IssueAnalytics/components/WhoCanFixWhat.js
// "Who can fix what": each line and problem fixed several times in the period, with the
// people who fixed it. Where one person did most of the fixes the row is marked: when they
// are off, that fix takes hours. It is a list of gaps in cover, not a ranking of people, so
// nothing here adds a person's fixes up. Only for roles with VIEW_KNOWLEDGE_REPORT: it names people.
// Beside it, the time to fix by trade: only a trade of three people or
// more, and never by person.

// 1. React and React hooks
import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

// 2. PropTypes
import PropTypes from 'prop-types';

// 3. Third-party libraries
import styled from 'styled-components';

// 5. API and utilities
import { api } from '../../../../utils/apiClient';
import { localLabel } from '../../../../i18n/names';
import { formatNumber } from '../../../../i18n/format';
import { toApiParams } from '../config/issueAnalyticsConfig';

// 6. Custom hooks
import { useLanguage, useProblemName } from '../../../../hooks';

// 7. Common components
import { Badge, ChartEmptyState, DashboardSection, SectionTitle, SecondaryText } from '../../common';

// The rows listed before "and N more"
const ROWS_SHOWN = 12;

const Rows = styled.ul`
  list-style: none;
  margin: ${({ theme }) => theme.spacing[3]} 0 0;
  padding: 0;
`;

const Row = styled.li`
  border-bottom: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
`;

// A row opens the fixes behind it, so a second person can read how it was done
const RowButton = styled.button`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: ${({ theme }) => `${theme.spacing[1]} ${theme.spacing[3]}`};
  width: 100%;
  min-height: 44px;
  padding: ${({ theme }) => `${theme.spacing[2]} 0`};
  border: 0;
  background: none;
  font: inherit;
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  text-align: left;
  cursor: pointer;
  overflow-wrap: anywhere;

  &:hover strong,
  &:focus-visible strong {
    text-decoration: underline;
  }
`;

// A trade's row says its numbers and opens nothing: there are no people behind it to read
const TradeRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: ${({ theme }) => `${theme.spacing[1]} ${theme.spacing[3]}`};
  min-height: 44px;
  padding: ${({ theme }) => `${theme.spacing[2]} 0`};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  overflow-wrap: anywhere;
`;

const Who = styled.span`
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  color: ${({ theme, $marked }) => ($marked ? theme.colors.neutral.text.primary : theme.colors.neutral.text.secondary)};
`;

/**
 * @param {Object} filters - the page's filters (range, from, to, line, station, shift)
 * @param {Function} onOpen - opens the fixes behind one row: ({ lineId, problem, problemKey, title })
 */
function WhoCanFixWhat({ filters, onOpen }) {
  const { t } = useTranslation('analytics');
  const { language } = useLanguage();
  const problemName = useProblemName();
  const [state, setState] = useState({ rows: [], minFixes: 3, trades: null, loading: true, failed: false });
  // The filter values themselves, not the dates worked out from them: "the last 28 days"
  // ends now, so its dates differ at every render and would start the request again each time
  const { range, from, to, line, station, shift, runs } = filters;

  useEffect(() => {
    const params = toApiParams({ range, from, to, line, station, shift, runs });
    if (!params) return undefined;
    let cancelled = false;
    setState(prev => ({ ...prev, loading: true, failed: false }));
    api.analytics.getKnowledgeReport(params)
      .then((res) => { if (!cancelled) setState({ rows: res.data?.rows || [], minFixes: res.data?.minFixes || 3, trades: res.data?.trades || null, loading: false, failed: false }); })
      .catch(() => { if (!cancelled) setState({ rows: [], minFixes: 3, trades: null, loading: false, failed: true }); });
    return () => { cancelled = true; };
  }, [range, from, to, line, station, shift, runs]);

  const { rows, minFixes, trades, loading, failed } = state;
  const who = (row) => {
    const [first, ...others] = row.people;
    if (!row.onePerson) return t('issues.knowledge.shared', { count: row.fixes, people: row.people.map(p => p.name).join(', ') });
    if (first.fixes === row.fixes && !others.length) return t('issues.knowledge.allBy', { count: row.fixes, name: first.name });
    return t('issues.knowledge.mostBy', { fixes: first.fixes, count: row.fixes, name: first.name });
  };

  return (
    <DashboardSection>
      <SectionTitle>{t('issues.knowledge.title')}</SectionTitle>
      <SecondaryText>{t('issues.knowledge.intro', { count: minFixes })}</SecondaryText>
      {failed && <ChartEmptyState><span>{t('issues.knowledge.failed')}</span></ChartEmptyState>}
      {!failed && !loading && rows.length === 0 && <ChartEmptyState><span>{t('issues.knowledge.none', { count: minFixes })}</span></ChartEmptyState>}
      {rows.length > 0 && (
        <Rows>
          {rows.slice(0, ROWS_SHOWN).map((row) => {
            const title = `${localLabel(row.line, row.lineNames, language)}: ${problemName(row.problem)}`;
            return (
              <Row key={`${row.lineId}-${row.problemKey}`}>
                <RowButton type="button" onClick={() => onOpen({ ...row, title })}>
                  <strong>{title}</strong>
                  <Who $marked={row.onePerson}>
                    {row.onePerson && <Badge $variant="warning">{t('issues.knowledge.onePerson')}</Badge>}
                    {who(row)}
                  </Who>
                </RowButton>
              </Row>
            );
          })}
        </Rows>
      )}
      {rows.length > ROWS_SHOWN && <SecondaryText>{t('issues.knowledge.more', { count: rows.length - ROWS_SHOWN })}</SecondaryText>}

      {trades && (
        <div data-testid="time-by-trade">
          <SectionTitle as="h4">{t('issues.knowledge.trades.title')}</SectionTitle>
          <SecondaryText>{t('issues.knowledge.trades.intro', { count: trades.minPeople })}</SecondaryText>
          {trades.rows.length === 0 ? <ChartEmptyState><span>{t('issues.knowledge.trades.none', { count: trades.minPeople })}</span></ChartEmptyState> : (
            <Rows>
              {trades.rows.map(row => (
                <Row key={row.tradeId}>
                  <TradeRow>
                    <strong>{localLabel(row.trade, row.names, language)}</strong>
                    <Who>
                      {row.fixes
                        ? t('issues.knowledge.trades.row', { count: row.fixes, people: row.people, hours: formatNumber(row.hours), median: formatNumber(row.medianMinutes) })
                        : t('issues.knowledge.trades.noFixes', { people: row.people })}
                    </Who>
                  </TradeRow>
                </Row>
              ))}
            </Rows>
          )}
          {trades.rows.length > 0 && trades.leftOut > 0 && <SecondaryText>{t('issues.knowledge.trades.leftOut', { count: trades.leftOut })}</SecondaryText>}
        </div>
      )}
    </DashboardSection>
  );
}

WhoCanFixWhat.propTypes = {
  filters: PropTypes.object.isRequired,
  onOpen: PropTypes.func.isRequired
};

export default WhoCanFixWhat;
