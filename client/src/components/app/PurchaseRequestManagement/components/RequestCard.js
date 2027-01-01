// client/src/components/app/PurchaseRequestManagement/components/RequestCard.js
// One purchase request: what it is, where it stands, and what this person may do with it
// now (approve or refuse it, order it, say it has arrived, call it off). The server says who
// may do what (services/purchaseService.js); the card offers only that.

// 1. React and React hooks
import React, { useState } from 'react';

// 3. Third-party libraries
import PropTypes from 'prop-types';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';

// 5. API and utilities
import { api } from '../../../../utils/apiClient';
import { hasPermission } from '../../../../utils/permissions';
import { errorMessage } from '../../../../i18n/errors';
import { formatDate, formatDay, formatNumber } from '../../../../i18n/format';

// 6. Custom hooks
import { useList } from '../../../../hooks/useList';
import { useLocalName } from '../../../../hooks';

// 7. Common components
import { Badge, Button, ButtonGroup, ErrorMessage, FormGroup, FormRow, Input, InputLabel, SecondaryText } from '../../common';

const Card = styled.div`
  padding: ${({ theme }) => `${theme.spacing[3]} 0`};
  border-bottom: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
`;

const Head = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
`;

const STATE_BADGE = { asked: 'warning', approved: 'info', refused: 'error', ordered: 'info', received: 'success', cancelled: 'neutral' };
// The fields each step asks for
const FIELDS = {
  refuse: [{ key: 'why', label: 'card.refuseWhy', needed: true }],
  order: [{ key: 'vendor', label: 'card.vendor' }, { key: 'number', label: 'card.orderNumber' }, { key: 'due', label: 'card.due', type: 'date' }],
  receive: [{ key: 'where', label: 'card.where' }, { key: 'note', label: 'card.note' }],
  cancel: [{ key: 'why', label: 'card.cancelWhy' }]
};
// The steps that ask for words first, in the order the card offers them
const STEPS = ['refuse', 'order', 'receive', 'cancel'];
const CALLS = {
  refuse: (id, sent) => api.purchaseRequests.refuse(id, sent.why),
  order: (id, sent) => api.purchaseRequests.order(id, sent),
  receive: (id, sent) => api.purchaseRequests.receive(id, sent),
  cancel: (id, sent) => api.purchaseRequests.cancel(id, sent.why)
};

/** What a request says in a line: its number and where it stands (the wait and the card say this) */
export function useRequestSays() {
  const { t } = useTranslation('purchasing');
  return request => t('wait.says', { number: request.number, state: t(`states.${request.state}`) });
}

function RequestCard({ request, user, onChanged }) {
  const { t } = useTranslation('purchasing');
  const units = useList('units');
  const urgency = useList('purchase_urgency');
  const localName = useLocalName();
  const [step, setStep] = useState(null);
  const [form, setForm] = useState({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const own = String(request.createdBy?._id || request.createdBy) === String(user?.id);
  const buys = hasPermission(user, 'MANAGE_PURCHASE_REQUESTS');
  const approves = hasPermission(user, 'APPROVE_PURCHASE_REQUESTS') && !own;
  const may = {
    approve: approves && request.toApprove,
    refuse: approves && request.toApprove,
    order: buys && request.state === 'approved',
    receive: buys && request.state === 'ordered',
    cancel: ['asked', 'approved'].includes(request.state) && (own || buys)
  };

  const run = async (call) => {
    setBusy(true);
    setError('');
    try {
      const response = await call();
      setStep(null);
      setForm({});
      onChanged(response.data || response);
    } catch (err) {
      setError(errorMessage(err, 'purchasing:card.failed'));
    } finally {
      setBusy(false);
    }
  };

  const ready = step && (FIELDS[step] || []).every(field => !field.needed || (form[field.key] || '').trim());

  return (
    <Card data-request={request._id}>
      <Head>
        <strong>{request.number}</strong>
        <Badge $variant={STATE_BADGE[request.state] || 'neutral'}>{t(`states.${request.state}`)}</Badge>
        {request.urgency && <Badge $variant="neutral">{urgency.nameOf(request.urgency)}</Badge>}
        {request.estimate != null && <SecondaryText>{t('card.estimate', { amount: formatNumber(request.estimate) })}</SecondaryText>}
      </Head>
      {request.kind === 'service'
        ? <p>{request.service?.what}{request.service?.backBy ? ` (${t('card.backBy', { day: formatDay(request.service.backBy) })})` : ''}</p>
        : (
          <ul>
            {request.items.map(item => (
              <li key={item._id}>{`${formatNumber(item.quantity)} ${item.unit ? units.nameOf(item.unit) : ''} ${item.what}`.replace(/\s+/g, ' ')}{item.partNumber ? ` (${item.partNumber})` : ''}</li>
            ))}
          </ul>
        )}
      {request.why && <SecondaryText as="p">{request.why}</SecondaryText>}
      <SecondaryText as="p">
        {t('card.by', { name: request.createdBy?.name || '', when: formatDate(request.createdAt, 'dateTime') })}
        {request.for?.name ? ` · ${t('card.for', { thing: localName(request.for, 'name') })}` : ''}
      </SecondaryText>
      {request.toApprove && (
        <SecondaryText as="p">{request.approval?.afterBuying ? t('card.afterBuying') : t(`card.approvalWhy.${request.approval?.why || 'every'}`)}</SecondaryText>
      )}
      {request.approval?.refused && <SecondaryText as="p">{t('card.refused', { why: request.approval.refused })}</SecondaryText>}
      {['ordered', 'received'].includes(request.state) && request.order?.at && (
        <SecondaryText as="p">
          {request.order.vendor ? t('card.ordered', { vendor: request.order.vendor }) : t('card.orderedNoVendor')}
          {request.order.number ? ` (${request.order.number})` : ''}
          {request.order.due ? `, ${t('card.dueOn', { day: formatDay(request.order.due) })}` : ''}
        </SecondaryText>
      )}
      {request.state === 'received' && (
        <SecondaryText as="p">{request.received?.where ? t('card.arrived', { where: request.received.where }) : t('card.arrivedNoWhere')}</SecondaryText>
      )}

      {error && <ErrorMessage>{error}</ErrorMessage>}
      {step && (
        <FormRow columns={Math.min(3, FIELDS[step].length)}>
          {FIELDS[step].map(field => (
            <FormGroup key={field.key}>
              <InputLabel htmlFor={`${step}-${field.key}-${request._id}`}>{t(field.label)}</InputLabel>
              <Input id={`${step}-${field.key}-${request._id}`} type={field.type || 'text'} maxLength={500} value={form[field.key] || ''} onChange={e => setForm(prev => ({ ...prev, [field.key]: e.target.value }))} />
            </FormGroup>
          ))}
        </FormRow>
      )}
      <ButtonGroup>
        {step ? (
          <>
            <Button type="button" $size="sm" disabled={!ready || busy} onClick={() => run(() => CALLS[step](request._id, form))}>{t('card.save')}</Button>
            <Button type="button" $size="sm" $variant="ghost" onClick={() => { setStep(null); setForm({}); }}>{t('card.close')}</Button>
          </>
        ) : (
          <>
            {may.approve && <Button type="button" $size="sm" disabled={busy} onClick={() => run(() => api.purchaseRequests.approve(request._id))}>{t('card.approve')}</Button>}
            {STEPS.filter(one => may[one]).map(one => (
              <Button key={one} type="button" $size="sm" $variant={one === 'order' || one === 'receive' ? 'primary' : 'outline'} onClick={() => setStep(one)}>{t(`card.${one}`)}</Button>
            ))}
          </>
        )}
      </ButtonGroup>
    </Card>
  );
}

RequestCard.propTypes = {
  request: PropTypes.object.isRequired,
  user: PropTypes.object,
  onChanged: PropTypes.func.isRequired
};

export default RequestCard;
