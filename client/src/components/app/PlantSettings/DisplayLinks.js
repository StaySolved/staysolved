// client/src/components/app/PlantSettings/DisplayLinks.js
// Plant Settings > Wall display links (the server's routes/displayLinks.js). A link signs
// one display account in with no password and no keyboard, so a screen on the wall comes
// back by itself after a power cut; it can open on one area. The sign-in only reads. A
// link is shown once, as it is made, and can be taken back.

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
import { useLocalName } from '../../../hooks/useLocalNames';

// 7. Common components
import { Badge, Button, ButtonGroup, CopyField, DashboardSection, FormGroup, HelperText, Input, InputLabel, SectionTitle, SecondaryText, Select, StatusCard, StatusCardDetail, StatusCardHeader, StatusCardTitle, useConfirm } from '../common';

function DisplayLinks({ user }) {
  const { t } = useTranslation('admin');
  const confirm = useConfirm();
  const localName = useLocalName();
  const { showNotification } = useNotifications();
  const { demoMode } = usePlantSettings();
  const [state, setState] = useState(null);
  const [form, setForm] = useState(null);
  const [made, setMade] = useState(null);
  const [busy, setBusy] = useState(false);
  const shown = !demoMode && hasPermission(user, 'MANAGE_DISPLAY_LINKS');

  const load = useCallback(() => {
    if (!shown) return;
    api.displayLinks.list().then(res => setState(res?.data || null)).catch(() => setState(null));
  }, [shown]);
  useEffect(() => { load(); }, [load]);

  if (!shown || !state) return null;

  const make = async (event) => {
    event.preventDefault();
    setBusy(true);
    try {
      const res = await api.displayLinks.make({ userId: form.userId, label: form.label });
      // The address to set as the screen's start page: the token after the #, never sent in a page request
      setMade(`${window.location.origin}/display${form.area ? `?area=${form.area}` : ''}#${res.data.token}`);
      setForm(null);
      load();
    } catch (error) {
      showNotification({ type: 'error', message: errorMessage(error, 'admin:displayLinks.failed') });
    } finally {
      setBusy(false);
    }
  };
  const takeBack = async (link) => {
    if (!await confirm({ title: t('displayLinks.takeBack'), message: t('displayLinks.takeBackAsk', { name: link.label || link.user?.name || '' }), variant: 'danger', confirmText: t('displayLinks.takeBack') })) return;
    await api.displayLinks.takeBack(link._id).catch(error => showNotification({ type: 'error', message: errorMessage(error, 'admin:displayLinks.failed') }));
    load();
  };

  return (
    <DashboardSection data-testid="display-links">
      <SectionTitle>{t('displayLinks.title')}</SectionTitle>
      <HelperText>{t('displayLinks.help')}</HelperText>
      {made && (
        <div data-testid="link-made">
          <CopyField label={t('displayLinks.link')} value={made} copyLabel={t('displayLinks.copy')} />
          <HelperText>{t('displayLinks.once')}</HelperText>
        </div>
      )}
      {state.links.map(link => (
        <StatusCard key={link._id} data-link={link._id}>
          <StatusCardHeader>
            <StatusCardTitle as="h3">{link.user?.name || ''}{link.label ? `: ${link.label}` : ''}</StatusCardTitle>
            <Badge $variant={link.revokedAt ? 'neutral' : 'success'}>{t(link.revokedAt ? 'displayLinks.takenBack' : 'displayLinks.works')}</Badge>
          </StatusCardHeader>
          <StatusCardDetail>
            {link.lastUsedAt ? t('displayLinks.lastUsed', { when: formatDate(link.lastUsedAt, 'dateTime') }) : t('displayLinks.neverUsed')}
          </StatusCardDetail>
          {!link.revokedAt && <Button type="button" $variant="ghost" $size="sm" onClick={() => takeBack(link)}>{t('displayLinks.takeBack')}</Button>}
        </StatusCard>
      ))}
      {!state.accounts.length && <SecondaryText as="p" data-no-accounts>{t('displayLinks.noAccounts')}</SecondaryText>}
      {state.accounts.length > 0 && (!form ? <Button type="button" onClick={() => { setMade(null); setForm({ userId: '', area: '', label: '' }); }}>{t('displayLinks.make')}</Button> : (
        <form onSubmit={make} data-testid="link-form">
          <FormGroup>
            <InputLabel htmlFor="link-account">{t('displayLinks.account')}</InputLabel>
            <Select id="link-account" value={form.userId} required disabled={busy} onChange={event => setForm(prev => ({ ...prev, userId: event.target.value }))}>
              <option value="">{t('displayLinks.pick')}</option>
              {state.accounts.map(account => <option key={account._id} value={account._id}>{account.name}</option>)}
            </Select>
            <HelperText>{t('displayLinks.accountHelp')}</HelperText>
          </FormGroup>
          {state.areas.length > 0 && (
            <FormGroup>
              <InputLabel htmlFor="link-area">{t('displayLinks.area')}</InputLabel>
              <Select id="link-area" value={form.area} disabled={busy} onChange={event => setForm(prev => ({ ...prev, area: event.target.value }))}>
                <option value="">{t('displayLinks.wholePlant')}</option>
                {state.areas.map(area => <option key={area._id} value={area._id}>{localName(area, 'name')}</option>)}
              </Select>
            </FormGroup>
          )}
          <FormGroup>
            <InputLabel htmlFor="link-label">{t('displayLinks.label')}</InputLabel>
            <Input id="link-label" value={form.label} maxLength={100} disabled={busy} onChange={event => setForm(prev => ({ ...prev, label: event.target.value }))} />
          </FormGroup>
          <ButtonGroup>
            <Button type="submit" disabled={busy}>{t('displayLinks.makeIt')}</Button>
            <Button type="button" $variant="ghost" disabled={busy} onClick={() => setForm(null)}>{t('displayLinks.cancel')}</Button>
          </ButtonGroup>
        </form>
      ))}
    </DashboardSection>
  );
}

DisplayLinks.propTypes = {
  user: PropTypes.object
};

export default DisplayLinks;
