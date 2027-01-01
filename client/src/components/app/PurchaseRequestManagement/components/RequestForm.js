// client/src/components/app/PurchaseRequestManagement/components/RequestForm.js
// Ask for something (the server's services/purchaseService.js): things to buy, each with how
// many, a unit of the plant's and a price where it is known, or a service with the day it is
// due back; why, and how soon. On a wait for parts it names the issue (its line is what it is
// for), and for a stopped line it can say it was bought already, to be approved afterwards.

// 1. React and React hooks
import React, { useState } from 'react';

// 3. Third-party libraries
import PropTypes from 'prop-types';
import { useTranslation } from 'react-i18next';

// 5. API and utilities
import { api } from '../../../../utils/apiClient';
import { errorMessage } from '../../../../i18n/errors';
import { formatNumber } from '../../../../i18n/format';

// 6. Custom hooks
import { useList } from '../../../../hooks/useList';

// 7. Common components
import { Button, ButtonGroup, ErrorMessage, FormGroup, FormRow, Input, InputLabel, SecondaryText, Select, SimpleCheckbox, TextArea } from '../../common';

const NEW_ITEM = { what: '', quantity: '1', unit: '', price: '', partNumber: '' };
const KINDS = ['items', 'service'];

/** The estimate as the server works it out: the items' prices times how many, or the service's price */
export const estimateOf = (kind, items, service) => {
  if (kind === 'service') return service.price === '' ? null : Number(service.price);
  const priced = items.filter(item => item.price !== '');
  return priced.length ? priced.reduce((sum, item) => sum + Number(item.price) * Number(item.quantity || 0), 0) : null;
};

