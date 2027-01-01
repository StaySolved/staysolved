// client/src/components/app/Actions/NewAction.js
// Add an action (the server's services/actionService.js): what is to be done, a day or an
// occasion, and, for someone who may give one to another, its owner. On the Actions page it
// stands alone; on a record (a problem-solving record) it hangs the action on that record.
// ACTION_STEPS is each step on an action and the call it makes, for ActionCard's onAct.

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
import { Button, DashboardSection, FormGroup, Input, InputLabel, Select } from '../common';

const NEW = { what: '', date: '', occasion: '', owner: '', note: '' };

/** The steps of an action and the call each makes */
export const ACTION_STEPS = {
  open: (id) => api.actions.get(id),
  note: (id, body) => api.actions.note(id, body),
  done: (id, body) => api.actions.done(id, body),
  change: (id, body) => api.actions.change(id, body),
  park: (id, body) => api.actions.park(id, body),
  passUp: (id, body) => api.actions.passUp(id, body),
  drop: (id, body) => api.actions.drop(id, body),
  reopen: (id) => api.actions.reopen(id)
};

function NewAction({ about = null, canManage = false, people = [], me = null, onAdded }) {
  const { t } = useTranslation('issues');
  const { showNotification } = useNotifications();
  const [form, setForm] = useState(NEW);
  const [saving, setSaving] = useState(false);

  const add = async (event) => {
    event.preventDefault();
    if (!form.what.trim()) return;
    setSaving(true);
    try {
      await api.actions.create({
        what: form.what.trim(),
        due: { date: form.date || null, occasion: form.date ? null : form.occasion.trim() || null },
        ...(form.owner && { owner: form.owner }),
        ...(form.note.trim() && { note: form.note.trim() }),
        ...(about && { about })
      });
      setForm(NEW);
      showNotification({ type: 'success', message: t('actions.added') });
      await onAdded();
    } catch (error) {
      showNotification({ type: 'error', message: errorMessage(error, 'issues:actions.failed') });
    } finally {
      setSaving(false);
    }
  };

  return (
    <DashboardSection as="form" onSubmit={add} data-testid="new-action">
      <FormGroup>
        <InputLabel>{t('actions.what')}</InputLabel>
        <Input value={form.what} maxLength={500} disabled={saving} onChange={event => setForm(prev => ({ ...prev, what: event.target.value }))} />
      </FormGroup>
      <FormGroup>
        <InputLabel>{t('actions.dueDate')}</InputLabel>
        <Input type="date" value={form.date} disabled={saving} onChange={event => setForm(prev => ({ ...prev, date: event.target.value, occasion: '' }))} />
      </FormGroup>
      <FormGroup>
        <InputLabel>{t('actions.orOccasion')}</InputLabel>
        <Input value={form.occasion} maxLength={100} disabled={saving} onChange={event => setForm(prev => ({ ...prev, occasion: event.target.value, date: '' }))} />
      </FormGroup>
      {canManage && (
        <FormGroup>
          <InputLabel>{t('actions.owner')}</InputLabel>
          <Select value={form.owner} disabled={saving} onChange={event => setForm(prev => ({ ...prev, owner: event.target.value }))}>
            <option value="">{t('actions.ownerMe')}</option>
            {people.filter(person => String(person._id) !== String(me)).map(person => <option key={person._id} value={person._id}>{person.name}</option>)}
          </Select>
        </FormGroup>
      )}
      <Button type="submit" disabled={saving || !form.what.trim()}>{t('actions.add')}</Button>
    </DashboardSection>
  );
}

NewAction.propTypes = {
  // What the action hangs on: { kind, item }
  about: PropTypes.object,
  canManage: PropTypes.bool,
  people: PropTypes.array,
  me: PropTypes.string,
  onAdded: PropTypes.func.isRequired
};

export default NewAction;
