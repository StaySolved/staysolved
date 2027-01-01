// client/src/components/app/ShiftAbsences.js
// Who is absent, on the Shift Report of one shift on one date: one tick a supervisor sets on
// a person for the shift, or from a time in it. With HR on, it also says what kind of absence
// it was (the plant's list), and becomes leave of the plant's type for that kind. Everyone who sees the report reads who is absent;
// whoever may mark people absent sees the people due on the shift and ticks.

// 1. React and React hooks
import React, { useCallback, useEffect, useState } from 'react';

// 3. Third-party libraries
import PropTypes from 'prop-types';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { UserX } from 'lucide-react';

// 5. API and utilities
import { api } from '../../utils/apiClient';
import { errorMessage } from '../../i18n/errors';
import { formatDate } from '../../i18n/format';

// 6. Custom hooks
import { useLocalName } from '../../hooks';
import { useNotifications } from '../../hooks/useNotifications';
import { useList } from '../../hooks/useList';
import { usePlantSettings } from './context/PlantSettingsContext';

// 8. Components
import { Button, DashboardSection, SectionTitle, SecondaryText, Select, TextInput } from './common';

const People = styled.ul`
  margin: ${({ theme }) => `${theme.spacing[2]} 0 0`};
  padding: 0;
  list-style: none;
`;

const Person = styled.li`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[3]};
  padding: ${({ theme }) => `${theme.spacing[1]} 0`};

  label {
    display: inline-flex;
    align-items: center;
    gap: ${({ theme }) => theme.spacing[2]};
    min-width: 200px;
  }

  input[type='time'] {
    width: auto;
  }
`;

/** A moment as the plant's time of day, for a time field: "10:30" */
const timeOf = (when, timezone) => new Date(when).toLocaleTimeString('en-GB', { timeZone: timezone, hour: '2-digit', minute: '2-digit' });

function ShiftAbsences({ date, shift, canMark = false }) {
  const { t } = useTranslation('reports');
  const localName = useLocalName();
  const { timezone, demoLocked, isModuleOn } = usePlantSettings();
  // With HR on, a tick says what kind of absence it was, and becomes leave of the plant's type for it
  const hrOn = isModuleOn('hr');
  const kinds = useList('absence_kinds');
  const { showNotification } = useNotifications();
  const [state, setState] = useState({ people: [], absent: [], loaded: false });
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setOpen(false);
    api.absences.get({ date, shift })
      .then((res) => { if (!cancelled) setState({ people: res.data?.people || [], absent: res.data?.absent || [], loaded: true }); })
      .catch(() => { if (!cancelled) setState({ people: [], absent: [], loaded: true }); });
    return () => { cancelled = true; };
  }, [date, shift]);

  const mark = useCallback(async (person, absent, from = '', kind) => {
    try {
      const res = await api.absences.mark({ date, shift, person: person._id, absent, from, kind });
      setState({ people: res.data?.people || [], absent: res.data?.absent || [], loaded: true });
    } catch (err) {
      showNotification({ type: 'error', message: errorMessage(err, 'reports:absent.failed') });
    }
  }, [date, shift, showNotification]);

  const marks = canMark && !demoLocked && state.people.length > 0;
  // Nothing to say and nobody to tick: the report shows nothing here
  if (!state.loaded || (!state.absent.length && !marks)) return null;

  const said = person => (person.from ? t('absent.from', { name: person.name, time: formatDate(person.from, 'time') }) : person.name);

  return (
    <DashboardSection data-testid="shift-absences">
      <SectionTitle><UserX size={18} aria-hidden="true" /> {t('absent.title')}</SectionTitle>
      <SecondaryText as="p">
        {state.absent.length ? state.absent.map(said).join(', ') : t('absent.nobody')}
      </SecondaryText>
      {marks && (
        <>
          <Button type="button" $variant="outline" $size="sm" onClick={() => setOpen(value => !value)} aria-expanded={open}>
            {open ? t('absent.done') : t('absent.mark')}
          </Button>
          {open && (
            <People>
              {state.people.map(person => (
                <Person key={person._id}>
                  <label htmlFor={`absent-${person._id}`}>
                    <input
                      id={`absent-${person._id}`}
                      type="checkbox"
                      checked={Boolean(person.absent)}
                      onChange={e => mark(person, e.target.checked)}
                    />
                    {person.name}{person.crew ? ` · ${localName(person.crew, 'name')}` : ''}
                  </label>
                  {/* From a time in the shift; empty: for the whole of it */}
                  {person.absent && (
                    <label htmlFor={`absent-from-${person._id}`}>
                      {t('absent.fromTime')}
                      <TextInput
                        id={`absent-from-${person._id}`}
                        type="time"
                        value={person.absent.from ? timeOf(person.absent.from, timezone) : ''}
                        onChange={e => mark(person, true, e.target.value, person.absent.kind)}
                      />
                    </label>
                  )}
                  {person.absent && hrOn && (
                    <label htmlFor={`absent-kind-${person._id}`}>
                      {t('absent.kind')}
                      <Select id={`absent-kind-${person._id}`} value={person.absent.kind || ''} onChange={e => mark(person, true, person.absent.from ? timeOf(person.absent.from, timezone) : '', e.target.value)}>
                        <option value="">{t('absent.kindNone')}</option>
                        {kinds.entries.map(entry => <option key={entry.key} value={entry.key}>{kinds.nameOf(entry.key)}</option>)}
                      </Select>
                    </label>
                  )}
                </Person>
              ))}
            </People>
          )}
          <SecondaryText as="p">{t('absent.help')}</SecondaryText>
        </>
      )}
    </DashboardSection>
  );
}

ShiftAbsences.propTypes = {
  // The day the shift started, and the shift's key
  date: PropTypes.string.isRequired,
  shift: PropTypes.string.isRequired,
  // Whether the person's role lets them mark people absent (everyone who sees the report reads who is)
  canMark: PropTypes.bool
};

export default ShiftAbsences;
