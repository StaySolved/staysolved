// client/src/components/app/PlantSettings/Lists.js
// Plant Settings > Lists (the server's services/listService.js): the lists the app declares,
// in the plant's own words, and the lists the plant adds for itself (suppliers, customers).
// An entry has a name, a place in the list and, where numbers depend on the list, what it
// counts as. An entry that records use is switched off, not removed.

// 1. React and React hooks
import React, { useCallback, useEffect, useState } from 'react';

// 3. Third-party libraries
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';

// 5. API and utilities
import { api } from '../../../utils/apiClient';
import { errorMessage } from '../../../i18n/errors';

// 6. Custom hooks
import { useLocalName } from '../../../hooks';
import { loadLists } from '../../../hooks/useList';
import { useNotifications } from '../../../hooks/useNotifications';
import { useConfirm } from '../common';

// 7. Common components
import {
  Button, ButtonGroup, DashboardSection, SectionTitle, HelperText, FormGroup, InputLabel, Input, Select, Switch
} from '../common';

const Row = styled.li`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  padding: ${({ theme }) => `${theme.spacing[2]} 0`};
  border-bottom: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
`;

const Rows = styled.ul`
  margin: ${({ theme }) => `${theme.spacing[3]} 0`};
  padding: 0;
  list-style: none;
`;

const Name = styled(Input)`
  flex: 1 1 12rem;
`;

const Narrow = styled(Select)`
  flex: 0 1 12rem;
  width: auto;
`;

