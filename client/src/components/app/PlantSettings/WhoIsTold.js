// client/src/components/app/PlantSettings/WhoIsTold.js
// Plant Settings > Who is told (the server's services/tellService.js): the rules the plant
// writes. For this event, in this area, on this shift, tell these roles, trades or people,
// in the app, by email, or on the plant's own channels. A rule that reaches nobody says so.
// Under the rules: what was sent lately, and what failed.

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
import { formatDate } from '../../../i18n/format';

// 6. Custom hooks
import { useNotifications } from '../../../hooks/useNotifications';
import { useLocalName } from '../../../hooks';

// 7. Common components
import { Badge, Button, ButtonGroup, DashboardSection, FormGroup, HelperText, Input, InputLabel, SecondaryText, SectionTitle, Select, SimpleCheckbox, StatusCard, StatusCardDetail, StatusCardHeader, StatusCardTitle, useConfirm } from '../common';

const Picks = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: ${({ theme }) => `${theme.spacing[1]} ${theme.spacing[4]}`};
`;

const CHANNELS = ['app', 'email', 'plant'];
const BLANK = { name: '', event: '', area: '', shift: '', after: '', urgentOnly: false, roles: [], trades: [], people: [], onCall: [], channels: ['app'] };
const idsOf = list => (list || []).map(one => String(one._id || one));

function WhoIsTold({ user }) {
  const { t } = useTranslation('admin');
  const localName = useLocalName();
  const confirm = useConfirm();
  const { showNotification } = useNotifications();
  const [told, setTold] = useState(null);
  const [sent, setSent] = useState([]);
  const [form, setForm] = useState(null);
  const [saving, setSaving] = useState(false);
  const may = hasPermission(user, 'MANAGE_TELL_RULES');

  const load = useCallback(async () => {
    if (!may) return;
    const [rules, list] = await Promise.all([api.tell.rules().catch(() => null), api.tell.sent().catch(() => null)]);
    setTold(rules?.data || null);
    setSent(list?.data?.notices || []);
  }, [may]);
  useEffect(() => { load(); }, [load]);

  if (!may || !told) return null;
  const { rules, events, choices, plantChannels, email } = told;
  const eventSays = key => t(`whoIsTold.events.${key.replace('.', '_')}`, { defaultValue: (events.find(one => one.key === key) || {}).says || key });
  const set = changes => setForm(prev => ({ ...prev, ...changes }));
  // Something that has been in a state: the rule says after how long
  const stateOf = key => events.find(one => one.key === key && one.state);
  const toggle = (list, id) => (form[list].includes(id) ? form[list].filter(one => one !== id) : [...form[list], id]);
  const edit = rule => setForm({
    _id: rule._id, name: rule.name, event: rule.event, after: rule.after ?? '', area: rule.area?.item ? String(rule.area.item) : '', shift: rule.shift || '', urgentOnly: rule.urgentOnly === true,
    roles: idsOf(rule.roles), trades: idsOf(rule.trades), people: idsOf(rule.people), onCall: idsOf(rule.onCall), channels: rule.channels, isActive: rule.isActive
  });

  const save = async (event, more = {}) => {
    if (event) event.preventDefault();
    setSaving(true);
    try {
      const body = { ...form, area: form.area || null, shift: form.shift || null, after: stateOf(form.event) && form.after !== '' ? Number(form.after) : undefined, ...more };
      if (form._id) await api.tell.saveRule(form._id, body); else await api.tell.addRule(body);
      showNotification({ type: 'success', message: t('whoIsTold.saved') });
      setForm(null);
      load();
    } catch (error) {
      showNotification({ type: 'error', message: errorMessage(error, 'admin:whoIsTold.failed') });
    } finally {
      setSaving(false);
    }
  };
  const remove = async (rule) => {
    if (!await confirm({ title: t('whoIsTold.remove'), message: t('whoIsTold.removeAsk', { name: rule.name }), variant: 'danger', confirmText: t('whoIsTold.remove') })) return;
    await api.tell.removeRule(rule._id).catch(error => showNotification({ type: 'error', message: errorMessage(error, 'admin:whoIsTold.failed') }));
    load();
  };
  // Who a rule tells, in words
  const whom = rule => [...(rule.roles || []).map(one => one.name), ...(rule.trades || []).map(one => localName(one, 'name')), ...(rule.people || []).map(one => one.name), ...(rule.onCall || []).map(one => t('whoIsTold.onCallFor', { trade: localName(one, 'name') }))].join(', ');
  const pick = (list, options, name) => options.length > 0 && (
    <FormGroup>
      <InputLabel as="span">{t(`whoIsTold.${list}`)}</InputLabel>
      <Picks>
        {options.map(one => (
          <SimpleCheckbox key={one._id}>
            <input type="checkbox" checked={form[list].includes(String(one._id))} disabled={saving} onChange={() => set({ [list]: toggle(list, String(one._id)) })} />
            {name(one)}
          </SimpleCheckbox>
        ))}
      </Picks>
    </FormGroup>
  );

  return (
    <DashboardSection data-testid="who-is-told">
      <SectionTitle>{t('whoIsTold.title')}</SectionTitle>
      <HelperText>{t('whoIsTold.help')}</HelperText>
      {!rules.length && <SecondaryText as="p">{t('whoIsTold.none')}</SecondaryText>}
      {rules.map(rule => (
        <StatusCard key={rule._id} data-rule={rule._id}>
          <StatusCardHeader>
            <StatusCardTitle as="h3">{rule.name}</StatusCardTitle>
            {!rule.isActive && <Badge $variant="neutral">{t('whoIsTold.off')}</Badge>}
            {rule.isActive && !rule.reaches && !rule.plant && <Badge $variant="warning">{t('whoIsTold.nobody')}</Badge>}
          </StatusCardHeader>
          <StatusCardDetail>
            {eventSays(rule.event)}{rule.after != null ? `, ${t('whoIsTold.afterSays', { count: rule.after })}` : ''}{rule.area?.name ? `, ${rule.area.name}` : ''}{rule.urgentOnly ? `, ${t('whoIsTold.urgentOnly').toLowerCase()}` : ''}
          </StatusCardDetail>
          <StatusCardDetail>
            {[whom(rule) && t('whoIsTold.tells', { whom: whom(rule), count: rule.reaches }), rule.channels.map(one => t(`whoIsTold.channels.${one}`)).join(', ')].filter(Boolean).join(' · ')}
          </StatusCardDetail>
          <ButtonGroup>
            <Button type="button" $variant="outline" $size="sm" onClick={() => edit(rule)}>{t('whoIsTold.change')}</Button>
            <Button type="button" $variant="ghost" $size="sm" onClick={() => remove(rule)}>{t('whoIsTold.remove')}</Button>
          </ButtonGroup>
        </StatusCard>
      ))}

      {!form && <Button type="button" onClick={() => setForm({ ...BLANK })}>{t('whoIsTold.add')}</Button>}
      {form && (
        <form onSubmit={save} data-testid="tell-rule">
          <FormGroup>
            <InputLabel htmlFor="tell-name">{t('whoIsTold.name')}</InputLabel>
            <Input id="tell-name" value={form.name} maxLength={120} required disabled={saving} onChange={event => set({ name: event.target.value })} />
          </FormGroup>
          <FormGroup>
            <InputLabel htmlFor="tell-event">{t('whoIsTold.when')}</InputLabel>
            <Select id="tell-event" value={form.event} required disabled={saving} onChange={event => set({ event: event.target.value, after: stateOf(event.target.value)?.usual ?? '' })}>
              <option value="">{t('whoIsTold.pick')}</option>
              {events.map(one => <option key={one.key} value={one.key}>{eventSays(one.key)}</option>)}
            </Select>
          </FormGroup>
          {stateOf(form.event) && (
            <FormGroup>
              <InputLabel htmlFor="tell-after">{t('whoIsTold.after')}</InputLabel>
              <Input id="tell-after" type="number" min={0} step={1} value={form.after} disabled={saving} onChange={event => set({ after: event.target.value })} />
              <HelperText>{t('whoIsTold.afterHelp')}</HelperText>
            </FormGroup>
          )}
          <FormGroup>
            <InputLabel htmlFor="tell-area">{t('whoIsTold.where')}</InputLabel>
            <Select id="tell-area" value={form.area} disabled={saving} onChange={event => set({ area: event.target.value })}>
              <option value="">{t('whoIsTold.anywhere')}</option>
              {choices.areas.map(one => <option key={one._id} value={one._id}>{localName(one, 'name')}</option>)}
            </Select>
          </FormGroup>
          {choices.shifts.length > 1 && (
            <FormGroup>
              <InputLabel htmlFor="tell-shift">{t('whoIsTold.shift')}</InputLabel>
              <Select id="tell-shift" value={form.shift} disabled={saving} onChange={event => set({ shift: event.target.value })}>
                <option value="">{t('whoIsTold.anyShift')}</option>
                {choices.shifts.map(one => <option key={one.key} value={one.key}>{one.name}</option>)}
              </Select>
            </FormGroup>
          )}
          {form.event.startsWith('call.') && (
            <SimpleCheckbox>
              <input type="checkbox" checked={form.urgentOnly} disabled={saving} onChange={event => set({ urgentOnly: event.target.checked })} />
              {t('whoIsTold.urgentOnly')}
            </SimpleCheckbox>
          )}
          {pick('roles', choices.roles, one => one.name)}
          {pick('trades', choices.trades, one => localName(one, 'name'))}
          {pick('people', choices.people, one => one.name)}
          {pick('onCall', choices.trades, one => localName(one, 'name'))}
          <FormGroup>
            <InputLabel as="span">{t('whoIsTold.how')}</InputLabel>
            <Picks>
              {CHANNELS.map(one => (
                <SimpleCheckbox key={one}>
                  <input type="checkbox" checked={form.channels.includes(one)} disabled={saving} onChange={() => set({ channels: toggle('channels', one) })} />
                  {t(`whoIsTold.channels.${one}`)}
                </SimpleCheckbox>
              ))}
            </Picks>
            {form.channels.includes('email') && !email && <HelperText>{t('whoIsTold.noEmail')}</HelperText>}
            {form.channels.includes('plant') && <HelperText>{plantChannels.length ? t('whoIsTold.plantIs', { channels: plantChannels.join(', ') }) : t('whoIsTold.noPlant')}</HelperText>}
          </FormGroup>
          <ButtonGroup>
            <Button type="submit" disabled={saving}>{t('whoIsTold.save')}</Button>
            {form._id && <Button type="button" $variant="outline" disabled={saving} onClick={() => save(null, { isActive: !form.isActive })}>{form.isActive ? t('whoIsTold.switchOff') : t('whoIsTold.switchOn')}</Button>}
            <Button type="button" $variant="ghost" disabled={saving} onClick={() => setForm(null)}>{t('whoIsTold.cancel')}</Button>
          </ButtonGroup>
        </form>
      )}

      {sent.length > 0 && (
        <div data-testid="tell-sent">
          <SectionTitle as="h3">{t('whoIsTold.sent')}</SectionTitle>
          {sent.slice(0, 15).map(notice => (
            <StatusCardDetail key={notice._id} data-sent={notice._id}>
              {formatDate(notice.at, 'dateTime')}: {notice.title} · {notice.to?.name || t('whoIsTold.channels.plant')} · {t(`whoIsTold.channels.${notice.channel}`)}
              {notice.state === 'failed' && <> <Badge $variant="error">{t('whoIsTold.didNotGo', { why: notice.error })}</Badge></>}
            </StatusCardDetail>
          ))}
        </div>
      )}
    </DashboardSection>
  );
}

WhoIsTold.propTypes = {
  user: PropTypes.object
};

export default WhoIsTold;
