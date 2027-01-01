// client/src/components/app/PlantSettings/Tablets.js
// Plant Settings > Shared tablets (the server's services/tabletService.js). A registered
// tablet's sign-in page lists names to tap, so a person types only their PIN. A tablet is
// registered with a name and the line or area it stands at; its link is shown once, to
// open on the tablet (or "This device is the tablet" registers the browser in hand).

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
import { keepTabletToken } from '../../../utils/tablet';

// 6. Custom hooks
import { useNotifications } from '../../../hooks/useNotifications';
import { usePlantSettings } from '../../../hooks';
import { useLocalName } from '../../../hooks/useLocalNames';

// 7. Common components
import { Badge, Button, ButtonGroup, CopyField, DashboardSection, FormGroup, HelperText, Input, InputLabel, SectionTitle, Select, StatusCard, StatusCardDetail, StatusCardHeader, StatusCardTitle, useConfirm } from '../common';

function Tablets({ user }) {
  const { t } = useTranslation('admin');
  const confirm = useConfirm();
  const localName = useLocalName();
  const { showNotification } = useNotifications();
  const { demoMode } = usePlantSettings();
  const [state, setState] = useState(null);
  const [form, setForm] = useState(null);
  const [made, setMade] = useState(null);
  const [busy, setBusy] = useState(false);
  const shown = !demoMode && hasPermission(user, 'MANAGE_TABLETS');

  const load = useCallback(() => {
    if (!shown) return;
    api.tablets.list().then(res => setState(res?.data || null)).catch(() => setState(null));
  }, [shown]);
  useEffect(() => { load(); }, [load]);

  if (!shown || !state) return null;

  const register = async (event) => {
    event.preventDefault();
    setBusy(true);
    try {
      const res = await api.tablets.register({ name: form.name, place: form.place || undefined });
      setMade({ token: res.data.token, link: `${window.location.origin}/tablet#${res.data.token}`, here: false });
      setForm(null);
      load();
    } catch (error) {
      showNotification({ type: 'error', message: errorMessage(error, 'admin:tablets.failed') });
    } finally {
      setBusy(false);
    }
  };
  const thisDevice = () => {
    if (keepTabletToken(made.token)) setMade(prev => ({ ...prev, here: true }));
    else showNotification({ type: 'error', message: t('tablets.cannotKeep') });
  };
  const takeBack = async (tablet) => {
    if (!await confirm({ title: t('tablets.takeBack'), message: t('tablets.takeBackAsk', { name: tablet.name }), variant: 'danger', confirmText: t('tablets.takeBack') })) return;
    await api.tablets.takeBack(tablet._id).catch(error => showNotification({ type: 'error', message: errorMessage(error, 'admin:tablets.failed') }));
    load();
  };

  return (
    <DashboardSection data-testid="tablets">
      <SectionTitle>{t('tablets.title')}</SectionTitle>
      <HelperText>{t('tablets.help')}</HelperText>
      {made && (
        <div data-testid="tablet-made">
          <CopyField label={t('tablets.link')} value={made.link} copyLabel={t('tablets.copy')} />
          <HelperText>{t('tablets.once')}</HelperText>
          {made.here
            ? <HelperText data-this-device>{t('tablets.thisDeviceDone')}</HelperText>
            : <Button type="button" $variant="outline" $size="sm" onClick={thisDevice}>{t('tablets.thisDevice')}</Button>}
        </div>
      )}
      {state.tablets.map(tablet => (
        <StatusCard key={tablet._id} data-tablet={tablet._id}>
          <StatusCardHeader>
            <StatusCardTitle as="h3">{tablet.name}{tablet.place ? `: ${localName(tablet.place, 'name')}` : ''}</StatusCardTitle>
            <Badge $variant={tablet.revokedAt ? 'neutral' : 'success'}>{t(tablet.revokedAt ? 'tablets.takenBack' : 'tablets.registered')}</Badge>
          </StatusCardHeader>
          <StatusCardDetail>
            {tablet.lastSeenAt ? t('tablets.lastSeen', { when: formatDate(tablet.lastSeenAt, 'dateTime') }) : t('tablets.neverSeen')}
          </StatusCardDetail>
          {!tablet.revokedAt && <Button type="button" $variant="ghost" $size="sm" onClick={() => takeBack(tablet)}>{t('tablets.takeBack')}</Button>}
        </StatusCard>
      ))}
      {!form ? <Button type="button" onClick={() => { setMade(null); setForm({ name: '', place: '' }); }}>{t('tablets.register')}</Button> : (
        <form onSubmit={register} data-testid="tablet-form">
          <FormGroup>
            <InputLabel htmlFor="tablet-name">{t('tablets.name')}</InputLabel>
            <Input id="tablet-name" value={form.name} maxLength={100} required disabled={busy} onChange={event => setForm(prev => ({ ...prev, name: event.target.value }))} />
          </FormGroup>
          <FormGroup>
            <InputLabel htmlFor="tablet-place">{t('tablets.place')}</InputLabel>
            <Select id="tablet-place" value={form.place} disabled={busy} onChange={event => setForm(prev => ({ ...prev, place: event.target.value }))}>
              <option value="">{t('tablets.noPlace')}</option>
              {state.places.map(place => <option key={place._id} value={place._id}>{localName(place, 'name')}</option>)}
            </Select>
            <HelperText>{t('tablets.placeHelp')}</HelperText>
          </FormGroup>
          <ButtonGroup>
            <Button type="submit" disabled={busy}>{t('tablets.registerIt')}</Button>
            <Button type="button" $variant="ghost" disabled={busy} onClick={() => setForm(null)}>{t('tablets.cancel')}</Button>
          </ButtonGroup>
        </form>
      )}
    </DashboardSection>
  );
}

Tablets.propTypes = {
  user: PropTypes.object
};

export default Tablets;
