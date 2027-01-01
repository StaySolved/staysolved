// client/src/components/app/LineDetailsModal/components/OffIt.js
// "I'm off it", on an issue the person is working on: hand the job to a named person, or
// leave it (with nobody left on it, it goes back to waiting), with a note on where it stands.

// 1. React and React hooks
import React, { useEffect, useState } from 'react';

// 3. Third-party libraries
import PropTypes from 'prop-types';
import { useTranslation } from 'react-i18next';

// 5. API and utilities
import { api } from '../../../../utils/apiClient';

// 7. Common components
import { Button, ButtonGroup, FormGroup, Input, InputLabel, Select } from '../../common';

function OffIt({ issue, me, onLeave, onCancel }) {
  const { t } = useTranslation('issues');
  const [people, setPeople] = useState([]);
  const [to, setTo] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    api.forms.people()
      .then((res) => { if (!cancelled) setPeople((res?.data?.people || []).filter(person => String(person._id) !== String(me))); })
      .catch(() => { if (!cancelled) setPeople([]); });
    return () => { cancelled = true; };
  }, [me]);

  const leave = async () => {
    setBusy(true);
    const done = await onLeave(issue, { ...(to && { to }), ...(note.trim() && { note: note.trim() }) });
    if (!done) setBusy(false);
  };

  return (
    <div data-testid="off-it">
      <FormGroup>
        <InputLabel>{t('offIt.handTo')}</InputLabel>
        <Select value={to} disabled={busy} onChange={event => setTo(event.target.value)}>
          <option value="">{t('offIt.nobody')}</option>
          {people.map(person => <option key={person._id} value={person._id}>{person.name}</option>)}
        </Select>
      </FormGroup>
      <FormGroup>
        <InputLabel>{t('offIt.note')}</InputLabel>
        <Input value={note} maxLength={300} disabled={busy} onChange={event => setNote(event.target.value)} />
      </FormGroup>
      <ButtonGroup>
        <Button type="button" $size="sm" disabled={busy} onClick={leave}>{to ? t('offIt.hand') : t('offIt.leave')}</Button>
        <Button type="button" $variant="outline" $size="sm" disabled={busy} onClick={onCancel}>{t('offIt.cancel')}</Button>
      </ButtonGroup>
    </div>
  );
}

OffIt.propTypes = {
  issue: PropTypes.object.isRequired,
  // The id of the person leaving, left out of the people it can be handed to
  me: PropTypes.string,
  // (issue, { to?, note? }) => true when it went through
  onLeave: PropTypes.func.isRequired,
  onCancel: PropTypes.func.isRequired
};

export default OffIt;
