// client/src/components/app/LineYear/index.js
// Twelve months of one line on one page (the server's services/lineYearService.js): month
// by month, the problems reported, the time to fix added up and its median, holds,
// changeovers and checks, with the year's totals. The line lives in the page's address, so
// the page opens on the line the person left it on (useViews).

// 1. React and React hooks
import React, { useEffect, useState } from 'react';

// 2. React Router
import { useSearchParams } from 'react-router-dom';

// 3. Third-party libraries
import PropTypes from 'prop-types';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';

// 5. API and utilities
import { api } from '../../../utils/apiClient';
import { formatDate } from '../../../i18n/format';
import { saveCsvFile, toCsv } from '../../../utils/csv';

// 6. Custom hooks
import { useLocalName, usePlantTerms, useViews } from '../../../hooks';

// 7. Common components
import { Button, Content, DashboardSection, EmptyState, FilterBar, FilterGroup, FilterLabel, LoadingSpinner, PageContainer, PageTitle, SecondaryText, Select, ViewBar } from '../common';

const Table = styled.table`
  width: 100%;
  border-collapse: collapse;
  font-variant-numeric: tabular-nums;

  th, td {
    padding: ${({ theme }) => theme.spacing[2]};
    text-align: right;
    border-bottom: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
    white-space: nowrap;
  }
  th:first-child, td:first-child {
    text-align: left;
  }
  tfoot td, tfoot th {
    font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
  }
`;

const Scroll = styled.div`
  overflow-x: auto;
`;

const PAGE = '/line-year';
// The columns, in order: a key of a month, and whether the year has a total of it
const COLUMNS = [['issues', true], ['repeats', true], ['fixHours', true], ['fixMedian', false], ['respondMedian', false], ['holds', true], ['changeovers', true], ['changeoverMedian', false], ['checksOnTime', true], ['checksLate', true], ['checksMissed', true]];

function LineYear({ user }) {
  const { t } = useTranslation('analytics');
  const terms = usePlantTerms();
  const localName = useLocalName();
  const [searchParams, setSearchParams] = useSearchParams();
  const views = useViews(PAGE);
  const lineId = searchParams.get('line') || '';
  const [lines, setLines] = useState([]);
  const [year, setYear] = useState(null);

  useEffect(() => {
    api.lines.getAll({ fields: 'basic' }).then(res => setLines(res.data?.lines || [])).catch(() => {});
  }, []);
  // With no line in the address, the first line the person can see: the page never opens empty
  const firstLine = lines[0]?._id;
  useEffect(() => {
    if (!lineId && firstLine) setSearchParams({ line: firstLine }, { replace: true });
  }, [lineId, firstLine, setSearchParams]);
  useEffect(() => {
    if (!lineId) { setYear(null); return undefined; }
    let cancelled = false;
    setYear(null);
    api.lineYear(lineId).then((res) => { if (!cancelled) setYear(res?.data || false); }).catch(() => { if (!cancelled) setYear(false); });
    return () => { cancelled = true; };
  }, [lineId]);

  // Only the columns this plant has (a module that is off sends none of its own)
  const columns = year ? COLUMNS.filter(([key]) => key in year.months[0]) : [];
  const says = value => (value === null || value === undefined ? '' : value);
  // From the first month with anything in it: the months before the line's first record say nothing
  const firstUsed = year ? year.months.findIndex(month => columns.some(([key]) => Number(month[key]) > 0)) : -1;
  const months = year ? year.months.slice(Math.max(firstUsed, 0)) : [];

  return (
    <PageContainer>
      <Content>
        <PageTitle>{t('lineYear.title', { line: terms.line })}</PageTitle>
        <ViewBar page={PAGE} views={views} user={user} />
        <FilterBar>
          <FilterGroup>
            <FilterLabel>{terms.line}</FilterLabel>
            <Select value={lineId} onChange={event => setSearchParams(event.target.value ? { line: event.target.value } : {}, { replace: true })}>
              <option value="">{t('lineYear.pick', { line: terms.lower.line })}</option>
              {lines.map(line => <option key={line._id} value={line._id}>{localName(line, 'name')}</option>)}
            </Select>
          </FilterGroup>
        </FilterBar>
        {!lineId && <EmptyState titleAs="h2" title={t('lineYear.pickFirst', { line: terms.lower.line })} message="" />}
        {lineId && year === null && <LoadingSpinner />}
        {lineId && year === false && <EmptyState titleAs="h2" title={t('lineYear.failed')} message="" />}
        {year && (
          <DashboardSection data-testid="line-year">
            <SecondaryText as="p">{t('lineYear.help')}</SecondaryText>
            <Scroll>
              <Table>
                <thead>
                  <tr>
                    <th scope="col">{t('lineYear.month')}</th>
                    {columns.map(([key]) => <th key={key} scope="col">{t(`lineYear.columns.${key}`)}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {months.map(month => (
                    <tr key={month.month} data-month={month.month}>
                      <th scope="row">{formatDate(`${month.month}-15T12:00:00Z`, 'monthYear')}</th>
                      {columns.map(([key]) => <td key={key}>{says(month[key])}</td>)}
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr data-month="total">
                    <th scope="row">{t('lineYear.total')}</th>
                    {columns.map(([key, summed]) => <td key={key}>{summed ? says(year.total[key]) : ''}</td>)}
                  </tr>
                </tfoot>
              </Table>
            </Scroll>
            <Button type="button" $variant="outline" $size="sm" onClick={() => saveCsvFile(`${year.line.name}-twelve-months`, toCsv([
              [t('lineYear.month'), ...columns.map(([key]) => t(`lineYear.columns.${key}`))],
              ...months.map(month => [month.month, ...columns.map(([key]) => month[key])])
            ]))}
            >
              {t('numbers.download')}
            </Button>
          </DashboardSection>
        )}
      </Content>
    </PageContainer>
  );
}

LineYear.propTypes = {
  user: PropTypes.object
};

export default LineYear;
