// client/src/components/app/PlantSettings/PlantDetails.js
// Plant Settings > Plant: the plant's name, timezone, shift start hours and default
// language (shown once the app offers more than one).
// Dates, shift reports and analytics use the timezone and shifts on every screen and
// on the server. Also step 1 of the setup wizard (onSaved moves the wizard on).

// 1. React and React hooks
import React, { useState, useEffect, useCallback, useMemo } from 'react';

// 2. PropTypes
import PropTypes from 'prop-types';

// 3. Third-party libraries
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';

// 4. Icons
import { Save, LocateFixed, Plus, Trash2 } from 'lucide-react';

// 5. API and utilities
import { api, ApiError } from '../../../utils/apiClient';
import { weekdayName } from '../../../i18n/format';

// 6. Custom hooks
import { usePlantSettings, useLanguage } from '../../../hooks';

// 7. Common components
import {
  DashboardSection, SectionTitle,
  Button, ErrorMessage, SuccessMessage,
  FormRow, FormGroup, InputLabel, TextInput, Select, HelperText, FormActions,
  SearchableFilterSelect,
  LanguageOptions
} from '../common';

// 10. Local constants/config
import { MAX_SHIFTS, ALL_DAYS, parseTime, starterShiftName } from '../../../constants/facility';

const PLANT_NAME_MAX_LENGTH = 80;
const SHIFT_NAME_MAX_LENGTH = 40;

// Every timezone the browser knows, e.g. "America/Chicago"
const TIMEZONES = (() => {
  try {
    return Intl.supportedValuesOf('timeZone');
  } catch {
    return [];
  }
})();
const TIMEZONE_OPTIONS = TIMEZONES.map(zone => ({ value: zone, label: zone.replace(/_/g, ' ') }));
const DEVICE_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;

/** A shift's span in minutes; the end passes 1440 when it runs overnight. null when a time is missing. */
const span = (shift) => {
  const start = parseTime(shift.start);
  let end = parseTime(shift.end);
  if (start === null || end === null) return null;
  if (end <= start) end += 1440;
  return { start, end };
};

/** A shift's paid hours as the form holds them ('' for all of it), in minutes; NaN when it is not a number */
const paidMinutesOf = shift => (shift.paid === '' ? null : Math.round(Number(shift.paid) * 60));
/** Minutes as hours for a field: 450 -> "7.5" */
const asHours = minutes => String(Math.round((minutes / 60) * 100) / 100);

/**
 * The server's rules, as the key of the message to show, or null: every shift has both
 * times and a day; a shift the plant adds has a name; none is paid for longer than it
 * lasts; no two that share a day overlap.
 */
const shiftsProblem = (shifts) => {
  const spans = shifts.map(s => ({ ...span(s), days: s.days, ok: Boolean(span(s)) && s.days.length > 0 }));
  if (spans.some(s => !s.ok)) return 'shiftsOverlap';
  if (shifts.some(s => !s.name.trim() && !starterShiftName(s.key))) return 'shiftNeedsName';
  if (shifts.some((s, i) => { const paid = paidMinutesOf(s); return paid !== null && !(paid >= 1 && paid <= spans[i].end - spans[i].start); })) return 'shiftPaidTooLong';
  const overlap = spans.some((a, i) => spans.some((b, j) => j > i
    && a.days.some(d => b.days.includes(d))
    && [0, 1440, -1440].some(shift => a.start < b.end + shift && b.start + shift < a.end)));
  return overlap ? 'shiftsOverlap' : null;
};

/** The plant's shifts as the form holds them: each with its key, and its paid length in hours */
const asRows = shifts => shifts.map(({ paidMinutes, ...shift }) => ({ ...shift, row: shift.key, paid: paidMinutes ? asHours(paidMinutes) : '' }));
/** A row as the server takes it: a shift the plant has keeps its key, a new one has none */
const asSent = ({ key, name, start, end, days, ...shift }) => {
  const paid = paidMinutesOf(shift);
  return { ...(key && { key }), name: name.trim(), start, end, days, ...(paid !== null && { paidMinutes: paid }) };
};

