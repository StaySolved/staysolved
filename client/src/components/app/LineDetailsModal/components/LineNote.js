// client/src/components/app/LineDetailsModal/components/LineNote.js
// A note on the line with no problem behind it (the server's services/thingNoteService.js):
// a contractor's visit, a setting changed by hand. It goes on the line's timeline.

// 1. React and React hooks
import React, { useState } from 'react';

// 3. Third-party libraries
import PropTypes from 'prop-types';
import { useTranslation } from 'react-i18next';
import { StickyNote } from 'lucide-react';

// 5. API and utilities
import { api } from '../../../../utils/apiClient';
import { errorMessage } from '../../../../i18n/errors';

// 6. Custom hooks
import { usePlantTerms } from '../../../../hooks';

// 7. Common components
import { ActionButton, Button, ButtonGroup, ErrorMessage, FormGroup, InputLabel, TextArea } from '../../common';
import { ButtonIcon } from './ButtonIcon';

const MAX = 1000;

export function LineNote({ line, onAdded }) {
  const { t } = useTranslation('issues');
  const terms = usePlantTerms();
  const [open, setOpen] = useState(false);
  const [words, setWords] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const add = async () => {
    setBusy(true);
    setError('');
    try {
      await api.thingNotes.add(line._id, words.trim());
      setWords('');
      setOpen(false);
      onAdded(t('lineNote.added', { line: terms.lower.line }));
    } catch (err) {
      setError(errorMessage(err, 'issues:lineNote.failed'));
    } finally {
      setBusy(false);
    }
  };

  if (!open) {
    return (
      <ActionButton onClick={() => setOpen(true)} data-testid="line-note-open">
        <ButtonIcon><StickyNote size={14} /></ButtonIcon>
        {t('lineNote.open', { line: terms.lower.line })}
      </ActionButton>
    );
  }
  return (
    <div data-testid="line-note">
      {error && <ErrorMessage>{error}</ErrorMessage>}
      <FormGroup>
        <InputLabel htmlFor={`line-note-${line._id}`}>{t('lineNote.label')}</InputLabel>
        <TextArea id={`line-note-${line._id}`} rows={3} maxLength={MAX} value={words} disabled={busy} placeholder={t('lineNote.placeholder')} onChange={event => setWords(event.target.value)} />
      </FormGroup>
      <ButtonGroup>
        <Button $variant="secondary" disabled={busy} onClick={() => { setOpen(false); setWords(''); }}>{t('common:actions.cancel')}</Button>
        <Button disabled={busy || !words.trim()} onClick={add}>{t('lineNote.add')}</Button>
      </ButtonGroup>
    </div>
  );
}

LineNote.propTypes = {
  line: PropTypes.shape({ _id: PropTypes.string.isRequired }).isRequired,
  // Told what to say once the note is kept
  onAdded: PropTypes.func.isRequired
};

export default LineNote;
