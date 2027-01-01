// client/src/components/app/Actions/ActionCard.js
// One action: what is to be done, who owns it, when (a day or an occasion; the first day
// said and how often it moved), what it hangs on and its notes. Opened, it offers what the
// person may do with it: a note, done, a new date, park, pass up, drop, reopen, and for
// someone who manages actions, another owner.

// 1. React and React hooks
import React, { useState } from 'react';

// 3. Third-party libraries
import PropTypes from 'prop-types';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';

// 5. API and utilities
import { formatDate, formatDay } from '../../../i18n/format';

// 7. Common components
import { Badge, Button, ButtonGroup, FormGroup, Input, InputLabel, SecondaryText, Select } from '../common';
import { pressable } from '../../../utils/pressable';

const Card = styled.article`
  padding: ${({ theme }) => theme.spacing[3]};
  border: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  margin-bottom: ${({ theme }) => theme.spacing[2]};
`;

const Head = styled.button`
  display: block;
  width: 100%;
  padding: 0;
  border: 0;
  background: none;
  text-align: left;
  font: inherit;
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  cursor: pointer;
`;

const Line = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  margin-top: ${({ theme }) => theme.spacing[1]};
`;

const Notes = styled.ul`
  margin: ${({ theme }) => `${theme.spacing[3]} 0`};
  padding: 0;
  list-style: none;
`;

const Block = styled.div`
  margin-top: ${({ theme }) => theme.spacing[3]};
