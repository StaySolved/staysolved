// client/src/components/app/IssueAnalytics/components/TopProblemsTable.js
// The most frequent problem on each line, with a link to those issues on the timeline.
// Table on tablet and up, cards on phones (shared ResponsiveData components).

// 1. React and React hooks
import React from 'react';
import { useTranslation } from 'react-i18next';

// 2. PropTypes
import PropTypes from 'prop-types';

// 3. Third-party libraries
import { Link } from 'react-router-dom';
import styled from 'styled-components';
import { Download } from 'lucide-react';

// 7. Common components
import {
  DataTableContainer, DataTable, ChartEmptyState, Badge, Button,
  ResponsiveTableContainer, MobileCardsList, StatusCard, StatusCardHeader, StatusCardTitle, StatusCardDetail, StatusCardLabel
} from '../../common';

// 10. Local constants/config
import { formatUTCForESTInput, plantDay } from '../../../../utils/timezone/timezoneUtils';
import { formatMinutes } from '../config/issueAnalyticsConfig';
import { formatDate } from '../../../../i18n/format';
import { localLabel } from '../../../../i18n/names';
import { useLanguage, useProblemName } from '../../../../hooks';
import { downloadCsv } from '../../../../utils/csv';

const formatDay = date => formatDate(date, 'shortDate');

const DownloadRow = styled.div`
  display: flex;
  justify-content: flex-end;
  margin-bottom: ${({ theme }) => theme.spacing[2]};
`;

/** Timeline link for one line and problem over the same dates (and shift) as the page. */
const timelineLink = (row, range, shift) => {
  const params = new URLSearchParams({
    line: row.lineId,
    from: plantDay(range.start),
    // The range end is exclusive, so step back a moment to stay on the last day
    to: plantDay(new Date(range.end).getTime() - 1),
    search: row.problem
  });
  if (shift) params.set('shift', shift);
  return `/timeline?${params.toString()}`;
};

function TopProblemsTable({ rows, range, shift = null, lineLabel }) {
  const { t } = useTranslation('analytics');
  const { language } = useLanguage();
  const problemName = useProblemName();
  if (!rows.length) {
    return <ChartEmptyState><span>{t('issues.noIssuesInThisPeriod')}</span></ChartEmptyState>;
  }

  // The table as a file for a slide or a spreadsheet
  const download = () => downloadCsv(`top-problems-${plantDay(range.start)}`, [
    [t('issues.problem'), lineLabel, t('issues.issues'), t('issues.csv.medianFixMinutes'), t('issues.lastReported')],
    ...rows.map(row => [
      problemName(row.problem), localLabel(row.line, row.lineNames, language), row.count,
      row.fix.median === null || row.fix.median === undefined ? '' : Math.round(row.fix.median),
      formatUTCForESTInput(row.lastSeen).replace('T', ' ')
    ])
  ]);

  return (
    <>
      <DownloadRow>
        <Button type="button" $variant="outline" $size="sm" onClick={download}>
          <Download size={16} aria-hidden="true" />{t('issues.csv.download')}
        </Button>
      </DownloadRow>
      <MobileCardsList>
        {rows.map(row => (
          <StatusCard key={`${row.lineId}-${row.problem}`} $statusColor="#3b82f6">
            <StatusCardHeader>
              <StatusCardTitle>{problemName(row.problem)}</StatusCardTitle>
              <Badge $variant="info">{row.count}</Badge>
            </StatusCardHeader>
            <StatusCardDetail><StatusCardLabel>{lineLabel}</StatusCardLabel>{localLabel(row.line, row.lineNames, language)}</StatusCardDetail>
            <StatusCardDetail><StatusCardLabel>{t('issues.medianTimeToFix')}</StatusCardLabel>{formatMinutes(row.fix.median)}</StatusCardDetail>
            <StatusCardDetail><StatusCardLabel>{t('issues.lastReported')}</StatusCardLabel>{formatDay(row.lastSeen)}</StatusCardDetail>
            <StatusCardDetail>
              <Button as={Link} to={timelineLink(row, range, shift)} $variant="outline" $size="sm">{t('issues.seeThemOnTheTimeline')}</Button>
            </StatusCardDetail>
          </StatusCard>
        ))}
      </MobileCardsList>

      <ResponsiveTableContainer>
        <DataTableContainer>
          <DataTable>
            <thead>
              <tr>
                <th>{t('issues.problem')}</th>
                <th>{lineLabel}</th>
                <th>{t('issues.issues')}</th>
                <th>{t('issues.medianTimeToFix')}</th>
                <th>{t('issues.lastReported')}</th>
                <th aria-label={t('issues.timelineLink')} />
              </tr>
            </thead>
            <tbody>
              {rows.map(row => (
                <tr key={`${row.lineId}-${row.problem}`}>
                  <td style={{ fontWeight: 500 }}>{problemName(row.problem)}</td>
                  <td>{localLabel(row.line, row.lineNames, language)}</td>
                  <td><Badge $variant="info">{row.count}</Badge></td>
                  <td>{formatMinutes(row.fix.median)}</td>
                  <td>{formatDay(row.lastSeen)}</td>
                  <td>
                    <Button as={Link} to={timelineLink(row, range, shift)} $variant="outline" $size="sm">{t('issues.timeline')}</Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </DataTable>
        </DataTableContainer>
      </ResponsiveTableContainer>
    </>
  );
}

TopProblemsTable.propTypes = {
  rows: PropTypes.arrayOf(PropTypes.shape({
    problem: PropTypes.string,
    lineId: PropTypes.string,
    line: PropTypes.string,
    lineNames: PropTypes.object,
    count: PropTypes.number,
    fix: PropTypes.shape({ median: PropTypes.number }),
    lastSeen: PropTypes.string
  })).isRequired,
  range: PropTypes.shape({ start: PropTypes.string, end: PropTypes.string }).isRequired,
  shift: PropTypes.string,
  lineLabel: PropTypes.string.isRequired
};

export default TopProblemsTable;
