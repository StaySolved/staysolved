// client/src/components/app/Checks/CheckTrends.js
// How a kind of check went (the server's checkService.trends): the share done in their
// period, week by week and check by check, with the ones done late and not done.

// 1. React and React hooks
import React, { useEffect, useState } from 'react';

// 3. Third-party libraries
import PropTypes from 'prop-types';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';

// 5. API and utilities
import { api } from '../../../utils/apiClient';
import { formatDay } from '../../../i18n/format';

// 7. Common components
import { Content, DashboardSection, EmptyState, LoadingSpinner, PageContainer, PageTitle, SectionTitle, StatCardComponent, StatsContainer } from '../common';

const Table = styled.table`
  width: 100%;
  border-collapse: collapse;

  th, td {
    padding: ${({ theme }) => theme.spacing[2]};
    text-align: left;
    border-bottom: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
  }
`;

const Scroll = styled.div`
  overflow-x: auto;
`;

function CheckTrends({ kind = null, title = null }) {
  const { t } = useTranslation('issues');
  const [trends, setTrends] = useState(null);

  useEffect(() => {
    let cancelled = false;
    api.checks.trends(kind).then((res) => { if (!cancelled) setTrends(res?.data || { weeks: [], plans: [] }); }).catch(() => { if (!cancelled) setTrends({ weeks: [], plans: [] }); });
    return () => { cancelled = true; };
  }, [kind]);

  if (!trends) return <PageContainer><Content><LoadingSpinner /></Content></PageContainer>;
  const none = !trends.plans.length;
  const head = (
    <tr>
      <th scope="col">{t('checks.trends.onTime')}</th>
      <th scope="col">{t('checks.trends.late')}</th>
      <th scope="col">{t('checks.trends.missed')}</th>
    </tr>
  );

  return (
    <PageContainer>
      <Content>
        <PageTitle>{title || t('checks.trends.title')}</PageTitle>
        {none ? <EmptyState titleAs="h2" title={t('checks.trends.none')} message="" /> : (
          <>
            <StatsContainer>
              <StatCardComponent title={t('checks.trends.rate')} value={trends.rate === null ? '' : `${trends.rate}%`} variant="blue" />
              <StatCardComponent title={t('checks.trends.late')} value={trends.late} variant="orange" />
              <StatCardComponent title={t('checks.trends.missed')} value={trends.missed} variant="orange" />
            </StatsContainer>
            <DashboardSection data-testid="trend-weeks">
              <SectionTitle>{t('checks.trends.byWeek')}</SectionTitle>
              <Scroll>
                <Table>
                  <thead><tr><th scope="col">{t('checks.trends.week')}</th>{head.props.children}</tr></thead>
                  <tbody>
                    {trends.weeks.map(week => (
                      <tr key={week.week}><th scope="row">{formatDay(week.week)}</th><td>{week.onTime}</td><td>{week.late}</td><td>{week.missed}</td></tr>
                    ))}
                  </tbody>
                </Table>
              </Scroll>
            </DashboardSection>
            <DashboardSection data-testid="trend-plans">
              <SectionTitle>{t('checks.trends.byCheck')}</SectionTitle>
              <Scroll>
                <Table>
                  <thead><tr><th scope="col">{t('checks.trends.check')}</th>{head.props.children}</tr></thead>
                  <tbody>
                    {trends.plans.map(plan => (
                      <tr key={plan.plan}><th scope="row">{plan.name}</th><td>{plan.onTime}</td><td>{plan.late}</td><td>{plan.missed}</td></tr>
                    ))}
                  </tbody>
                </Table>
              </Scroll>
            </DashboardSection>
          </>
        )}
      </Content>
    </PageContainer>
  );
}

CheckTrends.propTypes = {
  // The one kind of check to count ('pm'); every kind without it
  kind: PropTypes.string,
  title: PropTypes.string
};

export default CheckTrends;
