// client/src/components/app/PurchaseRequestManagement/index.js
// Purchase requests (the server's services/purchaseService.js): a person's own, those waiting
// for whoever approves, and for whoever buys those to order and those ordered, each a tab that
// shows only to whoever may use it. "Ask for something" asks for a request with no wait; one
// asked for on a wait for parts is made from the issue (LineDetailsModal's PartsWait).

// 1. React and React hooks
import React, { useCallback, useEffect, useState } from 'react';

// 3. Third-party libraries
import PropTypes from 'prop-types';
import { useTranslation } from 'react-i18next';

// 5. API and utilities
import { api } from '../../../utils/apiClient';
import { hasPermission } from '../../../utils/permissions';

// 7. Common components
import {
  Button, Content, DashboardSection, EmptyState, ErrorMessage, LoadingSpinner, PageContainer, PageHeader, PageHeaderActions, PageTitle, Tab, TabList, useNotifications
} from '../common';

// 9. Local/child components
import RequestForm from './components/RequestForm';
import RequestCard from './components/RequestCard';

function PurchaseRequestManagement({ user }) {
  const { t } = useTranslation('purchasing');
  const { showNotification } = useNotifications();
  const asks = hasPermission(user, 'CREATE_PURCHASE_REQUEST');
  const approves = hasPermission(user, 'APPROVE_PURCHASE_REQUESTS');
  const buys = hasPermission(user, 'MANAGE_PURCHASE_REQUESTS');
  const tabs = [
    ...(asks ? ['mine'] : []),
    ...(approves ? ['toApprove'] : []),
    ...(buys ? ['toOrder', 'ordered'] : []),
    ...(approves || buys ? ['all'] : [])
  ];
  const [tab, setTab] = useState(tabs[0] || 'mine');
  const [requests, setRequests] = useState(null);
  const [failed, setFailed] = useState(false);
  const [asking, setAsking] = useState(false);

  const load = useCallback(async () => {
    setFailed(false);
    try {
      const response = await api.purchaseRequests.list({ view: tab });
      setRequests((response.data || response).requests || []);
    } catch (err) {
      setRequests([]);
      setFailed(true);
    }
  }, [tab]);

  useEffect(() => { setRequests(null); load(); }, [load]);

  const changed = (one) => {
    showNotification({ type: 'success', message: t('card.saved') });
    // (a request that left this tab's list goes from it the next time it is read)
    setRequests(prev => (prev || []).map(request => (request._id === one._id ? one : request)));
  };

  return (
    <PageContainer>
      <Content>
        <PageHeader>
          <PageTitle>{t('page.title')}</PageTitle>
          {asks && !asking && (
            <PageHeaderActions>
              <Button type="button" onClick={() => setAsking(true)}>{t('page.ask')}</Button>
            </PageHeaderActions>
          )}
        </PageHeader>

        {asking && (
          <DashboardSection>
            <RequestForm
              mayBuyFirst={buys}
              onCancel={() => setAsking(false)}
              onSent={() => { setAsking(false); showNotification({ type: 'success', message: t('form.sent') }); if (tab === 'mine') load(); else setTab('mine'); }}
            />
          </DashboardSection>
        )}

        {tabs.length > 1 && (
          <TabList role="tablist">
            {tabs.map(one => (
              <Tab key={one} type="button" role="tab" $active={tab === one} aria-selected={tab === one} onClick={() => setTab(one)}>{t(`page.tabs.${one}`)}</Tab>
            ))}
          </TabList>
        )}

        <DashboardSection data-testid={`requests-${tab}`}>
          {failed && <ErrorMessage>{t('page.loadFailed')}</ErrorMessage>}
          {requests === null && <LoadingSpinner />}
          {requests && requests.length === 0 && !failed && <EmptyState titleAs="h2" title={t('page.none')} message="" />}
          {(requests || []).map(request => <RequestCard key={request._id} request={request} user={user} onChanged={changed} />)}
        </DashboardSection>
      </Content>
    </PageContainer>
  );
}

PurchaseRequestManagement.propTypes = {
  user: PropTypes.object
};

export default PurchaseRequestManagement;
