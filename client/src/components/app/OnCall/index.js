// client/src/components/app/OnCall/index.js
// Who is on call for each trade, this week and next (the server's services/tellService.js).
// Anyone who sees the board reads it; a supervisor says who. A rule of the plant's that
// tells "whoever is on call for the electricians" reaches the person named here.

// 1. React and React hooks
import React, { useCallback, useEffect, useState } from 'react';

// 3. Third-party libraries
import PropTypes from 'prop-types';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';

// 5. API and utilities
import { api } from '../../../utils/apiClient';
import { errorMessage } from '../../../i18n/errors';
import { hasPermission } from '../../../utils/permissions';
import { formatDay } from '../../../i18n/format';

// 6. Custom hooks
import { useNotifications } from '../../../hooks/useNotifications';
import { useLocalName } from '../../../hooks';

// 7. Common components
import { Content, DashboardSection, EmptyState, LoadingSpinner, PageContainer, PageTitle, SecondaryText, Select } from '../common';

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

function OnCall({ user }) {
  const { t } = useTranslation('issues');
  const localName = useLocalName();
  const { showNotification } = useNotifications();
  const [state, setState] = useState(null);
  const [saving, setSaving] = useState(false);
  const may = hasPermission(user, 'MANAGE_ON_CALL');

  const load = useCallback(() => api.tell.onCall().then(res => setState(res?.data || { weeks: [], trades: [], people: [] })).catch(() => setState({ weeks: [], trades: [], people: [] })), []);
  useEffect(() => { load(); }, [load]);

  const set = async (trade, week, person) => {
    setSaving(true);
    try {
      const res = await api.tell.setOnCall({ trade: trade._id, week, person: person || null });
      setState(prev => ({ ...prev, ...res.data }));
    } catch (error) {
      showNotification({ type: 'error', message: errorMessage(error, 'issues:onCall.failed') });
    } finally {
      setSaving(false);
    }
  };

  if (!state) return <PageContainer><Content><LoadingSpinner /></Content></PageContainer>;
  // (people of the trade first: they are who is usually on call for it)
  const peopleFor = trade => [...state.people].sort((a, b) => Number((b.trades || []).map(String).includes(String(trade._id))) - Number((a.trades || []).map(String).includes(String(trade._id))));

  return (
    <PageContainer>
      <Content>
        <PageTitle>{t('onCall.title')}</PageTitle>
        {!state.trades.length ? <EmptyState titleAs="h2" title={t('onCall.noTrades')} message={t('onCall.noTradesHelp')} /> : (
          <DashboardSection data-testid="on-call">
            <SecondaryText as="p">{t('onCall.help')}</SecondaryText>
            <Scroll>
              <Table>
                <thead>
                  <tr>
                    <th scope="col">{t('onCall.trade')}</th>
                    {state.weeks.map((week, index) => <th key={week} scope="col">{t(index ? 'onCall.next' : 'onCall.thisWeek', { day: formatDay(week, 'shortDate') })}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {state.trades.map(trade => (
                    <tr key={trade._id} data-trade={trade._id}>
                      <th scope="row">{localName(trade, 'name')}</th>
                      {state.weeks.map((week, index) => (
                        <td key={week}>
                          {may ? (
                            <Select
                              aria-label={t(index ? 'onCall.whoNext' : 'onCall.who', { trade: localName(trade, 'name') })}
                              value={trade.onCall?.[week]?.person || ''}
                              disabled={saving}
                              onChange={event => set(trade, week, event.target.value)}
                            >
                              <option value="">{t('onCall.nobody')}</option>
                              {peopleFor(trade).map(person => <option key={person._id} value={person._id}>{person.name}</option>)}
                            </Select>
                          ) : (trade.onCall?.[week]?.name || t('onCall.nobody'))}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </Table>
            </Scroll>
          </DashboardSection>
        )}
      </Content>
    </PageContainer>
  );
}

OnCall.propTypes = {
  user: PropTypes.object
};

export default OnCall;
