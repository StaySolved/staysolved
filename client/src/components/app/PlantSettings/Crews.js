// client/src/components/app/PlantSettings/Crews.js
// Plant Settings > Crews: the plant's crews and what each works. A crew is always on one
// shift, or follows a pattern: a repeating run of days counted from a start date, each on
// one of the plant's shifts or off (four on and four off; days this week, nights the next).
// The board, the reports and an issue's stamp say which crew the patterns put on; nothing
// here is a roster of who came in.

// 1. React and React hooks
import React, { useCallback, useEffect, useState } from 'react';

// 3. Third-party libraries
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { Plus, Edit3, Trash2, Save, X, Users } from 'lucide-react';

// 5. API and utilities
import { api } from '../../../utils/apiClient';
import { errorMessage } from '../../../i18n/errors';
import { plantToday, formatDay } from '../../../i18n/format';
import { crewSays, crewWorksOn, dayAfter } from '../../../utils/crews';

// 6. Custom hooks
import { usePlantSettings, useLocalName } from '../../../hooks';
import { useNotifications } from '../../../hooks/useNotifications';

// 7. Common components
import {
  DashboardSection, SectionTitle, Button, IconActionButton, SecondaryText,
  FormGroup, InputLabel, TextInput, Select, HelperText, FormActions, useConfirm
} from '../common';

// 10. Local constants/config
import { SHIFTS } from '../../../constants/facility';

const NAME_MAX_LENGTH = 50;
const MAX_PATTERN_DAYS = 56;
// How far ahead the form shows what a pattern gives
const PREVIEW_DAYS = 14;
const OFF = '';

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
  gap: ${({ theme }) => theme.spacing[4]};
  margin: 0;
  padding: 0;
  border: 0;

  label {
    display: inline-flex;
    align-items: center;
    gap: ${({ theme }) => theme.spacing[1]};
  }
`;

const Days = styled.div`
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(120px, 1fr));
  gap: ${({ theme }) => theme.spacing[2]};

  label {
    display: grid;
    gap: 2px;
    font-size: ${({ theme }) => theme.typography.fontSizes.sm};
    color: ${({ theme }) => theme.colors.neutral.text.secondary};
  }
`;

const Preview = styled.ol`
  display: flex;
  flex-wrap: wrap;
  gap: ${({ theme }) => theme.spacing[2]};
  margin: 0;
  padding: 0;
  list-style: none;
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};

  li {
    padding: ${({ theme }) => `2px ${theme.spacing[2]}`};
    border: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
    border-radius: ${({ theme }) => theme.borderRadius.base};
  }
