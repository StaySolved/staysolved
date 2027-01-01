// client/src/components/app/ShiftHandoverNote.js
// The notes a shift leaves for the next one, on the Shift Report (the
// server's services/handoverService.js): the whole plant's, and one for an area, a line or a
// trade. Whoever may write the handover writes them; everyone who sees the report reads
// them, the person's own areas, lines and trades first, and says "Got it". A note keeps the
// versions it replaced.

// 1. React and React hooks
import React, { useCallback, useEffect, useState } from 'react';

// 3. Third-party libraries
import PropTypes from 'prop-types';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';

// 4. Icons
import { Save, Printer, Check } from 'lucide-react';

// 5. API and utilities
import { api } from '../../utils/apiClient';
import { errorMessage } from '../../i18n/errors';
import { formatDate } from '../../i18n/format';

// 6. Custom hooks
import { usePlantSettings } from './context/PlantSettingsContext';
import { useLocalName } from '../../hooks/useLocalNames';

// 8. Components
import { Button, DashboardSection, ErrorMessage, SectionTitle, SecondaryText, Select, TextArea } from './common';

const NOTE_MAX_LENGTH = 2000;
const PLANT = { kind: 'plant', item: null, name: '' };
// What a note other than the whole plant's can be for, in the order the picker lists them
const KINDS = ['area', 'line', 'trade'];

const Actions = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[3]};
  margin-top: ${({ theme }) => theme.spacing[2]};
`;

const Note = styled.div`
  padding: ${({ theme }) => `${theme.spacing[3]} 0`};
  border-top: 1px solid ${({ theme }) => theme.colors.neutral.border.light};

  &:first-of-type {
    border-top: none;
  }
`;

const NoteTitle = styled.h3`
  margin: 0 0 ${({ theme }) => theme.spacing[2]};
  font-size: ${({ theme }) => theme.typography.fontSizes.base};
`;

const Earlier = styled.ul`
  margin: ${({ theme }) => `${theme.spacing[2]} 0 0`};
  padding-left: ${({ theme }) => theme.spacing[5]};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  white-space: pre-wrap;
