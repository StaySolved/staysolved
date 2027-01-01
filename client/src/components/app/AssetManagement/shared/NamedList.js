// client/src/components/app/AssetManagement/shared/NamedList.js
// A short list of the plant's own names, kept on the page that uses it: the families
// products sit in, the places a tooling can be while it is out. Add one, rename it, remove
// it. Each row says how many things use it. The page gives the items, the words and the
// three calls; this shows the list, asks before a removal and says what happened.

import React, { useState, useCallback } from 'react';
import PropTypes from 'prop-types';
import styled from 'styled-components';
import { Plus, Edit3, Trash2, Save, X } from 'lucide-react';
import { useLocalName } from '../../../../hooks';
import { useNotifications } from '../../../../hooks/useNotifications';
import { errorMessage } from '../../../../i18n/errors';
import { Badge, Button, CardContent, HelperText, IconActionButton, Input, SecondaryText, Select, useConfirm } from '../../common';
import { ListCard, ListCardHeader, ListCardTitle, CountBadge } from './AssetManagementComponents';

const Rows = styled.ul`
  margin: ${({ theme }) => `${theme.spacing[3]} 0 0`};
  padding: 0;
  list-style: none;
`;

const Row = styled.li`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  padding: ${({ theme }) => `${theme.spacing[2]} 0`};

  & + & {
    border-top: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
  }
`;

const Name = styled.span`
  flex: 1;
  min-width: 0;
  overflow-wrap: anywhere;
`;

const AddRow = styled.form`
  display: flex;
  flex-wrap: wrap;
  gap: ${({ theme }) => theme.spacing[2]};

  input {
    flex: 1;
    min-width: 160px;
  }
`;

const START = { newName: '', newKind: '', newNumber: '', editing: null, editName: '', editKind: '', editNumber: '', busy: false };

// A short number beside a name (a target time in minutes)
const NumberInput = styled(Input)`
  flex: 0 0 110px;
  min-width: 0;
`;

function NamedList({ icon: Icon, items, words, kinds = null, number = null, onAdd, onRename, onRemove, onChanged, testId }) {
  const localName = useLocalName();
  const confirm = useConfirm();
  const { showNotification } = useNotifications();
  // The name being typed for a new one, and the one being renamed with its new name
  const [state, setState] = useState(START);

  // Runs a change, says what happened and asks the page to read the list again
  const run = useCallback(async (change, done) => {
    setState(prev => ({ ...prev, busy: true }));
    try {
      await change();
      showNotification({ type: 'success', message: done });
      setState(START);
      onChanged();
    } catch (error) {
      showNotification({ type: 'error', message: errorMessage(error) || words.failed });
      setState(prev => ({ ...prev, busy: false }));
    }
  }, [showNotification, onChanged, words.failed]);

  // Where the items are of kinds, a new one is of the first kind until another is picked
  const kindOf = value => value || kinds?.[0]?.value;
  const kindLabel = value => kinds?.find(kind => kind.value === value)?.label;
  // Where an item carries a number (a target time): as typed, a number or none
  const numberOf = typed => (number && String(typed).trim() !== '' ? Number(typed) : null);

  const add = (event) => {
    event.preventDefault();
    const name = state.newName.trim();
    if (name) run(() => onAdd(name, kindOf(state.newKind), numberOf(state.newNumber)), words.added(name));
  };

  const rename = (item) => {
    const name = state.editName.trim();
    const kind = kindOf(state.editKind);
    const value = numberOf(state.editNumber);
    const changed = name !== item.name || (kinds && kind !== item.kind) || (number && value !== (item[number.key] ?? null));
    if (name && changed) run(() => onRename(item, name, kind, value), words.renamed(name));
    else setState(prev => ({ ...prev, editing: null, editName: '' }));
  };

  const remove = async (item) => {
    if (!(await confirm({ title: words.removeTitle, message: words.removeMessage(item.count || 0), itemName: item.name, confirmText: words.remove }))) return;
    run(() => onRemove(item), words.removed(item.name));
  };

  return (
    <ListCard data-testid={testId}>
      <ListCardHeader>
        <ListCardTitle>
          <Icon size={20} />
          {words.title}
          <CountBadge>{items.length}</CountBadge>
        </ListCardTitle>
      </ListCardHeader>
      <CardContent>
        <HelperText>{words.help}</HelperText>
        <AddRow onSubmit={add}>
          <Input
            aria-label={words.newName}
            placeholder={words.newName}
            value={state.newName}
            onChange={event => setState(prev => ({ ...prev, newName: event.target.value }))}
            maxLength={50}
            disabled={state.busy}
          />
          {kinds && (
            <Select aria-label={words.kind} value={kindOf(state.newKind)} onChange={event => setState(prev => ({ ...prev, newKind: event.target.value }))} disabled={state.busy}>
              {kinds.map(kind => <option key={kind.value} value={kind.value}>{kind.label}</option>)}
            </Select>
          )}
          {number && (
            <NumberInput
              type="number"
              inputMode="numeric"
              min={number.min}
              max={number.max}
              aria-label={words.number}
              placeholder={words.number}
              value={state.newNumber}
              onChange={event => setState(prev => ({ ...prev, newNumber: event.target.value }))}
              disabled={state.busy}
            />
          )}
          <Button type="submit" $size="sm" $variant="primary" disabled={state.busy || !state.newName.trim()}>
            <Plus size={16} />
            {words.add}
          </Button>
        </AddRow>
        {items.length > 0 && (
          <Rows>
            {items.map(item => (
              <Row key={item._id}>
                {state.editing === item._id ? (
                  <>
                    <Input
                      aria-label={words.renameOne(item.name)}
                      value={state.editName}
                      onChange={event => setState(prev => ({ ...prev, editName: event.target.value }))}
                      maxLength={50}
                      disabled={state.busy}
                    />
                    {kinds && (
                      <Select aria-label={words.kind} value={kindOf(state.editKind)} onChange={event => setState(prev => ({ ...prev, editKind: event.target.value }))} disabled={state.busy}>
                        {kinds.map(kind => <option key={kind.value} value={kind.value}>{kind.label}</option>)}
                      </Select>
                    )}
                    {number && (
                      <NumberInput
                        type="number"
                        inputMode="numeric"
                        min={number.min}
                        max={number.max}
                        aria-label={words.number}
                        placeholder={words.number}
                        value={state.editNumber}
                        onChange={event => setState(prev => ({ ...prev, editNumber: event.target.value }))}
                        disabled={state.busy}
                      />
                    )}
                    <IconActionButton onClick={() => rename(item)} title={words.save} disabled={state.busy}><Save size={16} /></IconActionButton>
                    <IconActionButton onClick={() => setState(prev => ({ ...prev, editing: null, editName: '' }))} title={words.cancel} disabled={state.busy}><X size={16} /></IconActionButton>
                  </>
                ) : (
                  <>
                    <Name>{localName(item, 'name')}</Name>
                    {kinds && <Badge $variant="neutral">{kindLabel(item.kind)}</Badge>}
                    {number && item[number.key] != null && <SecondaryText>{number.show(item[number.key])}</SecondaryText>}
                    <SecondaryText>{words.count(item.count || 0)}</SecondaryText>
                    <IconActionButton onClick={() => setState(prev => ({ ...prev, editing: item._id, editName: item.name, editKind: item.kind || '', editNumber: number ? item[number.key] ?? '' : '' }))} title={words.renameOne(item.name)} disabled={state.busy}><Edit3 size={16} /></IconActionButton>
                    <IconActionButton $variant="danger" onClick={() => remove(item)} title={words.removeOne(item.name)} disabled={state.busy}><Trash2 size={16} /></IconActionButton>
                  </>
                )}
              </Row>
            ))}
          </Rows>
        )}
      </CardContent>
    </ListCard>
  );
}

