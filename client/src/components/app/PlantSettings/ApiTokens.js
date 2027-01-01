// client/src/components/app/PlantSettings/ApiTokens.js
// Plant Settings > Read-only tokens (the server's routes/out.js): tokens that let a
// spreadsheet or a reporting tool fetch the plant's numbers as one person. Shown while the
// plant's choice for it is on, to whoever manages them. A token is shown once, as it is
// made; it ends on its last day, and can be taken back before.

// 1. React and React hooks
import React, { useCallback, useEffect, useState } from 'react';

// 3. Third-party libraries
import PropTypes from 'prop-types';
import { useTranslation } from 'react-i18next';

// 5. API and utilities
import { api } from '../../../utils/apiClient';
import { errorMessage } from '../../../i18n/errors';
import { hasPermission } from '../../../utils/permissions';
import { formatDate } from '../../../i18n/format';

// 6. Custom hooks
import { useNotifications } from '../../../hooks/useNotifications';
import { usePlantSettings } from '../../../hooks';

// 7. Common components
import { Badge, Button, ButtonGroup, CopyField, DashboardSection, FormGroup, HelperText, Input, InputLabel, SectionTitle, Select, StatusCard, StatusCardDetail, StatusCardHeader, StatusCardTitle, useConfirm } from '../common';

function ApiTokens({ user }) {
  const { t } = useTranslation('admin');
  const confirm = useConfirm();
  const { showNotification } = useNotifications();
  const { options } = usePlantSettings();
  const [state, setState] = useState(null);
  const [form, setForm] = useState(null);
  const [made, setMade] = useState(null);
  const [busy, setBusy] = useState(false);
  const shown = options?.apiTokens === true && hasPermission(user, 'MANAGE_API_TOKENS');

  const load = useCallback(() => {
    if (!shown) return;
    api.out.tokens().then(res => setState(res?.data || null)).catch(() => setState(null));
  }, [shown]);
  useEffect(() => { load(); }, [load]);

  if (!shown || !state) return null;
  const today = Date.now();
  const stands = token => (token.revokedAt ? 'takenBack' : new Date(token.expiresAt) <= today ? 'ended' : 'works');

  const make = async (event) => {
    event.preventDefault();
    setBusy(true);
    try {
      const res = await api.out.makeToken({ userId: form.userId, label: form.label, days: Number(form.days) });
      setMade(res.data);
      setForm(null);
      load();
    } catch (error) {
      showNotification({ type: 'error', message: errorMessage(error, 'admin:apiTokens.failed') });
    } finally {
      setBusy(false);
    }
  };
  const takeBack = async (token) => {
    if (!await confirm({ title: t('apiTokens.takeBack'), message: t('apiTokens.takeBackAsk', { name: token.user?.name || '' }), variant: 'danger', confirmText: t('apiTokens.takeBack') })) return;
    await api.out.takeBack(token._id).catch(error => showNotification({ type: 'error', message: errorMessage(error, 'admin:apiTokens.failed') }));
    load();
  };

  return (
    <DashboardSection data-testid="api-tokens">
      <SectionTitle>{t('apiTokens.title')}</SectionTitle>
      <HelperText>{t('apiTokens.help')}</HelperText>
      {made && (
        <div data-testid="token-made">
          <CopyField label={t('apiTokens.token')} value={made.token} copyLabel={t('apiTokens.copy')} />
          <HelperText>{t('apiTokens.once', { address: `${window.location.origin}${state.addresses[0]}` })}</HelperText>
        </div>
      )}
      {state.tokens.map(token => (
        <StatusCard key={token._id} data-token={token._id}>
          <StatusCardHeader>
            <StatusCardTitle as="h3">{token.user?.name || ''}{token.label ? `: ${token.label}` : ''}</StatusCardTitle>
            <Badge $variant={stands(token) === 'works' ? 'success' : 'neutral'}>{t(`apiTokens.stands.${stands(token)}`)}</Badge>
          </StatusCardHeader>
          <StatusCardDetail>
            {t('apiTokens.endsIn', { hint: token.hint, day: formatDate(token.expiresAt) })}
            {token.lastUsedAt ? ` ${t('apiTokens.lastUsed', { when: formatDate(token.lastUsedAt, 'dateTime') })}` : ` ${t('apiTokens.neverUsed')}`}
          </StatusCardDetail>
          {stands(token) === 'works' && <Button type="button" $variant="ghost" $size="sm" onClick={() => takeBack(token)}>{t('apiTokens.takeBack')}</Button>}
        </StatusCard>
      ))}
      {!form ? <Button type="button" onClick={() => { setMade(null); setForm({ userId: '', label: '', days: '90' }); }}>{t('apiTokens.make')}</Button> : (
        <form onSubmit={make} data-testid="token-form">
          <FormGroup>
            <InputLabel htmlFor="token-person">{t('apiTokens.person')}</InputLabel>
            <Select id="token-person" value={form.userId} required disabled={busy} onChange={event => setForm(prev => ({ ...prev, userId: event.target.value }))}>
              <option value="">{t('apiTokens.pick')}</option>
              {state.people.map(person => <option key={person._id} value={person._id}>{person.name}</option>)}
            </Select>
            <HelperText>{t('apiTokens.personHelp')}</HelperText>
          </FormGroup>
          <FormGroup>
            <InputLabel htmlFor="token-label">{t('apiTokens.label')}</InputLabel>
            <Input id="token-label" value={form.label} maxLength={100} disabled={busy} onChange={event => setForm(prev => ({ ...prev, label: event.target.value }))} />
          </FormGroup>
          <FormGroup>
            <InputLabel htmlFor="token-days">{t('apiTokens.days', { max: state.maxDays })}</InputLabel>
            <Input id="token-days" type="number" min={1} max={state.maxDays} step={1} required value={form.days} disabled={busy} onChange={event => setForm(prev => ({ ...prev, days: event.target.value }))} />
          </FormGroup>
          <ButtonGroup>
            <Button type="submit" disabled={busy}>{t('apiTokens.makeIt')}</Button>
            <Button type="button" $variant="ghost" disabled={busy} onClick={() => setForm(null)}>{t('apiTokens.cancel')}</Button>
          </ButtonGroup>
        </form>
      )}
    </DashboardSection>
  );
}

ApiTokens.propTypes = {
  user: PropTypes.object
};

export default ApiTokens;
