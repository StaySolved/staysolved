// client/src/components/app/Checks/CorrectAnswer.js
// A wrong answer on a check that is done (the server's services/checkService.js, correct):
// the question, the right answer and why. The answer it replaces stays on the check, and the
// corrections are listed under its answers.

// 1. React and React hooks
import React, { useState } from 'react';

// 3. Third-party libraries
import PropTypes from 'prop-types';
import { useTranslation } from 'react-i18next';

// 5. API and utilities
import { api } from '../../../utils/apiClient';
import { errorMessage } from '../../../i18n/errors';
import { formatDate } from '../../../i18n/format';

// 6. Custom hooks
import { useNotifications } from '../../../hooks/useNotifications';

// 7. Common components
import { AnswerInputs, Button, ButtonGroup, FormGroup, Input, InputLabel, SecondaryText, Select } from '../common';

/** The corrections a check had, each with the answer it replaced */
export function Corrections({ check }) {
  const { t } = useTranslation('issues');
  if (!(check.corrections || []).length) return null;
  return (
    <ul data-testid="corrections">
      {check.corrections.map((one, index) => (
        <li key={index}>
          {t('checks.corrected', { name: one.name, was: one.was || t('checks.nothing'), now: one.now, reason: one.reason })}{' '}
          <SecondaryText>{t('checks.correctedBy', { name: one.by?.name || '', when: formatDate(one.at, 'dateTime') })}</SecondaryText>
        </li>
      ))}
    </ul>
  );
}

Corrections.propTypes = { check: PropTypes.object.isRequired };

function CorrectAnswer({ check, onDone }) {
  const { t } = useTranslation('issues');
  const { showNotification } = useNotifications();
  const [open, setOpen] = useState(false);
  const [field, setField] = useState('');
  const [value, setValue] = useState({});
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const asked = (check.asked || []).filter(one => !one.retired);
  const picked = asked.find(one => one.key === field);

  const save = async () => {
    setBusy(true);
    try {
      const res = await api.checks.correct(check._id, { field, value: value[field], reason: reason.trim() });
      showNotification({ type: 'success', message: t('checks.correctedSaved') });
      setOpen(false);
      setField('');
      setValue({});
      setReason('');
      onDone(res?.data);
    } catch (error) {
      showNotification({ type: 'error', message: errorMessage(error, 'issues:checks.failed_save') });
    } finally {
      setBusy(false);
    }
  };

  if (!open) return <Button type="button" $variant="ghost" $size="sm" onClick={() => setOpen(true)}>{t('checks.correct')}</Button>;
  return (
    <div data-testid="correct-answer">
      <FormGroup>
        <InputLabel htmlFor={`correct-field-${check._id}`}>{t('checks.correctWhich')}</InputLabel>
        <Select id={`correct-field-${check._id}`} value={field} disabled={busy} onChange={e => { setField(e.target.value); setValue({}); }}>
          <option value="">{t('checks.pickQuestion')}</option>
          {asked.map(one => <option key={one.key} value={one.key}>{one.name}</option>)}
        </Select>
      </FormGroup>
      {picked && <AnswerInputs fields={[{ ...picked, required: false }]} values={value} onChange={(key, now) => setValue({ [key]: now })} columns={1} disabled={busy} />}
      <FormGroup>
        <InputLabel htmlFor={`correct-reason-${check._id}`}>{t('checks.correctWhy')}</InputLabel>
        <Input id={`correct-reason-${check._id}`} value={reason} maxLength={300} disabled={busy} onChange={e => setReason(e.target.value)} />
      </FormGroup>
      <ButtonGroup>
        <Button type="button" $size="sm" disabled={busy || !picked || value[field] === undefined || value[field] === '' || !reason.trim()} onClick={save}>{t('checks.correctSave')}</Button>
        <Button type="button" $variant="ghost" $size="sm" disabled={busy} onClick={() => setOpen(false)}>{t('checks.close')}</Button>
      </ButtonGroup>
    </div>
  );
}

CorrectAnswer.propTypes = {
  check: PropTypes.object.isRequired,
  // Given the check as the server holds it after the correction
  onDone: PropTypes.func.isRequired
};

export default CorrectAnswer;