NamedList.propTypes = {
  icon: PropTypes.elementType.isRequired,
  // Each with how many things use it
  items: PropTypes.arrayOf(PropTypes.shape({
    _id: PropTypes.string.isRequired,
    name: PropTypes.string.isRequired,
    names: PropTypes.object,
    count: PropTypes.number
  })).isRequired,
  // Every line this list says, already in the person's language. The ones that carry a
  // name or a number are functions of it.
  words: PropTypes.shape({
    title: PropTypes.string.isRequired,
    help: PropTypes.string.isRequired,
    newName: PropTypes.string.isRequired,
    add: PropTypes.string.isRequired,
    save: PropTypes.string.isRequired,
    cancel: PropTypes.string.isRequired,
    remove: PropTypes.string.isRequired,
    removeTitle: PropTypes.string.isRequired,
    failed: PropTypes.string.isRequired,
    kind: PropTypes.string,
    number: PropTypes.string,
    count: PropTypes.func.isRequired,
    added: PropTypes.func.isRequired,
    renamed: PropTypes.func.isRequired,
    removed: PropTypes.func.isRequired,
    renameOne: PropTypes.func.isRequired,
    removeOne: PropTypes.func.isRequired,
    removeMessage: PropTypes.func.isRequired
  }).isRequired,
  // Where each item is of a kind: the kinds to pick from, [{ value, label }], and words.kind
  // names the field. onAdd and onRename then get the kind as their last argument.
  kinds: PropTypes.arrayOf(PropTypes.shape({ value: PropTypes.string.isRequired, label: PropTypes.string.isRequired })),
  // Where each item can carry a number (a kind of changeover's target time): the item's key
  // for it, its limits, and how a row says it. words.number names the field. onAdd and
  // onRename then get the number, or null, after the kind.
  number: PropTypes.shape({ key: PropTypes.string.isRequired, min: PropTypes.number, max: PropTypes.number, show: PropTypes.func.isRequired }),
  // (name) => Promise, (item, name) => Promise, (item) => Promise
  onAdd: PropTypes.func.isRequired,
  onRename: PropTypes.func.isRequired,
  onRemove: PropTypes.func.isRequired,
  // After any of the three
  onChanged: PropTypes.func.isRequired,
  testId: PropTypes.string
};

export default NamedList;
