// client/src/components/app/ResolutionManagement/components/CallKindsTab.js
// The plant's kinds of call, kept beside its problem list: what the floor can send that is
// not a problem (waiting for material, need quality, need help). Each has a name, an icon
// and how it closes: with one tap, with a cause and a fix as a problem does, or by itself
// as it is sent (counted only). A kind that calls were sent as is switched off, not removed.
// The plant's "problem" kind is the app's: it is renamed and given an icon, no more.

// 1. React and React hooks
import React, { useCallback, useEffect, useState } from 'react';

// 3. Third-party libraries
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';

// 5. API and utilities
import { api } from '../../../../utils/apiClient';
import { CALL_KIND_ICONS, callKindIcon } from '../../../../utils/callKinds';
import { errorMessage } from '../../../../i18n/errors';

// 6. Custom hooks
import { useLocalName } from '../../../../hooks';
import { loadCallKinds } from '../../../../hooks/useCallKinds';
import { useNotifications } from '../../../../hooks/useNotifications';

// 7. Common components
import { Badge, Button, ButtonGroup, FormGroup, HelperText, Input, InputLabel, SecondaryText, Select, Switch, TranslatedNamesFields, useConfirm } from '../../common';

const Row = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  padding: ${({ theme }) => `${theme.spacing[3]} 0`};
  border-bottom: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
`;

const Name = styled.span`
  display: inline-flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  flex: 1 1 200px;
  color: ${({ theme, $off }) => ($off ? theme.colors.neutral.text.secondary : theme.colors.neutral.text.primary)};
`;

const Form = styled.form`
  max-width: 520px;
  margin-top: ${({ theme }) => theme.spacing[4]};
