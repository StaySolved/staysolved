// client/src/components/app/Checks/CheckScores.js
// How the scored checks of a kind went (the server's checkService.scores): each audit's
// latest score beside its target and the scores before it, and the average under each
// heading over them all.

// 1. React and React hooks
import React, { useEffect, useState } from 'react';

// 3. Third-party libraries
import PropTypes from 'prop-types';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';

// 5. API and utilities
import { api } from '../../../utils/apiClient';
import { formatDate } from '../../../i18n/format';

// 7. Common components
import { Badge, Content, DashboardSection, EmptyState, LoadingSpinner, PageContainer, PageTitle, SecondaryText, SectionTitle } from '../common';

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

function CheckScores({ kind = null, title = null }) {
  const { t } = useTranslation('issues');
  const [scores, setScores] = useState(null);

  useEffect(() => {
    let cancelled = false;
    const none = { plans: [], headings: {} };
    api.checks.scores(kind).then((res) => { if (!cancelled) setScores(res?.data || none); }).catch(() => { if (!cancelled) setScores(none); });
    return () => { cancelled = true; };
  }, [kind]);

  if (!scores) return <PageContainer><Content><LoadingSpinner /></Content></PageContainer>;
  const headings = Object.entries(scores.headings || {});

  return (
    <PageContainer>
      <Content>
        <PageTitle>{title || t('checks.scores.title')}</PageTitle>
        {!scores.plans.length ? <EmptyState titleAs="h2" title={t('checks.scores.none')} message="" /> : (
          <>
            <DashboardSection data-testid="score-plans">
              <SectionTitle>{t('checks.scores.byCheck')}</SectionTitle>
              <Scroll>
                <Table>
                  <thead>
                    <tr>
                      <th scope="col">{t('checks.trends.check')}</th>
                      <th scope="col">{t('checks.scores.latest')}</th>
                      <th scope="col">{t('checks.scores.target')}</th>
                      <th scope="col">{t('checks.scores.before')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {scores.plans.map((plan) => {
                      const last = plan.checks[plan.checks.length - 1];
                      const under = plan.target != null && last.score < plan.target;
                      return (
                        <tr key={plan.plan} data-plan={plan.plan}>
                          <th scope="row">{plan.name}{plan.place ? <SecondaryText> {plan.place}</SecondaryText> : null}</th>
                          <td>
                            <Badge $variant={under ? 'warning' : 'success'}>{t('checks.scored', { score: last.score })}</Badge>{' '}
                            <SecondaryText>{formatDate(last.doneAt)}</SecondaryText>
                          </td>
                          <td>{plan.target != null ? t('checks.scored', { score: plan.target }) : ''}</td>
                          <td>{plan.checks.slice(0, -1).slice(-6).map(check => `${check.score}%`).join(', ')}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </Table>
              </Scroll>
            </DashboardSection>
            {headings.length > 0 && (
              <DashboardSection data-testid="score-headings">
                <SectionTitle>{t('checks.scores.byHeading')}</SectionTitle>
                <Scroll>
                  <Table>
                    <tbody>
                      {headings.map(([heading, score]) => <tr key={heading}><th scope="row">{heading}</th><td>{t('checks.scored', { score })}</td></tr>)}
                    </tbody>
                  </Table>
                </Scroll>
              </DashboardSection>
            )}
          </>
        )}
      </Content>
    </PageContainer>
  );
}

CheckScores.propTypes = {
  // The one kind of check to show ('audit'); every kind without it
  kind: PropTypes.string,
  title: PropTypes.string
};

export default CheckScores;