const sameShifts = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// Rows added in this form and not saved yet have no key: each gets a name of its own for React
let newRows = 0;

// ==================== STYLED COMPONENTS ====================

const SectionIntro = styled.p`
  margin: 0 0 ${({ theme }) => theme.spacing[3]} 0;
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
`;

const ShiftRow = styled(FormRow)`
  margin-top: ${({ theme }) => theme.spacing[4]};
`;

const ShiftsBlock = styled.fieldset`
  margin: ${({ theme }) => theme.spacing[4]} 0 0;
  padding: 0;
  border: 0;

  legend {
    padding: 0;
    font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
    color: ${({ theme }) => theme.colors.neutral.text.primary};
  }
`;

const ShiftCard = styled.div`
  display: grid;
  grid-template-columns: minmax(140px, 2fr) repeat(3, minmax(100px, 1fr)) auto;
  gap: ${({ theme }) => theme.spacing[3]};
  align-items: end;
  margin-top: ${({ theme }) => theme.spacing[3]};
  padding: ${({ theme }) => theme.spacing[3]};
  border: 1px solid ${({ theme }) => theme.colors.neutral.border.main};
  border-radius: ${({ theme }) => theme.borderRadius.base};

  @media (max-width: ${({ theme }) => theme.breakpoints.md}) {
    grid-template-columns: 1fr 1fr;
  }
`;

const Days = styled.div`
  grid-column: 1 / -1;
  display: flex;
  flex-wrap: wrap;
  gap: ${({ theme }) => theme.spacing[2]};
  align-items: center;
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};

  label {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    min-height: 32px;
    padding: 0 ${({ theme }) => theme.spacing[2]};
    border: 1px solid ${({ theme }) => theme.colors.neutral.border.main};
    border-radius: ${({ theme }) => theme.borderRadius.base};
    cursor: pointer;
  }
`;

// ==================== COMPONENT ====================