`;

const NEW = { id: null, name: '', names: {}, icon: 'help-circle', closing: 'tap', forQuality: false, builtIn: false };
// How a call of the kind closes, as the form holds it and as the server keeps it
const closingOf = kind => (kind.countedOnly ? 'counted' : kind.asksFix ? 'fix' : 'tap');
const rulesOf = closing => ({ asksFix: closing === 'fix', countedOnly: closing === 'counted' });

function CallKindsTab() {
  const { t } = useTranslation('setup');
  const localName = useLocalName();
  const confirm = useConfirm();
  const { showNotification } = useNotifications();
  const [kinds, setKinds] = useState([]);
  const [form, setForm] = useState(NEW);
  const [busy, setBusy] = useState(false);

  const read = useCallback(async () => setKinds(await loadCallKinds(true)), []);
  useEffect(() => { read(); }, [read]);

  const run = async (change, done) => {
    setBusy(true);
    try {
      await change();
      showNotification({ type: 'success', message: done });
      setForm(NEW);
      await read();
    } catch (error) {
      showNotification({ type: 'error', message: errorMessage(error, 'setup:callKinds.failed') });
    } finally {
      setBusy(false);
    }
  };

  const save = (event) => {
    event.preventDefault();
    const name = form.name.trim();
    if (!name) return;
    const body = { name, names: form.names, icon: form.icon, ...(form.builtIn ? {} : { ...rulesOf(form.closing), forQuality: form.forQuality }) };
    run(() => (form.id ? api.callKinds.update(form.id, body) : api.callKinds.create(body)), t(form.id ? 'callKinds.saved' : 'callKinds.added', { name }));
  };

  const remove = async (kind) => {
    if (!(await confirm({ title: t('callKinds.removeTitle'), message: t('callKinds.removeMessage'), itemName: kind.name, confirmText: t('callKinds.remove') }))) return;
    run(() => api.callKinds.remove(kind._id), t('callKinds.removed', { name: kind.name }));
  };

  return (
    <div data-testid="call-kinds-tab">
      <HelperText>{t('callKinds.help')}</HelperText>
      {kinds.map((kind) => {
        const Icon = callKindIcon(kind);
        const off = Boolean(kind.switchedOffAt);
        return (
          <Row key={kind._id} data-kind={kind.name}>
            <Name $off={off}><Icon size={18} aria-hidden="true" /> {localName(kind, 'name')}</Name>
            <SecondaryText>
              {t(`callKinds.closing.${closingOf(kind)}`)}{kind.forQuality ? ` · ${t('callKinds.forQualityTag')}` : ''}{' · '}{t('callKinds.calls', { count: kind.calls || 0 })}
            </SecondaryText>
            {off && <Badge $variant="warning">{t('callKinds.off')}</Badge>}
            <ButtonGroup>
              <Button type="button" $variant="outline" $size="sm" disabled={busy} onClick={() => setForm({ id: kind._id, name: kind.name, names: kind.names || {}, icon: kind.icon, closing: closingOf(kind), forQuality: kind.forQuality === true, builtIn: Boolean(kind.builtIn) })}>
                {t('callKinds.change')}
              </Button>
              {!kind.builtIn && (
                <Button type="button" $variant="outline" $size="sm" disabled={busy} onClick={() => run(() => api.callKinds.setActive(kind._id, off), t(off ? 'callKinds.offeredAgain' : 'callKinds.switchedOff', { name: kind.name }))}>
                  {off ? t('callKinds.offerAgain') : t('callKinds.switchOff')}
                </Button>
              )}
              {!kind.builtIn && !kind.calls && (
                <Button type="button" $variant="outline" $size="sm" disabled={busy} onClick={() => remove(kind)}>{t('callKinds.remove')}</Button>
              )}
            </ButtonGroup>
          </Row>
        );
      })}

      <Form onSubmit={save}>
        <FormGroup>
          <InputLabel>{form.id ? t('callKinds.nameOf', { name: kinds.find(kind => kind._id === form.id)?.name || '' }) : t('callKinds.newName')}</InputLabel>
          <Input value={form.name} maxLength={50} disabled={busy} onChange={event => setForm(prev => ({ ...prev, name: event.target.value }))} />
        </FormGroup>
        <TranslatedNamesFields value={form.names} onChange={names => setForm(prev => ({ ...prev, names }))} idPrefix="call-kind" disabled={busy} />
        <FormGroup>
          <InputLabel>{t('callKinds.icon')}</InputLabel>
          <Select value={form.icon} disabled={busy} onChange={event => setForm(prev => ({ ...prev, icon: event.target.value }))}>
            {Object.keys(CALL_KIND_ICONS).map(icon => <option key={icon} value={icon}>{t(`callKinds.icons.${icon}`)}</option>)}
          </Select>
        </FormGroup>
        {!form.builtIn && (
          <FormGroup>
            <InputLabel>{t('callKinds.howItCloses')}</InputLabel>
            <Select value={form.closing} disabled={busy} onChange={event => setForm(prev => ({ ...prev, closing: event.target.value }))}>
              <option value="tap">{t('callKinds.closing.tap')}</option>
              <option value="fix">{t('callKinds.closing.fix')}</option>
              <option value="counted">{t('callKinds.closing.counted')}</option>
            </Select>
            <HelperText>{t(`callKinds.closingHelp.${form.closing}`)}</HelperText>
          </FormGroup>
        )}
        {!form.builtIn && (
          <FormGroup>
            <InputLabel>{t('callKinds.forQuality')}</InputLabel>
            <Switch checked={form.forQuality} disabled={busy} label={t('callKinds.forQuality')} onChange={on => setForm(prev => ({ ...prev, forQuality: on }))} />
            <HelperText>{t('callKinds.forQualityHelp')}</HelperText>
          </FormGroup>
        )}
        <ButtonGroup>
          <Button type="submit" disabled={busy || !form.name.trim()}>{form.id ? t('callKinds.save') : t('callKinds.add')}</Button>
          {form.id && <Button type="button" $variant="outline" disabled={busy} onClick={() => setForm(NEW)}>{t('callKinds.cancel')}</Button>}
        </ButtonGroup>
      </Form>
    </div>
  );
}

export default CallKindsTab;
