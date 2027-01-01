// client/src/components/app/PlantSettings/Channels.js
// Plant Settings > The plant's own channels (the server's services/channelService.js):
// where Slack, Teams, Telegram and another system's webhook send to. Each says whether it
// is set, and whether the app or the server's own settings hold it; an address is never
// shown whole. "Send a test" says at once whether a message went.

// 1. React and React hooks
import React, { useCallback, useEffect, useState } from 'react';

// 3. Third-party libraries
import PropTypes from 'prop-types';
import { useTranslation } from 'react-i18next';

// 5. API and utilities
import { api } from '../../../utils/apiClient';
import { errorMessage } from '../../../i18n/errors';
import { hasPermission } from '../../../utils/permissions';

// 6. Custom hooks
import { useNotifications } from '../../../hooks/useNotifications';

// 7. Common components
import { Badge, Button, ButtonGroup, DashboardSection, FormGroup, HelperText, Input, InputLabel, SectionTitle, StatusCard, StatusCardDetail, StatusCardHeader, StatusCardTitle } from '../common';

function Channels({ user }) {
  const { t } = useTranslation('admin');
  const { showNotification } = useNotifications();
  const [channels, setChannels] = useState(null);
  // The channel being set, what is typed for it, and what each test answered
  const [open, setOpen] = useState(null);
  const [values, setValues] = useState({});
  const [tested, setTested] = useState({});
  const [busy, setBusy] = useState(false);
  const may = hasPermission(user, 'MANAGE_TELL_CHANNELS');

  const load = useCallback(() => {
    if (!may) return;
    api.tell.channels().then(res => setChannels(res?.data?.channels || [])).catch(() => setChannels([]));
  }, [may]);
  useEffect(() => { load(); }, [load]);

  if (!may || !channels) return null;

  const save = async (channel, sent) => {
    setBusy(true);
    try {
      const res = await api.tell.saveChannel(channel.name, sent);
      setChannels(res?.data?.channels || []);
      setOpen(null);
      setValues({});
      showNotification({ type: 'success', message: t('channels.saved') });
    } catch (error) {
      showNotification({ type: 'error', message: errorMessage(error, 'admin:channels.failed') });
    } finally {
      setBusy(false);
    }
  };
  const test = async (channel) => {
    setBusy(true);
    const res = await api.tell.testChannel(channel.name).catch(() => null);
    setTested(prev => ({ ...prev, [channel.name]: res?.data || { ok: false, why: t('channels.failed') } }));
    setBusy(false);
  };

  return (
    <DashboardSection data-testid="channels">
      <SectionTitle>{t('channels.title')}</SectionTitle>
      <HelperText>{t('channels.help')}</HelperText>
      {channels.map(channel => (
        <StatusCard key={channel.name} data-channel={channel.name}>
          <StatusCardHeader>
            <StatusCardTitle as="h3">{t(`channels.names.${channel.name}`)}</StatusCardTitle>
            <Badge $variant={channel.set ? 'success' : 'neutral'}>{channel.set ? t(`channels.from.${channel.from}`) : t('channels.notSet')}</Badge>
          </StatusCardHeader>
          {channel.set && <StatusCardDetail>{channel.fields.filter(field => field.shows).map(field => `${t(`channels.fields.${field.field}`)}: ${field.shows}`).join(' · ')}</StatusCardDetail>}
          {tested[channel.name] && (
            <StatusCardDetail data-tested={channel.name}>
              {tested[channel.name].ok ? t('channels.went') : t('channels.didNotGo', { why: tested[channel.name].why })}
            </StatusCardDetail>
          )}
          {open === channel.name ? (
            <form onSubmit={(event) => { event.preventDefault(); save(channel, values); }}>
              {channel.fields.map(field => (
                <FormGroup key={field.field}>
                  <InputLabel htmlFor={`channel-${channel.name}-${field.field}`}>{t(`channels.fields.${field.field}`)}{field.optional ? ` (${t('channels.optional')})` : ''}</InputLabel>
                  <Input id={`channel-${channel.name}-${field.field}`} value={values[field.field] || ''} maxLength={500} autoComplete="off" disabled={busy} onChange={event => setValues(prev => ({ ...prev, [field.field]: event.target.value }))} />
                </FormGroup>
              ))}
              <HelperText>{t('channels.typeAgain')}</HelperText>
              <ButtonGroup>
                <Button type="submit" disabled={busy}>{t('channels.save')}</Button>
                <Button type="button" $variant="ghost" disabled={busy} onClick={() => { setOpen(null); setValues({}); }}>{t('channels.cancel')}</Button>
              </ButtonGroup>
            </form>
          ) : (
            <ButtonGroup>
              <Button type="button" $variant="outline" $size="sm" disabled={busy} onClick={() => { setOpen(channel.name); setValues({}); }}>{t('channels.set')}</Button>
              {channel.set && <Button type="button" $variant="outline" $size="sm" disabled={busy} onClick={() => test(channel)}>{t('channels.test')}</Button>}
              {channel.from === 'app' && <Button type="button" $variant="ghost" $size="sm" disabled={busy} onClick={() => save(channel, {})}>{t('channels.clear')}</Button>}
            </ButtonGroup>
          )}
        </StatusCard>
      ))}
    </DashboardSection>
  );
}

Channels.propTypes = {
  user: PropTypes.object
};

export default Channels;