function Lists() {
  const { t } = useTranslation('admin');
  const localName = useLocalName();
  const confirm = useConfirm();
  const { showNotification } = useNotifications();
  const [lists, setLists] = useState([]);
  const [key, setKey] = useState('');
  // What is being typed: a new entry, a new list, and names being changed (by entry id)
  const [entry, setEntry] = useState({ name: '', means: '' });
  const [listName, setListName] = useState('');
  const [names, setNames] = useState({});
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      // (read through the app's copy, so every screen that picks from a list follows a change)
      const all = await loadLists(true);
      setLists(all);
      setKey(current => (all.some(list => list.key === current) ? current : all[0]?.key || ''));
    } catch (error) {
      setLists([]);
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const list = lists.find(one => one.key === key);
  const meanings = list?.meanings ? Object.keys(list.meanings) : [];

  // One change, then the lists are read again; a refusal is said
  const run = async (call, done) => {
    setBusy(true);
    try {
      await call();
      if (done) done();
      await load();
      return true;
    } catch (error) {
      showNotification({ type: 'error', message: errorMessage(error, 'admin:lists.failed') });
      return false;
    } finally {
      setBusy(false);
    }
  };

  const addEntry = (event) => {
    event.preventDefault();
    run(() => api.lists.addEntry(key, { name: entry.name.trim(), ...(entry.means && { means: entry.means }) }), () => setEntry({ name: '', means: '' }));
  };
  const addList = async (event) => {
    event.preventDefault();
    setBusy(true);
    try {
      const res = await api.lists.add({ name: listName.trim() });
      setListName('');
      await load();
      setKey(res?.data?.key || '');
    } catch (error) {
      showNotification({ type: 'error', message: errorMessage(error, 'admin:lists.failed') });
    } finally {
      setBusy(false);
    }
  };
  const rename = (one) => {
    const name = (names[one._id] ?? one.name).trim();
    if (!name || name === one.name) return;
    run(() => api.lists.changeEntry(key, one._id, { name }), () => setNames(prev => ({ ...prev, [one._id]: undefined })));
  };
  const remove = async (one) => {
    if (!(await confirm({ message: t('lists.removeEntry'), itemName: one.name, confirmText: t('lists.remove') }))) return;
    run(() => api.lists.removeEntry(key, one._id));
  };
  const removeList = async () => {
    if (!(await confirm({ message: t('lists.removeList'), itemName: list.name, confirmText: t('lists.remove') }))) return;
    run(() => api.lists.remove(key));
  };

  return (
    <DashboardSection data-testid="lists-setup">
      <SectionTitle>{t('lists.title')}</SectionTitle>
      <HelperText>{t('lists.help')}</HelperText>

      {lists.length > 0 && (
        <FormGroup>
          <InputLabel>{t('lists.list')}</InputLabel>
          <Select value={key} onChange={event => setKey(event.target.value)}>
            {lists.map(one => <option key={one.key} value={one.key}>{one.own ? localName(one, 'name') : t(`lists.names.${one.key}`, { defaultValue: one.name })}</option>)}
          </Select>
        </FormGroup>
      )}

      {list && (
        <>
          <Rows data-testid="list-entries">
            {list.entries.map(one => (
              <Row key={one._id} data-entry={one.key}>
                <Name
                  aria-label={t('lists.entryName')}
                  value={names[one._id] ?? one.name}
                  maxLength={80}
                  disabled={busy || !list.canManage}
                  onChange={event => setNames(prev => ({ ...prev, [one._id]: event.target.value }))}
                  onBlur={() => rename(one)}
                />
                {meanings.length > 0 && (
                  <Narrow
                    aria-label={t('lists.countsAs')}
                    value={one.means || ''}
                    disabled={busy || !list.canManage}
                    onChange={event => run(() => api.lists.changeEntry(key, one._id, { means: event.target.value }))}
                  >
                    {meanings.map(means => <option key={means} value={means}>{t(`lists.meanings.${means}`, { defaultValue: list.meanings[means] })}</option>)}
                  </Narrow>
                )}
                {list.canManage && (
                  <>
                    <Switch
                      checked={one.isActive}
                      disabled={busy}
                      label={t('lists.offered', { name: one.name })}
                      onChange={() => run(() => api.lists.changeEntry(key, one._id, { isActive: !one.isActive }))}
                    />
                    <Button type="button" $variant="ghost" $size="sm" disabled={busy} onClick={() => remove(one)}>{t('lists.remove')}</Button>
                  </>
                )}
              </Row>
            ))}
          </Rows>
          {list.entries.length === 0 && <HelperText>{t('lists.empty')}</HelperText>}

          {list.canManage && (
            <form onSubmit={addEntry} data-testid="new-entry">
              <FormGroup>
                <InputLabel>{t('lists.newEntry')}</InputLabel>
                <Input value={entry.name} maxLength={80} disabled={busy} onChange={event => setEntry(prev => ({ ...prev, name: event.target.value }))} />
              </FormGroup>
              {meanings.length > 0 && (
                <FormGroup>
                  <InputLabel>{t('lists.countsAs')}</InputLabel>
                  <Select value={entry.means} disabled={busy} onChange={event => setEntry(prev => ({ ...prev, means: event.target.value }))}>
                    <option value="">{t('lists.pickMeaning')}</option>
                    {meanings.map(means => <option key={means} value={means}>{t(`lists.meanings.${means}`, { defaultValue: list.meanings[means] })}</option>)}
                  </Select>
                </FormGroup>
              )}
              <ButtonGroup>
                <Button type="submit" $size="sm" disabled={busy || !entry.name.trim() || (meanings.length > 0 && !entry.means)}>{t('lists.addEntry')}</Button>
                {list.own && <Button type="button" $variant="outline" $size="sm" disabled={busy} onClick={removeList}>{t('lists.removeThisList')}</Button>}
              </ButtonGroup>
            </form>
          )}
        </>
      )}

      {/* A list of the plant's own: suppliers, customers */}
      <form onSubmit={addList} data-testid="new-list">
        <FormGroup>
          <InputLabel>{t('lists.newList')}</InputLabel>
          <Input value={listName} maxLength={60} disabled={busy} onChange={event => setListName(event.target.value)} />
        </FormGroup>
        <Button type="submit" $variant="outline" $size="sm" disabled={busy || !listName.trim()}>{t('lists.addList')}</Button>
      </form>
    </DashboardSection>
  );
}

export default Lists;