function RequestForm({ issue = null, firstItem = '', mayBuyFirst = false, onSent, onCancel }) {
  const { t } = useTranslation('purchasing');
  const units = useList('units');
  const urgency = useList('purchase_urgency');
  const [kind, setKind] = useState('items');
  const [items, setItems] = useState([{ ...NEW_ITEM, what: firstItem }]);
  const [service, setService] = useState({ what: '', price: '', backBy: '' });
  const [why, setWhy] = useState('');
  const [soon, setSoon] = useState('');
  const [bought, setBought] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const id = issue || 'new';

  const setItem = (index, changes) => setItems(prev => prev.map((item, at) => (at === index ? { ...item, ...changes } : item)));
  const ready = kind === 'service'
    ? service.what.trim() !== ''
    : items.length > 0 && items.every(item => item.what.trim() && Number(item.quantity) > 0);
  const estimate = estimateOf(kind, items, service);

  const send = async () => {
    setSending(true);
    setError('');
    try {
      const sent = {
        kind,
        ...(kind === 'service'
          ? { service: { what: service.what.trim(), ...(service.price !== '' && { price: Number(service.price) }), ...(service.backBy && { backBy: service.backBy }) } }
          : { items: items.map(item => ({ what: item.what.trim(), quantity: Number(item.quantity), unit: item.unit, ...(item.price !== '' && { price: Number(item.price) }), partNumber: item.partNumber.trim() })) }),
        why: why.trim(),
        ...(soon && { urgency: soon }),
        ...(issue && { issue }),
        ...(bought && { bought: true })
      };
      const response = await api.purchaseRequests.ask(sent);
      onSent(response.data || response);
    } catch (err) {
      setError(errorMessage(err, 'purchasing:form.failed'));
    } finally {
      setSending(false);
    }
  };

  return (
    <div data-testid="request-form">
      {error && <ErrorMessage>{error}</ErrorMessage>}
      <FormGroup>
        <InputLabel htmlFor={`request-kind-${id}`}>{t('form.kind')}</InputLabel>
        <Select id={`request-kind-${id}`} value={kind} onChange={e => setKind(e.target.value)}>
          {KINDS.map(one => <option key={one} value={one}>{t(`form.${one}`)}</option>)}
        </Select>
      </FormGroup>

      {kind === 'items' && items.map((item, index) => (
        <div key={index} data-testid="request-item">
          <FormGroup>
            <InputLabel htmlFor={`request-what-${id}-${index}`}>{t('form.what')}</InputLabel>
            <Input id={`request-what-${id}-${index}`} maxLength={200} value={item.what} onChange={e => setItem(index, { what: e.target.value })} />
          </FormGroup>
          <FormRow columns={3}>
            <FormGroup>
              <InputLabel htmlFor={`request-quantity-${id}-${index}`}>{t('form.quantity')}</InputLabel>
              <Input id={`request-quantity-${id}-${index}`} type="number" min="0" step="any" value={item.quantity} onChange={e => setItem(index, { quantity: e.target.value })} />
            </FormGroup>
            <FormGroup>
              <InputLabel htmlFor={`request-unit-${id}-${index}`}>{t('form.unit')}</InputLabel>
              <Select id={`request-unit-${id}-${index}`} value={item.unit} onChange={e => setItem(index, { unit: e.target.value })}>
                <option value="">{t('form.noUnit')}</option>
                {units.entries.map(entry => <option key={entry.key} value={entry.key}>{units.nameOf(entry.key)}</option>)}
              </Select>
            </FormGroup>
            <FormGroup>
              <InputLabel htmlFor={`request-price-${id}-${index}`}>{t('form.price')}</InputLabel>
              <Input id={`request-price-${id}-${index}`} type="number" min="0" step="any" value={item.price} onChange={e => setItem(index, { price: e.target.value })} />
            </FormGroup>
          </FormRow>
          <FormGroup>
            <InputLabel htmlFor={`request-part-${id}-${index}`}>{t('form.partNumber')}</InputLabel>
            <Input id={`request-part-${id}-${index}`} maxLength={100} value={item.partNumber} onChange={e => setItem(index, { partNumber: e.target.value })} />
          </FormGroup>
          {items.length > 1 && (
            <Button type="button" $variant="ghost" $size="sm" onClick={() => setItems(prev => prev.filter((_, at) => at !== index))}>{t('form.removeItem')}</Button>
          )}
        </div>
      ))}
      {kind === 'items' && (
        <Button type="button" $variant="outline" $size="sm" onClick={() => setItems(prev => [...prev, { ...NEW_ITEM }])}>{t('form.addItem')}</Button>
      )}

      {kind === 'service' && (
        <>
          <FormGroup>
            <InputLabel htmlFor={`request-service-${id}`}>{t('form.serviceWhat')}</InputLabel>
            <Input id={`request-service-${id}`} maxLength={300} value={service.what} onChange={e => setService(prev => ({ ...prev, what: e.target.value }))} />
          </FormGroup>
          <FormRow columns={2}>
            <FormGroup>
              <InputLabel htmlFor={`request-service-price-${id}`}>{t('form.servicePrice')}</InputLabel>
              <Input id={`request-service-price-${id}`} type="number" min="0" step="any" value={service.price} onChange={e => setService(prev => ({ ...prev, price: e.target.value }))} />
            </FormGroup>
            <FormGroup>
              <InputLabel htmlFor={`request-back-${id}`}>{t('form.backBy')}</InputLabel>
              <Input id={`request-back-${id}`} type="date" value={service.backBy} onChange={e => setService(prev => ({ ...prev, backBy: e.target.value }))} />
            </FormGroup>
          </FormRow>
        </>
      )}

      <FormGroup>
        <InputLabel htmlFor={`request-why-${id}`}>{t('form.why')}</InputLabel>
        <TextArea id={`request-why-${id}`} rows={2} maxLength={1000} value={why} onChange={e => setWhy(e.target.value)} />
      </FormGroup>
      {urgency.entries.length > 0 && (
        <FormGroup>
          <InputLabel htmlFor={`request-urgency-${id}`}>{t('form.urgency')}</InputLabel>
          <Select id={`request-urgency-${id}`} value={soon} onChange={e => setSoon(e.target.value)}>
            <option value="">{t('form.pick')}</option>
            {urgency.entries.map(entry => <option key={entry.key} value={entry.key}>{urgency.nameOf(entry.key)}</option>)}
          </Select>
        </FormGroup>
      )}
      {mayBuyFirst && (
        <SimpleCheckbox>
          <input type="checkbox" checked={bought} onChange={e => setBought(e.target.checked)} />
          {t('form.bought')}
        </SimpleCheckbox>
      )}
      {estimate !== null && Number.isFinite(estimate) && <SecondaryText as="p">{t('form.estimate', { amount: formatNumber(estimate) })}</SecondaryText>}
      <ButtonGroup>
        <Button type="button" $variant="secondary" onClick={onCancel}>{t('form.cancel')}</Button>
        <Button type="button" disabled={!ready || sending} onClick={send}>{t('form.send')}</Button>
      </ButtonGroup>
    </div>
  );
}

RequestForm.propTypes = {
  // Asked for on this issue's wait
  issue: PropTypes.string,
  // What the wait said it waits for, as the first item
  firstItem: PropTypes.string,
  // Bought already, for a stopped line (or by whoever buys)
  mayBuyFirst: PropTypes.bool,
  onSent: PropTypes.func.isRequired,
  onCancel: PropTypes.func.isRequired
};

export default RequestForm;
