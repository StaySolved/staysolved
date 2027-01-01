// client/src/components/app/PurchaseRequestManagement/components/WaitRequests.js
// On a wait for parts, while purchase requests are switched on: the requests asked for on the
// issue and where each stands (asked, refused and why, ordered and when it is due, arrived and
// where it was put), and "Ask for it". A refused request leaves the wait open and says so.

// 1. React and React hooks
import React, { useCallback, useEffect, useState } from 'react';

// 3. Third-party libraries
import PropTypes from 'prop-types';
import { useTranslation } from 'react-i18next';

// 5. API and utilities
import { api } from '../../../../utils/apiClient';
import { hasPermission } from '../../../../utils/permissions';
import { formatDay } from '../../../../i18n/format';

// 6. Custom hooks
import { usePlantSettings } from '../../context/PlantSettingsContext';

// 7. Common components
import { ActionButton, SecondaryText } from '../../common';

// 9. Local/child components
import RequestForm from './RequestForm';
import { useRequestSays } from './RequestCard';

function WaitRequests({ issue, user = null, onAsked = null }) {
  const { t } = useTranslation('purchasing');
  const { isModuleOn } = usePlantSettings();
  const requestSays = useRequestSays();
  const on = isModuleOn('purchasing');
  const [requests, setRequests] = useState([]);
  const [asking, setAsking] = useState(false);

  const load = useCallback(() => {
    if (!on) return;
    api.purchaseRequests.list({ issue: issue._id }).then(res => setRequests((res.data || res).requests || [])).catch(() => setRequests([]));
  }, [on, issue._id]);
  useEffect(() => { load(); }, [load]);

  if (!on) return null;
  const mayAsk = hasPermission(user, 'CREATE_PURCHASE_REQUEST');
  const wait = (issue.partsWait?.waits || []).find(one => !one.endedAt);

  return (
    <div data-testid="wait-requests">
      {requests.map(request => (
        <SecondaryText as="p" key={request._id} data-request={request._id}>
          {requestSays(request)}
          {request.state === 'refused' && request.approval?.refused ? `: ${request.approval.refused}` : ''}
          {request.state === 'ordered' && request.order?.due ? `, ${t('card.dueOn', { day: formatDay(request.order.due) })}` : ''}
          {request.state === 'received' && request.received?.where ? `: ${request.received.where}` : ''}
        </SecondaryText>
      ))}
      {mayAsk && !asking && <ActionButton type="button" onClick={() => setAsking(true)}>{t('wait.ask')}</ActionButton>}
      {asking && (
        <RequestForm
          issue={issue._id}
          firstItem={wait?.note || ''}
          mayBuyFirst={issue.lineState === 'stopped' || hasPermission(user, 'MANAGE_PURCHASE_REQUESTS')}
          onCancel={() => setAsking(false)}
          onSent={() => { setAsking(false); load(); if (onAsked) onAsked(); }}
        />
      )}
    </div>
  );
}

WaitRequests.propTypes = {
  issue: PropTypes.object.isRequired,
  user: PropTypes.object,
  onAsked: PropTypes.func
};

export default WaitRequests;
