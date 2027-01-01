// client/src/components/app/QualityManagement/PlaceHold.js
// A hold that comes from no issue (the server's services/holdService.js, place()): stock, a
// supplier's material, a customer complaint. The quality page offers it to whoever may place
// holds; the hold then sits with the product on hold, waiting for its disposition.

// 1. React and React hooks
import React, { useState } from 'react';

// 3. Third-party libraries
import PropTypes from 'prop-types';
import { useTranslation } from 'react-i18next';

// 5. API and utilities
import { api } from '../../../utils/apiClient';
import { errorMessage } from '../../../i18n/errors';

// 6. Custom hooks
import { useNotifications } from '../../../hooks/useNotifications';

// 7. Common components
import { Button, ButtonGroup, DashboardSection, FormGroup, Input, InputLabel, Select } from '../common';
import HoldWhere, { EMPTY_WHERE, whereIsGiven, whereToSend } from './HoldWhere';

const SOURCES = ['stock', 'supplier', 'customer', 'other'];
const EMPTY = { title: '', source: 'stock', holdTagNumber: '', where: EMPTY_WHERE };

function PlaceHold({ onPlaced }) {
  const { t } = useTranslation('quality');
  const { showNotification } = useNotifications();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(EMPTY);
  const [saving, setSaving] = useState(false);
  const set = field => event => setForm(prev => ({ ...prev, [field]: event.target.value }));

  const place = async (event) => {
    event.preventDefault();
    setSaving(true);
    try {
      const { where, ...rest } = form;
      await api.quality.placeHold({ ...rest, ...whereToSend(where) });
      showNotification({ type: 'success', message: t('placeHold.placed') });
      setForm(EMPTY);
      setOpen(false);
      onPlaced();
    } catch (error) {
      showNotification({ type: 'error', message: errorMessage(error, 'quality:placeHold.failed') });
    } finally {
      setSaving(false);
    }
  };

  if (!open) return <Button type="button" $variant="outline" onClick={() => setOpen(true)}>{t('placeHold.open')}</Button>;

  return (
    <DashboardSection as="form" onSubmit={place} data-testid="place-hold">
      <FormGroup>
        <InputLabel>{t('placeHold.title')}</InputLabel>
        <Input value={form.title} maxLength={300} disabled={saving} onChange={set('title')} />
      </FormGroup>
      <FormGroup>
        <InputLabel>{t('placeHold.source')}</InputLabel>
        <Select value={form.source} disabled={saving} onChange={set('source')}>
          {SOURCES.map(source => <option key={source} value={source}>{t(`placeHold.sources.${source}`)}</option>)}
        </Select>
      </FormGroup>
      <HoldWhere idPrefix="place-hold" value={form.where} disabled={saving} onChange={where => setForm(prev => ({ ...prev, where }))} />
      <FormGroup>
        <InputLabel>{t('placeHold.tag')}</InputLabel>
        <Input value={form.holdTagNumber} maxLength={100} disabled={saving} onChange={set('holdTagNumber')} />
      </FormGroup>
      <ButtonGroup>
        <Button type="submit" disabled={saving || !form.title.trim() || !whereIsGiven(form.where)}>{t('placeHold.place')}</Button>
        <Button type="button" $variant="outline" disabled={saving} onClick={() => setOpen(false)}>{t('placeHold.cancel')}</Button>
      </ButtonGroup>
    </DashboardSection>
  );
}

PlaceHold.propTypes = {
  // Called once a hold was placed, to read the lists again
  onPlaced: PropTypes.func.isRequired
};

export default PlaceHold;
