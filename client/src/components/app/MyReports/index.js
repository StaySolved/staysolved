// client/src/components/app/MyReports/index.js
// "My reports", from the user menu: the problems this person reported in the last week and
// where each one stands (reported, someone is on it, fixed and how, set aside and why).
// Opening the page counts as having seen the outcomes, so the board's note and the menu's
// count clear; what was new is still marked here for this visit.

// 1. React and React hooks
import React, { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';

// 2. React Router
import { Link } from 'react-router-dom';

// 3. Third-party libraries
import PropTypes from 'prop-types';
import styled from 'styled-components';

// 4. Icons
import { ClipboardList } from 'lucide-react';

// 5. API and utilities
import { formatDate, formatDay } from '../../../i18n/format';
import { localLabel } from '../../../i18n/names';
import { outcomeWords } from './reportWords';

// 6. Custom hooks
import { useLanguage, useMyReports, useProblemName } from '../../../hooks';

// 7. Common components
import {
  PageContainer,
  Content,
  PageTitle,
  DashboardContainer,
  DashboardSection,
  LoadingSpinner,
  EmptyState,
  Badge,
  Button,
  SecondaryText,
  StatusCard,
  StatusCardHeader,
  StatusCardTitle,
  StatusCardDetail
} from '../common';

// The colour down the side of each report, by where it stands (the board's colours)
const sideColor = (theme, status) => ({
  open: theme.colors.status.error,
  in_progress: theme.colors.status.warning,
  long_term_action: theme.colors.status.info,
  resolved: theme.colors.status.success
}[status] || theme.colors.neutral.border.main);

const Reports = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.spacing[3]};
  margin-top: ${({ theme }) => theme.spacing[4]};
`;

const Report = styled(StatusCard)`
  border-left-color: ${({ theme, $status }) => sideColor(theme, $status)};
`;

const BADGE = { open: 'error', in_progress: 'warning', long_term_action: 'info', resolved: 'success' };

function MyReports() {
  const { t } = useTranslation('issues');
  const { language } = useLanguage();
  const problemName = useProblemName();
  const { reports, loading, markSeen } = useMyReports();

  // What was new when the page opened stays marked while it is open
  const fresh = useRef(null);
  useEffect(() => {
    if (loading || fresh.current) return;
    fresh.current = new Set(reports.filter(report => report.unseen).map(report => report._id));
    if (fresh.current.size) markSeen().catch(() => {});
  }, [loading, reports, markSeen]);

  if (loading) {
    return (
      <PageContainer>
        <Content>
          <LoadingSpinner message={t('myReports.loading')} />
        </Content>
      </PageContainer>
    );
  }

  return (
    <PageContainer>
      <Content>
        <PageTitle>{t('myReports.title')}</PageTitle>
        <DashboardContainer>
          <DashboardSection>
            <SecondaryText>{t('myReports.intro')}</SecondaryText>
            {reports.length === 0 ? (
              <EmptyState icon={ClipboardList} title={t('myReports.none')} message={t('myReports.noneText')}>
                <Button as={Link} to="/dashboard" $variant="primary">{t('myReports.openBoard')}</Button>
              </EmptyState>
            ) : (
              <Reports>
                {reports.map((report) => {
                  const outcome = outcomeWords(report, problemName, language);
                  return (
                    <Report key={report._id} $status={report.status}>
                      <StatusCardHeader>
                        <StatusCardTitle>
                          {localLabel(report.line.name, report.line.names, language)}: {problemName(report.problem)}
                        </StatusCardTitle>
                        <Badge $variant={BADGE[report.status] || 'info'}>
                          {fresh.current?.has(report._id) ? t('myReports.new') : t(`statuses.${report.status}`)}
                        </Badge>
                      </StatusCardHeader>
                      <StatusCardDetail>
                        {t('myReports.reportedAt', { date: formatDate(report.reportedAt, 'dateTime') })}
                        {report.station ? ` · ${localLabel(report.station, report.stationNames, language)}` : ''}
                      </StatusCardDetail>
                      {report.status === 'open' && <StatusCardDetail>{t('myReports.waiting')}</StatusCardDetail>}
                      {report.status === 'in_progress' && (
                        <StatusCardDetail>
                          {report.onIt.length ? t('myReports.onIt', { names: report.onIt.join(', ') }) : t('myReports.someoneOnIt')}
                        </StatusCardDetail>
                      )}
                      {outcome && <StatusCardDetail>{outcome}</StatusCardDetail>}
                      {report.fixed?.details && <StatusCardDetail>{t('myReports.details', { details: report.fixed.details })}</StatusCardDetail>}
                      {report.setAside?.targetDate && (
                        <StatusCardDetail>{t('myReports.target', { date: formatDay(report.setAside.targetDate) })}</StatusCardDetail>
                      )}
                    </Report>
                  );
                })}
              </Reports>
            )}
          </DashboardSection>
        </DashboardContainer>
      </Content>
    </PageContainer>
  );
}

MyReports.propTypes = {
  user: PropTypes.object
};

export default MyReports;
