// client/src/components/app/PlantSettings/Calendar.js
// Plant Settings > Calendar: the plant's holidays and shutdowns for the year ahead. An entry
// is one day or a run of days, for the whole plant or for some crews or areas; a one-day
// holiday can come back every year. A day the calendar closes for a crew is a day that
// crew is not on, and its people were not due to work.

// 1. React and React hooks
import React, { useCallback, useEffect, useState } from 'react';

// 3. Third-party libraries
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { Plus, Edit3, Trash2, Save, X, CalendarDays } from 'lucide-react';

// 5. API and utilities
import { api } from '../../../utils/apiClient';
import { errorMessage } from '../../../i18n/errors';
import { formatDay } from '../../../i18n/format';

// 6. Custom hooks
import { useLocalName } from '../../../hooks';
import { useNotifications } from '../../../hooks/useNotifications';

// 7. Common components
import {
  DashboardSection, SectionTitle, Button, IconActionButton, SecondaryText,
  FormRow, FormGroup, InputLabel, TextInput, HelperText, FormActions, useConfirm
} from '../common';

const NAME_MAX_LENGTH = 80;
const NOTE_MAX_LENGTH = 300;

// ==================== STYLED COMPONENTS ====================

const Rows = styled.ul`
  margin: ${({ theme }) => `${theme.spacing[3]} 0`};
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

const What = styled.span`
  flex: 1;
  min-width: 0;
  overflow-wrap: anywhere;

  strong {
    display: block;
  }
`;

const FormCard = styled.form`
  display: grid;
  gap: ${({ theme }) => theme.spacing[3]};
  margin-top: ${({ theme }) => theme.spacing[3]};
  padding: ${({ theme }) => theme.spacing[3]};
  border: 1px solid ${({ theme }) => theme.colors.neutral.border.main};
  border-radius: ${({ theme }) => theme.borderRadius.base};
`;

const Choice = styled.fieldset`
  display: flex;
  flex-wrap: wrap;
  gap: ${({ theme }) => `${theme.spacing[2]} ${theme.spacing[4]}`};
  margin: 0;
  padding: 0;
  border: 0;

  legend {
    width: 100%;
    margin-bottom: ${({ theme }) => theme.spacing[1]};
  }

  label {
    display: inline-flex;
    align-items: center;
    gap: ${({ theme }) => theme.spacing[1]};
  }