`;

const keyOf = about => `${about.kind}:${about.item || ''}`;

/** One note: written where the person may, read by everyone, with its history and its readers */
function HandoverCard({ date, shift, title, note, canWrite, onSaved }) {
  const { t } = useTranslation('reports');
  const { demoLocked } = usePlantSettings();
  const [text, setText] = useState(note.note || '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [showEarlier, setShowEarlier] = useState(false);
  useEffect(() => { setText(note.note || ''); }, [note.note]);
  const writes = !demoLocked && canWrite;

  const run = async (call) => {
    setBusy(true);
    setError('');
    try {
      const res = await call();
      onSaved(res.data?.handover);
    } catch (err) {
      setError(errorMessage(err, 'reports:handover.saveFailed'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Note data-handover={keyOf(note.about)}>
      <NoteTitle>{title}</NoteTitle>
      {error && <ErrorMessage>{error}</ErrorMessage>}
      <TextArea
        aria-label={title}
        value={text}
        maxLength={NOTE_MAX_LENGTH}
        rows={3}
        placeholder={t('handover.placeholder')}
        onChange={e => setText(e.target.value)}
        readOnly={!writes}
      />
      <Actions>
        {writes && (
          <Button type="button" $variant="primary" $size="sm" onClick={() => run(() => api.shiftHandover.save({ date, shift, note: text, ...(note.about.kind !== 'plant' && { about: { kind: note.about.kind, item: note.about.item } }) }))} disabled={busy || text === (note.note || '')}>
            <Save size={16} aria-hidden="true" /> {t('handover.save')}
          </Button>
        )}
        {note._id && note.note && !note.readByMe && (
          <Button type="button" $variant="outline" $size="sm" onClick={() => run(() => api.shiftHandover.read(note._id))} disabled={busy}>
            <Check size={16} aria-hidden="true" /> {t('handover.gotIt')}
          </Button>
        )}
        {note.writtenBy && note.updatedAt && (
          <SecondaryText>{t('handover.writtenBy', { name: note.writtenBy, when: formatDate(note.updatedAt, 'dateTime') })}</SecondaryText>
        )}
      </Actions>
      {note.readBy?.length > 0 && (
        <SecondaryText as="p" data-read-by>{t('handover.readBy', { names: note.readBy.map(one => one.name).join(', ') })}</SecondaryText>
      )}
      {note.history?.length > 0 && (
        <>
          <Button type="button" $variant="ghost" $size="sm" onClick={() => setShowEarlier(prev => !prev)}>
            {t(showEarlier ? 'handover.hideEarlier' : 'handover.showEarlier', { count: note.history.length })}
          </Button>
          {showEarlier && (
            <Earlier data-earlier>
              {[...note.history].reverse().map((one, index) => (
                <li key={index}>{one.note} ({t('handover.writtenBy', { name: one.by || '', when: formatDate(one.at, 'dateTime') })})</li>
              ))}
            </Earlier>
          )}
        </>
      )}
    </Note>
  );
}

HandoverCard.propTypes = {
  date: PropTypes.string.isRequired,
  shift: PropTypes.string.isRequired,
  title: PropTypes.string.isRequired,
  note: PropTypes.object.isRequired,
  canWrite: PropTypes.bool,
  onSaved: PropTypes.func.isRequired
};

function ShiftHandoverNote({ date, shift, shiftName, canWrite = false }) {
  const { t } = useTranslation('reports');
  const { demoLocked } = usePlantSettings();
  const localName = useLocalName();
  const [notes, setNotes] = useState([]);
  const [error, setError] = useState('');
  // What a new note can be for (whoever may write the handover)
  const [choices, setChoices] = useState(null);
  const [adding, setAdding] = useState('');

  useEffect(() => {
    let cancelled = false;
    api.shiftHandover.get({ date, shift })
      .then((res) => { if (!cancelled) { setNotes(res.data?.notes || []); setError(''); } })
      .catch((err) => { if (!cancelled) setError(errorMessage(err, 'reports:handover.loadFailed')); });
    return () => { cancelled = true; };
  }, [date, shift]);
  useEffect(() => {
    if (!canWrite || demoLocked) return;
    api.shiftHandover.choices().then(res => setChoices(res.data || null)).catch(() => setChoices(null));
  }, [canWrite, demoLocked]);

  // A note saved or read comes back as the server holds it
  const saved = useCallback((note) => {
    if (!note) return;
    setNotes(prev => [...prev.filter(one => keyOf(one.about) !== keyOf(note.about)), note]
      .sort((a, b) => (a.about.kind === 'plant' ? -1 : b.about.kind === 'plant' ? 1 : 0)));
  }, []);

  // The whole plant's note is always there to write or read; the others where one was written, or is being added
  const plant = notes.find(one => one.about.kind === 'plant') || { about: PLANT, note: '' };
  const others = notes.filter(one => one.about.kind !== 'plant');
  const pick = adding ? (() => { const [kind, item] = adding.split(':'); const list = choices?.[`${kind}s`] || []; const found = list.find(one => one._id === item); return found && { about: { kind, item, name: found.name, names: found.names }, note: '' }; })() : null;
  const titleOf = note => t('handover.titleFor', { name: localName({ name: note.about.name, names: note.about.names }, 'name'), shift: shiftName });
  const taken = new Set(others.map(one => keyOf(one.about)));

  return (
    <DashboardSection data-testid="handover">
      <SectionTitle>{t('handover.heading', { shift: shiftName })}</SectionTitle>
      {error && <ErrorMessage>{error}</ErrorMessage>}
      {/* The first-use tour rings the whole plant's note */}
      <div data-tour="handover">
        <HandoverCard date={date} shift={shift} title={t('handover.title', { shift: shiftName })} note={plant} canWrite={canWrite} onSaved={saved} />
      </div>
      {others.map(note => <HandoverCard key={keyOf(note.about)} date={date} shift={shift} title={titleOf(note)} note={note} canWrite={canWrite} onSaved={(one) => { saved(one); }} />)}
      {pick && !taken.has(keyOf(pick.about)) && (
        <HandoverCard date={date} shift={shift} title={titleOf(pick)} note={pick} canWrite={canWrite} onSaved={(one) => { saved(one); setAdding(''); }} />
      )}
      <Actions>
        {choices && !demoLocked && canWrite && (
          <Select aria-label={t('handover.addFor')} value="" onChange={e => setAdding(e.target.value)} data-testid="handover-add">
            <option value="">{t('handover.addFor')}</option>
            {KINDS.map(kind => (choices[`${kind}s`] || []).length > 0 && (
              <optgroup key={kind} label={t(`handover.kinds.${kind}`)}>
                {choices[`${kind}s`].filter(one => !taken.has(`${kind}:${one._id}`)).map(one => <option key={one._id} value={`${kind}:${one._id}`}>{localName(one, 'name')}</option>)}
              </optgroup>
            ))}
          </Select>
        )}
        <Button type="button" $variant="outline" $size="sm" onClick={() => window.print()}>
          <Printer size={16} aria-hidden="true" /> {t('handover.print')}
        </Button>
      </Actions>
    </DashboardSection>
  );
}

ShiftHandoverNote.propTypes = {
  // Whether the person's role lets them write the notes (everyone who sees the report reads them)
  canWrite: PropTypes.bool,
  date: PropTypes.string.isRequired,
  shift: PropTypes.string.isRequired,
  shiftName: PropTypes.string.isRequired
};

export default ShiftHandoverNote;