`;

// ==================== COMPONENT ====================

const EMPTY = { id: null, name: '', works: 'shift', shift: '', startsOn: '', days: [] };

/** A crew as the form holds it */
const asForm = crew => ({
  id: crew._id,
  name: crew.name,
  works: crew.pattern?.days?.length ? 'pattern' : 'shift',
  shift: crew.shift || '',
  startsOn: crew.pattern?.startsOn || '',
  days: (crew.pattern?.days || []).map(key => key || OFF)
});

/** The form as the server takes it: one shift, or a pattern, never both */
const asSent = form => ({
  name: form.name.trim(),
  ...(form.works === 'pattern'
    ? { pattern: { startsOn: form.startsOn, days: form.days.map(key => key || null) } }
    : { shift: form.shift || null })
});

function Crews() {
  const { t } = useTranslation('admin');
  // Read again when the plant's shifts change: a crew's days are each on one of them
  const { shifts } = usePlantSettings();
  const localName = useLocalName();
  const { showNotification } = useNotifications();
  const confirm = useConfirm();
  const [crews, setCrews] = useState([]);
  const [form, setForm] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await api.crews.getAll();
      setCrews(res.data?.crews || []);
    } catch (err) {
      showNotification({ type: 'error', message: errorMessage(err, 'admin:crews.loadFailed') });
    }
  }, [showNotification]);

  useEffect(() => { load(); }, [load]);

  const change = changes => setForm(prev => ({ ...prev, ...changes }));
  // A pattern starts today with one week, each day on the plant's first shift, to be changed
  const startPattern = () => change({
    works: 'pattern',
    startsOn: form.startsOn || plantToday(),
    days: form.days.length ? form.days : Array(7).fill(shifts[0]?.key || OFF)
  });
  const setDay = (index, key) => change({ days: form.days.map((day, i) => (i === index ? key : day)) });

  const patternWrong = form?.works === 'pattern' && (!form.startsOn || !form.days.some(Boolean));
  const canSave = form && form.name.trim() && !patternWrong && !busy;

  const save = async (event) => {
    event.preventDefault();
    if (!canSave) return;
    setBusy(true);
    try {
      if (form.id) await api.crews.update(form.id, asSent(form));
      else await api.crews.create(asSent(form));
      showNotification({ type: 'success', message: t('crews.saved', { name: form.name.trim() }) });
      setForm(null);
      await load();
    } catch (err) {
      showNotification({ type: 'error', message: errorMessage(err, 'admin:crews.saveFailed') });
    } finally {
      setBusy(false);
    }
  };

  const remove = async (crew) => {
    if (!(await confirm({ title: t('crews.removeTitle'), message: t('crews.removeMessage'), itemName: crew.name, confirmText: t('crews.remove') }))) return;
    try {
      await api.crews.delete(crew._id);
      showNotification({ type: 'success', message: t('crews.removed', { name: crew.name }) });
      await load();
    } catch (err) {
      showNotification({ type: 'error', message: errorMessage(err, 'admin:crews.saveFailed') });
    }
  };

  // What the form's crew works on each of the days ahead, as it stands
  const preview = form?.works === 'pattern' && !patternWrong
    ? Array.from({ length: PREVIEW_DAYS }, (_, i) => dayAfter(plantToday(), i)).map(day => ({ day, key: crewWorksOn(asSent(form), day) }))
    : [];

  return (
    <DashboardSection data-testid="crews">
      <SectionTitle><Users size={18} aria-hidden="true" /> {t('crews.title')}</SectionTitle>
      <HelperText>{t('crews.help')}</HelperText>

      {crews.length > 0 && (
        <Rows>
          {crews.map(crew => (
            <Row key={crew._id}>
              <What>
                <strong>{localName(crew, 'name')}</strong>
                <SecondaryText>{crewSays(crew, t)} · {t('crews.people', { count: crew.people || 0 })}</SecondaryText>
              </What>
              <IconActionButton type="button" onClick={() => setForm(asForm(crew))} title={t('crews.edit', { name: crew.name })} aria-label={t('crews.edit', { name: crew.name })}>
                <Edit3 size={15} />
              </IconActionButton>
              <IconActionButton type="button" $variant="danger" onClick={() => remove(crew)} title={t('crews.removeNamed', { name: crew.name })} aria-label={t('crews.removeNamed', { name: crew.name })}>
                <Trash2 size={15} />
              </IconActionButton>
            </Row>
          ))}
        </Rows>
      )}

      {!form && (
        <Button type="button" $variant="ghost" $size="sm" onClick={() => setForm(EMPTY)} style={{ marginTop: 12 }}>
          <Plus size={14} aria-hidden="true" /> {t('crews.add')}
        </Button>
      )}

      {form && (
        <FormCard onSubmit={save} aria-label={form.id ? t('crews.edit', { name: form.name }) : t('crews.add')}>
          <FormGroup>
            <InputLabel htmlFor="crew-name">{t('crews.name')}</InputLabel>
            <TextInput id="crew-name" value={form.name} maxLength={NAME_MAX_LENGTH} onChange={e => change({ name: e.target.value })} autoFocus />
          </FormGroup>

          <Choice>
            <legend>{t('crews.works')}</legend>
            <label>
              <input type="radio" name="crew-works" checked={form.works === 'shift'} onChange={() => change({ works: 'shift' })} />
              {t('crews.oneShift')}
            </label>
            <label>
              <input type="radio" name="crew-works" checked={form.works === 'pattern'} onChange={startPattern} />
              {t('crews.aPattern')}
            </label>
          </Choice>

          {form.works === 'shift' && (
            <FormGroup>
              <InputLabel htmlFor="crew-shift">{t('crews.shift')}</InputLabel>
              <Select id="crew-shift" value={form.shift} onChange={e => change({ shift: e.target.value })}>
                <option value="">{t('crews.noShiftYet')}</option>
                {shifts.map(shift => <option key={shift.key} value={shift.key}>{SHIFTS[shift.key]?.name || shift.key}</option>)}
              </Select>
              <HelperText>{t('crews.shiftHelp')}</HelperText>
            </FormGroup>
          )}

          {form.works === 'pattern' && (
            <>
              <FormGroup>
                <InputLabel htmlFor="crew-starts">{t('crews.startsOn')}</InputLabel>
                <TextInput id="crew-starts" type="date" value={form.startsOn} onChange={e => change({ startsOn: e.target.value })} />
                <HelperText>{t('crews.patternHelp')}</HelperText>
              </FormGroup>
              <Days role="group" aria-label={t('crews.days')}>
                {form.days.map((key, i) => (
                  // eslint-disable-next-line react/no-array-index-key -- a pattern's days have no id; their place is what they are
                  <label key={i} htmlFor={`crew-day-${i}`}>
                    {t('crews.day', { number: i + 1 })}
                    <Select id={`crew-day-${i}`} value={key} onChange={e => setDay(i, e.target.value)}>
                      <option value={OFF}>{t('crews.off')}</option>
                      {shifts.map(shift => <option key={shift.key} value={shift.key}>{SHIFTS[shift.key]?.name || shift.key}</option>)}
                    </Select>
                  </label>
                ))}
              </Days>
              <FormActions align="flex-start">
                <Button type="button" $variant="outline" $size="sm" disabled={form.days.length >= MAX_PATTERN_DAYS} onClick={() => change({ days: [...form.days, OFF] })}>
                  <Plus size={14} aria-hidden="true" /> {t('crews.addDay')}
                </Button>
                <Button type="button" $variant="outline" $size="sm" disabled={form.days.length <= 1} onClick={() => change({ days: form.days.slice(0, -1) })}>
                  {t('crews.removeDay')}
                </Button>
              </FormActions>
              {preview.length > 0 && (
                <div>
                  <SecondaryText>{t('crews.next', { count: PREVIEW_DAYS })}</SecondaryText>
                  <Preview data-testid="crew-preview">
                    {preview.map(({ day, key }) => (
                      <li key={day}>{formatDay(day, 'weekday')}: {key ? SHIFTS[key]?.name || key : t('crews.off')}</li>
                    ))}
                  </Preview>
                </div>
              )}
            </>
          )}

          <FormActions align="flex-end">
            <Button type="button" $variant="outline" onClick={() => setForm(null)} disabled={busy}>
              <X size={16} aria-hidden="true" /> {t('crews.cancel')}
            </Button>
            <Button type="submit" $variant="primary" disabled={!canSave}>
              <Save size={16} aria-hidden="true" /> {t('crews.save')}
            </Button>
          </FormActions>
        </FormCard>
      )}
    </DashboardSection>
  );
}

export default Crews;