`;

// ==================== COMPONENT ====================

const EMPTY = { id: null, name: '', kind: 'holiday', from: '', to: '', everyYear: false, forAll: true, crews: [], areas: [], note: '' };

/** An entry as the form holds it */
const asForm = entry => ({
  id: entry._id,
  name: entry.name,
  kind: entry.kind,
  from: entry.from,
  to: entry.to === entry.from ? '' : entry.to,
  everyYear: !!entry.everyYear,
  forAll: !entry.crews.length && !entry.areas.length,
  crews: entry.crews.map(crew => crew._id),
  areas: entry.areas.map(area => area._id),
  note: entry.note || ''
});

/** The form as the server takes it */
const asSent = form => ({
  name: form.name.trim(),
  kind: form.kind,
  from: form.from,
  to: form.to || form.from,
  everyYear: form.everyYear && !form.to,
  crews: form.forAll ? [] : form.crews,
  areas: form.forAll ? [] : form.areas,
  note: form.note.trim()
});

function Calendar() {
  const { t } = useTranslation('admin');
  const localName = useLocalName();
  const { showNotification } = useNotifications();
  const confirm = useConfirm();
  const [entries, setEntries] = useState([]);
  const [choices, setChoices] = useState({ crews: [], areas: [] });
  const [form, setForm] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const [calendar, who] = await Promise.all([api.calendar.getAll(), api.calendar.choices()]);
      setEntries(calendar.data?.entries || []);
      setChoices({ crews: who.data?.crews || [], areas: who.data?.areas || [] });
    } catch (err) {
      showNotification({ type: 'error', message: errorMessage(err, 'admin:calendar.loadFailed') });
    }
  }, [showNotification]);

  useEffect(() => { load(); }, [load]);

  const change = changes => setForm(prev => ({ ...prev, ...changes }));
  const toggle = (field, id) => change({ [field]: form[field].includes(id) ? form[field].filter(one => one !== id) : [...form[field], id] });

  const oneDay = form && (!form.to || form.to === form.from);
  const datesWrong = form && (!form.from || (form.to && form.to < form.from));
  const nobody = form && !form.forAll && !form.crews.length && !form.areas.length;
  const canSave = form && form.name.trim() && !datesWrong && !nobody && !busy;

  const save = async (event) => {
    event.preventDefault();
    if (!canSave) return;
    setBusy(true);
    try {
      if (form.id) await api.calendar.update(form.id, asSent(form));
      else await api.calendar.create(asSent(form));
      showNotification({ type: 'success', message: t('calendar.saved', { name: form.name.trim() }) });
      setForm(null);
      await load();
    } catch (err) {
      showNotification({ type: 'error', message: errorMessage(err, 'admin:calendar.saveFailed') });
    } finally {
      setBusy(false);
    }
  };

  const remove = async (entry) => {
    if (!(await confirm({ title: t('calendar.removeTitle'), message: entry.everyYear ? t('calendar.removeEveryYear') : t('calendar.removeMessage'), itemName: entry.name, confirmText: t('calendar.remove') }))) return;
    try {
      await api.calendar.delete(entry._id);
      showNotification({ type: 'success', message: t('calendar.removed', { name: entry.name }) });
      await load();
    } catch (err) {
      showNotification({ type: 'error', message: errorMessage(err, 'admin:calendar.saveFailed') });
    }
  };

  /** When an entry is, and who it is for, in a line */
  const says = (entry) => {
    const when = entry.starts === entry.ends
      ? formatDay(entry.starts, 'weekday')
      : t('calendar.fromTo', { from: formatDay(entry.starts, 'weekday'), to: formatDay(entry.ends, 'weekday') });
    const kind = entry.everyYear ? t('calendar.everyYearKind', { kind: t(`calendar.kinds.${entry.kind}`) }) : t(`calendar.kinds.${entry.kind}`);
    const who = [...entry.crews, ...entry.areas].map(one => localName(one, 'name')).join(', ') || t('calendar.wholePlant');
    return `${when} · ${kind} · ${who}`;
  };

  return (
    <DashboardSection data-testid="calendar">
      <SectionTitle><CalendarDays size={18} aria-hidden="true" /> {t('calendar.title')}</SectionTitle>
      <HelperText>{t('calendar.help')}</HelperText>

      {entries.length > 0 ? (
        <Rows>
          {entries.map(entry => (
            <Row key={`${entry._id}-${entry.starts}`}>
              <What>
                <strong>{localName(entry, 'name')}</strong>
                <SecondaryText>{says(entry)}{entry.note ? ` · ${entry.note}` : ''}</SecondaryText>
              </What>
              <IconActionButton type="button" onClick={() => setForm(asForm(entry))} title={t('calendar.edit', { name: entry.name })} aria-label={t('calendar.edit', { name: entry.name })}>
                <Edit3 size={15} />
              </IconActionButton>
              <IconActionButton type="button" $variant="danger" onClick={() => remove(entry)} title={t('calendar.removeNamed', { name: entry.name })} aria-label={t('calendar.removeNamed', { name: entry.name })}>
                <Trash2 size={15} />
              </IconActionButton>
            </Row>
          ))}
        </Rows>
      ) : (
        <SecondaryText as="p">{t('calendar.none')}</SecondaryText>
      )}

      {!form && (
        <Button type="button" $variant="ghost" $size="sm" onClick={() => setForm(EMPTY)} style={{ marginTop: 12 }}>
          <Plus size={14} aria-hidden="true" /> {t('calendar.add')}
        </Button>
      )}

      {form && (
        <FormCard onSubmit={save} aria-label={form.id ? t('calendar.edit', { name: form.name }) : t('calendar.add')}>
          <FormGroup>
            <InputLabel htmlFor="calendar-name">{t('calendar.name')}</InputLabel>
            <TextInput id="calendar-name" value={form.name} maxLength={NAME_MAX_LENGTH} onChange={e => change({ name: e.target.value })} autoFocus />
          </FormGroup>

          <Choice>
            <legend>{t('calendar.kind')}</legend>
            {['holiday', 'shutdown'].map(kind => (
              <label key={kind}>
                <input type="radio" name="calendar-kind" checked={form.kind === kind} onChange={() => change({ kind })} />
                {t(`calendar.kinds.${kind}`)}
              </label>
            ))}
          </Choice>

          <FormRow columns={2}>
            <FormGroup>
              <InputLabel htmlFor="calendar-from">{t('calendar.from')}</InputLabel>
              <TextInput id="calendar-from" type="date" value={form.from} onChange={e => change({ from: e.target.value })} />
            </FormGroup>
            <FormGroup>
              <InputLabel htmlFor="calendar-to">{t('calendar.to')}</InputLabel>
              <TextInput id="calendar-to" type="date" value={form.to} min={form.from} onChange={e => change({ to: e.target.value })} />
              <HelperText>{t('calendar.toHelp')}</HelperText>
            </FormGroup>
          </FormRow>

          {/* Only a single day can come back every year */}
          {oneDay && (
            <label htmlFor="calendar-every-year">
              <input id="calendar-every-year" type="checkbox" checked={form.everyYear} onChange={e => change({ everyYear: e.target.checked })} /> {t('calendar.everyYear')}
            </label>
          )}

          <Choice>
            <legend>{t('calendar.who')}</legend>
            <label>
              <input type="radio" name="calendar-who" checked={form.forAll} onChange={() => change({ forAll: true })} />
              {t('calendar.wholePlant')}
            </label>
            <label>
              <input type="radio" name="calendar-who" checked={!form.forAll} onChange={() => change({ forAll: false })} />
              {t('calendar.some')}
            </label>
          </Choice>

          {!form.forAll && (
            <>
              {choices.crews.length > 0 && (
                <Choice>
                  <legend>{t('calendar.crews')}</legend>
                  {choices.crews.map(crew => (
                    <label key={crew._id}>
                      <input type="checkbox" checked={form.crews.includes(crew._id)} onChange={() => toggle('crews', crew._id)} />
                      {localName(crew, 'name')}
                    </label>
                  ))}
                </Choice>
              )}
              {choices.areas.length > 0 && (
                <Choice>
                  <legend>{t('calendar.areas')}</legend>
                  {choices.areas.map(area => (
                    <label key={area._id}>
                      <input type="checkbox" checked={form.areas.includes(area._id)} onChange={() => toggle('areas', area._id)} />
                      {area.path || localName(area, 'name')}
                    </label>
                  ))}
                </Choice>
              )}
              {!choices.crews.length && !choices.areas.length && <HelperText>{t('calendar.nobodyToPick')}</HelperText>}
            </>
          )}

          <FormGroup>
            <InputLabel htmlFor="calendar-note">{t('calendar.note')}</InputLabel>
            <TextInput id="calendar-note" value={form.note} maxLength={NOTE_MAX_LENGTH} onChange={e => change({ note: e.target.value })} />
          </FormGroup>

          <FormActions align="flex-end">
            <Button type="button" $variant="outline" onClick={() => setForm(null)} disabled={busy}>
              <X size={16} aria-hidden="true" /> {t('calendar.cancel')}
            </Button>
            <Button type="submit" $variant="primary" disabled={!canSave}>
              <Save size={16} aria-hidden="true" /> {t('calendar.save')}
            </Button>
          </FormActions>
        </FormCard>
      )}
    </DashboardSection>
  );
}

export default Calendar;