`;

/** When it is due, in words: a day in the person's format, or the occasion as written */
const dueSays = due => (due?.date ? formatDay(due.date, 'longDate') : due?.occasion || '');

function ActionCard({ action, me, canManage, people, onAct }) {
  const { t } = useTranslation('issues');
  const [open, setOpen] = useState(false);
  // Which small form is open: 'note', 'date', 'park', 'pass', 'drop', 'owner'
  const [form, setForm] = useState(null);
  const [values, setValues] = useState({});
  const [busy, setBusy] = useState(false);

  const mine = String(action.owner?.person) === String(me);
  const may = canManage || mine;
  const closed = action.state === 'done' || action.state === 'dropped';
  const set = changes => setValues(prev => ({ ...prev, ...changes }));
  const start = (name, first = {}) => { setForm(name); setValues(first); };

  // Every step answers with the action as it is then; the page puts it in its lists
  const act = async (step, body) => {
    setBusy(true);
    const done = await onAct(action, step, body);
    setBusy(false);
    if (done) { setForm(null); setValues({}); }
  };

  const toggle = () => {
    setOpen(value => !value);
    // Opening it tells the sender it was seen, where it was passed up to this person
    if (!open) onAct(action, 'open');
  };

  return (
    <Card data-action={action._id}>
      <Head type="button" {...pressable(toggle)} aria-expanded={open}>
        <strong>{action.what}</strong>
        <Line>
          <SecondaryText>{action.owner?.name || t('actions.noOwner')}</SecondaryText>
          {dueSays(action.due) && <SecondaryText>{t('actions.due', { when: dueSays(action.due) })}</SecondaryText>}
          {action.overdue && <Badge $variant="warning">{t('actions.overdue')}</Badge>}
          {action.state !== 'open' && <Badge $variant="neutral">{t(`actions.states.${action.state}`)}</Badge>}
          {action.moves > 0 && <SecondaryText>{t('actions.moved', { count: action.moves, first: dueSays(action.firstDue) })}</SecondaryText>}
          {action.about?.name && <SecondaryText>{t('actions.about', { name: action.about.name })}</SecondaryText>}
        </Line>
        {action.state === 'parked' && action.parked && (
          <SecondaryText>{t('actions.parkedUntil', { day: formatDay(action.parked.lookAgainOn), reason: action.parked.reason })}</SecondaryText>
        )}
        {action.passedUp?.to?.name && (
          <SecondaryText>
            {t('actions.passedTo', { to: action.passedUp.to.name, by: action.passedUp.by?.name || '' })}{' '}
            {action.passedUp.openedAt ? t('actions.openedOn', { when: formatDate(action.passedUp.openedAt, 'dateTime') }) : t('actions.notOpenedYet')}
          </SecondaryText>
        )}
      </Head>

      {open && (
        <div data-testid="action-detail">
          {action.notes?.length > 0 && (
            <Notes>
              {action.notes.map(note => (
                <li key={`${note.at}-${note.text}`}>
                  {note.text} <SecondaryText>{note.name}, {formatDate(note.at, 'dateTime')}</SecondaryText>
                </li>
              ))}
            </Notes>
          )}

          {form === null && (
            <ButtonGroup>
              <Button type="button" $variant="outline" $size="sm" disabled={busy} onClick={() => start('note', { text: '' })}>{t('actions.addNote')}</Button>
              {may && !closed && <Button type="button" $size="sm" disabled={busy} onClick={() => act('done', {})}>{t('actions.done')}</Button>}
              {may && !closed && <Button type="button" $variant="outline" $size="sm" disabled={busy} onClick={() => start('date', { date: action.due?.date || '', occasion: action.due?.occasion || '', reason: '' })}>{t('actions.changeDate')}</Button>}
              {may && action.state === 'open' && <Button type="button" $variant="outline" $size="sm" disabled={busy} onClick={() => start('park', { reason: '', lookAgainOn: '' })}>{t('actions.park')}</Button>}
              {!closed && (may || String(action.createdBy?.person) === String(me)) && <Button type="button" $variant="outline" $size="sm" disabled={busy} onClick={() => start('pass', { to: '', note: '' })}>{t('actions.passUp')}</Button>}
              {canManage && !closed && <Button type="button" $variant="outline" $size="sm" disabled={busy} onClick={() => start('owner', { owner: '' })}>{t('actions.giveTo')}</Button>}
              {may && !closed && <Button type="button" $variant="outline" $size="sm" disabled={busy} onClick={() => start('drop', { reason: '' })}>{t('actions.drop')}</Button>}
              {may && action.state !== 'open' && <Button type="button" $variant="outline" $size="sm" disabled={busy} onClick={() => act('reopen', {})}>{t('actions.reopen')}</Button>}
            </ButtonGroup>
          )}

          {form === 'note' && (
            <Block>
              <FormGroup><InputLabel>{t('actions.note')}</InputLabel><Input value={values.text} maxLength={1000} disabled={busy} onChange={event => set({ text: event.target.value })} /></FormGroup>
              <ButtonGroup>
                <Button type="button" $size="sm" disabled={busy || !values.text.trim()} onClick={() => act('note', { text: values.text })}>{t('actions.saveNote')}</Button>
                <Button type="button" $variant="outline" $size="sm" disabled={busy} onClick={() => setForm(null)}>{t('actions.cancel')}</Button>
              </ButtonGroup>
            </Block>
          )}

          {form === 'date' && (
            <Block>
              <FormGroup><InputLabel>{t('actions.dueDate')}</InputLabel><Input type="date" value={values.date} disabled={busy} onChange={event => set({ date: event.target.value, occasion: '' })} /></FormGroup>
              <FormGroup><InputLabel>{t('actions.orOccasion')}</InputLabel><Input value={values.occasion} maxLength={100} disabled={busy} onChange={event => set({ occasion: event.target.value, date: '' })} /></FormGroup>
              <FormGroup><InputLabel>{t('actions.whyMoved')}</InputLabel><Input value={values.reason} maxLength={300} disabled={busy} onChange={event => set({ reason: event.target.value })} /></FormGroup>
              <ButtonGroup>
                <Button type="button" $size="sm" disabled={busy} onClick={() => act('change', { due: { date: values.date || null, occasion: values.occasion || null }, reason: values.reason })}>{t('actions.saveDate')}</Button>
                <Button type="button" $variant="outline" $size="sm" disabled={busy} onClick={() => setForm(null)}>{t('actions.cancel')}</Button>
              </ButtonGroup>
            </Block>
          )}

          {form === 'park' && (
            <Block>
              <FormGroup><InputLabel>{t('actions.whyParked')}</InputLabel><Input value={values.reason} maxLength={300} disabled={busy} onChange={event => set({ reason: event.target.value })} /></FormGroup>
              <FormGroup><InputLabel>{t('actions.lookAgain')}</InputLabel><Input type="date" value={values.lookAgainOn} disabled={busy} onChange={event => set({ lookAgainOn: event.target.value })} /></FormGroup>
              <ButtonGroup>
                <Button type="button" $size="sm" disabled={busy || !values.reason.trim() || !values.lookAgainOn} onClick={() => act('park', values)}>{t('actions.park')}</Button>
                <Button type="button" $variant="outline" $size="sm" disabled={busy} onClick={() => setForm(null)}>{t('actions.cancel')}</Button>
              </ButtonGroup>
            </Block>
          )}

          {(form === 'pass' || form === 'owner') && (
            <Block>
              <FormGroup>
                <InputLabel>{form === 'pass' ? t('actions.passTo') : t('actions.newOwner')}</InputLabel>
                <Select value={form === 'pass' ? values.to : values.owner} disabled={busy} onChange={event => set(form === 'pass' ? { to: event.target.value } : { owner: event.target.value })}>
                  <option value="">{t('actions.pickPerson')}</option>
                  {people.filter(person => String(person._id) !== String(form === 'pass' ? me : action.owner?.person)).map(person => <option key={person._id} value={person._id}>{person.name}</option>)}
                </Select>
              </FormGroup>
              {form === 'pass' && <FormGroup><InputLabel>{t('actions.note')}</InputLabel><Input value={values.note} maxLength={1000} disabled={busy} onChange={event => set({ note: event.target.value })} /></FormGroup>}
              <ButtonGroup>
                {form === 'pass'
                  ? <Button type="button" $size="sm" disabled={busy || !values.to} onClick={() => act('passUp', { to: values.to, note: values.note })}>{t('actions.passUp')}</Button>
                  : <Button type="button" $size="sm" disabled={busy || !values.owner} onClick={() => act('change', { owner: values.owner })}>{t('actions.giveTo')}</Button>}
                <Button type="button" $variant="outline" $size="sm" disabled={busy} onClick={() => setForm(null)}>{t('actions.cancel')}</Button>
              </ButtonGroup>
            </Block>
          )}

          {form === 'drop' && (
            <Block>
              <FormGroup><InputLabel>{t('actions.whyDropped')}</InputLabel><Input value={values.reason} maxLength={300} disabled={busy} onChange={event => set({ reason: event.target.value })} /></FormGroup>
              <ButtonGroup>
                <Button type="button" $size="sm" disabled={busy || !values.reason.trim()} onClick={() => act('drop', { reason: values.reason })}>{t('actions.drop')}</Button>
                <Button type="button" $variant="outline" $size="sm" disabled={busy} onClick={() => setForm(null)}>{t('actions.cancel')}</Button>
              </ButtonGroup>
            </Block>
          )}
        </div>
      )}
    </Card>
  );
}

ActionCard.propTypes = {
  action: PropTypes.object.isRequired,
  // The id of the person signed in
  me: PropTypes.string,
  // They manage actions: anyone's can be changed, and given to someone else
  canManage: PropTypes.bool,
  // The people an action can be passed up or given to: [{ _id, name }]
  people: PropTypes.array.isRequired,
  // (action, step, body) => true when it went through
  onAct: PropTypes.func.isRequired
};

export default ActionCard;