function PlantDetails({ onSaved, saveLabel }) {
  const { plantName, timezone, shifts, weekStartsOn, defaultLanguage, refreshPlantSettings } = usePlantSettings();
  const { t } = useTranslation('admin');
  // The default language shows once the app offers more than one
  const { canChoose: offersLanguages } = useLanguage();
  const saved = useMemo(
    () => ({ plantName, timezone, shifts: asRows(shifts), weekStartsOn, defaultLanguage }),
    [plantName, timezone, shifts, weekStartsOn, defaultLanguage]
  );
  const [form, setForm] = useState(saved);
  const [status, setStatus] = useState({ saving: false, error: '', success: '' });

  useEffect(() => { setForm(saved); }, [saved]);

  const hasChanges = form.plantName !== saved.plantName
    || form.timezone !== saved.timezone
    || form.defaultLanguage !== saved.defaultLanguage
    || form.weekStartsOn !== saved.weekStartsOn
    || !sameShifts(form.shifts, saved.shifts);

  const shiftsWrong = shiftsProblem(form.shifts);

  const update = useCallback((changes) => {
    setForm(prev => ({ ...prev, ...changes }));
    setStatus(prev => ({ ...prev, success: '', error: '' }));
  }, []);

  const setShifts = useCallback((change) => {
    setForm(prev => ({ ...prev, shifts: change(prev.shifts) }));
    setStatus(prev => ({ ...prev, success: '', error: '' }));
  }, []);
  const changeShift = (index, changes) => setShifts(list => list.map((s, i) => (i === index ? { ...s, ...changes } : s)));
  const toggleDay = (index, day) => setShifts(list => list.map((s, i) => (i === index
    ? { ...s, days: s.days.includes(day) ? s.days.filter(d => d !== day) : [...s.days, day].sort() }
    : s)));
  // A new shift starts where the last one ends
  const addShift = () => setShifts((list) => {
    newRows += 1;
    return [...list, { row: `new-${newRows}`, name: '', start: list[list.length - 1]?.end || '08:00', end: '', days: [...ALL_DAYS], paid: '' }];
  });
  const removeShift = index => setShifts(list => list.filter((_, i) => i !== index));

  const handleSave = useCallback(async () => {
    if (shiftsWrong) {
      setStatus({ saving: false, success: '', error: t(`plantDetails.${shiftsWrong}`) });
      return;
    }
    setStatus({ saving: true, error: '', success: '' });
    try {
      await api.plantSettings.updatePlant({ ...form, plantName: form.plantName.trim(), shifts: form.shifts.map(asSent) });
      await refreshPlantSettings();
      setStatus({ saving: false, error: '', success: t('plantDetails.plantDetailsSavedEveryScreen') });
      if (onSaved) onSaved();
    } catch (err) {
      setStatus({ saving: false, success: '', error: err instanceof ApiError ? err.message : t('plantDetails.failedToSaveThePlant') });
    }
  }, [form, shiftsWrong, refreshPlantSettings, onSaved, t]);

  return (
    <DashboardSection>
      <SectionTitle>{t('plantDetails.plant')}</SectionTitle>
      <SectionIntro>
        {t('plantDetails.datesShiftReportsAndAnalytics')}
      </SectionIntro>

      {status.error && <ErrorMessage>{status.error}</ErrorMessage>}
      {status.success && <SuccessMessage>{status.success}</SuccessMessage>}

      <FormRow columns={3}>
        <FormGroup>
          <InputLabel htmlFor="plant-name">{t('plantDetails.plantName')}</InputLabel>
          <TextInput
            id="plant-name"
            value={form.plantName}
            maxLength={PLANT_NAME_MAX_LENGTH}
            placeholder={t('plantDetails.eGSpringfieldBakery')}
            onChange={e => update({ plantName: e.target.value })}
          />
          <HelperText>{t('plantDetails.shownInTheMenuBar')}</HelperText>
        </FormGroup>
        <FormGroup>
          <InputLabel htmlFor="plant-timezone">{t('plantDetails.timezone')}</InputLabel>
          <SearchableFilterSelect
            id="plant-timezone"
            value={form.timezone}
            onChange={e => update({ timezone: e.target.value })}
            options={TIMEZONE_OPTIONS}
            showAllOption={false}
            placeholder={t('plantDetails.searchTimezones')}
          />
          {DEVICE_TIMEZONE && DEVICE_TIMEZONE !== form.timezone && (
            <Button $variant="ghost" $size="sm" onClick={() => update({ timezone: DEVICE_TIMEZONE })}>
              <LocateFixed size={14} /> {t('plantDetails.useThisDeviceSTimezone', { value: DEVICE_TIMEZONE.replace(/_/g, ' ') })}
            </Button>
          )}
        </FormGroup>
        <FormGroup>
          <InputLabel htmlFor="plant-week-starts">{t('plantDetails.weekStartsOn')}</InputLabel>
          <Select id="plant-week-starts" value={form.weekStartsOn} onChange={e => update({ weekStartsOn: Number(e.target.value) })}>
            {ALL_DAYS.map(day => <option key={day} value={day}>{weekdayName(day)}</option>)}
          </Select>
          <HelperText>{t('plantDetails.weekStartsOnHelp')}</HelperText>
        </FormGroup>
      </FormRow>

      <ShiftsBlock>
        <legend>{t('plantDetails.shifts')}</legend>
        <HelperText>{t('plantDetails.shiftsHelp')}</HelperText>
        {form.shifts.map((shift, i) => {
          // A shift the install started with goes by its language's name until the plant names it
          const starterName = starterShiftName(shift.key);
          const name = shift.name || starterName || t('plantDetails.newShift');
          const length = span(shift);
          return (
            <ShiftCard key={shift.row}>
              <FormGroup>
                <InputLabel htmlFor={`shift-name-${i}`}>{starterName ? t('plantDetails.shiftName') : t('plantDetails.shiftNameNeeded')}</InputLabel>
                <TextInput
                  id={`shift-name-${i}`}
                  value={shift.name || ''}
                  maxLength={SHIFT_NAME_MAX_LENGTH}
                  placeholder={starterName}
                  onChange={e => changeShift(i, { name: e.target.value })}
                />
              </FormGroup>
              <FormGroup>
                <InputLabel htmlFor={`shift-start-${i}`}>{t('plantDetails.shiftStarts')}</InputLabel>
                <TextInput id={`shift-start-${i}`} type="time" value={shift.start} onChange={e => changeShift(i, { start: e.target.value })} />
              </FormGroup>
              <FormGroup>
                <InputLabel htmlFor={`shift-end-${i}`}>{t('plantDetails.shiftEnds')}</InputLabel>
                <TextInput id={`shift-end-${i}`} type="time" value={shift.end} onChange={e => changeShift(i, { end: e.target.value })} />
              </FormGroup>
              <FormGroup>
                <InputLabel htmlFor={`shift-paid-${i}`}>{t('plantDetails.shiftPaid')}</InputLabel>
                <TextInput
                  id={`shift-paid-${i}`}
                  type="number"
                  inputMode="decimal"
                  min="0.25"
                  step="0.25"
                  value={shift.paid}
                  // Empty means all of it: what is shown is the shift's own length
                  placeholder={length ? asHours(length.end - length.start) : ''}
                  onChange={e => changeShift(i, { paid: e.target.value })}
                />
              </FormGroup>
              <Button
                type="button"
                $variant="outline"
                onClick={() => removeShift(i)}
                disabled={form.shifts.length === 1}
                aria-label={t('plantDetails.removeShift', { name })}
                title={t('plantDetails.removeShift', { name })}
              >
                <Trash2 size={16} aria-hidden="true" />
              </Button>
              <Days role="group" aria-label={t('plantDetails.shiftDays')}>
                <span>{t('plantDetails.shiftDays')}</span>
                {ALL_DAYS.map(day => (
                  <label key={day}>
                    <input type="checkbox" checked={shift.days.includes(day)} onChange={() => toggleDay(i, day)} />
                    {t(`plantDetails.days.${day}`)}
                  </label>
                ))}
              </Days>
            </ShiftCard>
          );
        })}
        {form.shifts.length < MAX_SHIFTS && (
          <Button type="button" $variant="ghost" $size="sm" onClick={addShift} style={{ marginTop: 12 }}>
            <Plus size={14} aria-hidden="true" /> {t('plantDetails.addShift')}
          </Button>
        )}
      </ShiftsBlock>

      {offersLanguages && (
        <ShiftRow columns={3}>
          <FormGroup>
            <InputLabel htmlFor="plant-language">{t('common:language.plantLabel')}</InputLabel>
            <Select
              id="plant-language"
              value={form.defaultLanguage}
              onChange={e => update({ defaultLanguage: e.target.value })}
            >
              <LanguageOptions />
            </Select>
            <HelperText>{t('common:language.plantHelp')}</HelperText>
          </FormGroup>
        </ShiftRow>
      )}

      <FormActions align="flex-end">
        <Button $variant="primary" onClick={handleSave} disabled={status.saving || (!hasChanges && !onSaved)}>
          <Save size={16} /> {status.saving ? t('plantDetails.saving') : (saveLabel || t('plantDetails.savePlantDetails'))}
        </Button>
      </FormActions>
    </DashboardSection>
  );
}

PlantDetails.propTypes = {
  onSaved: PropTypes.func,
  saveLabel: PropTypes.string
};

export default PlantDetails;
