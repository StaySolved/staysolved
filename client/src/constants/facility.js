/**
 * Plant timezone and shifts.
 *
 * Admins set them in Setup > Plant Settings; the server sends them with the plant
 * settings (GET /api/plant-settings) and PlantSettingsContext applies them here with
 * applyFacilitySettings(). Until then (before login) the defaults below are used.
 *
 * A shift is known by its key, which never changes (server: config/timezone.config.js).
 * Nothing reads a shift by its position in the list.
 *
 * FACILITY_TIMEZONE is a live binding: always read it where it's used, never copy it
 * into a module-level constant. SHIFTS is updated in place.
 */

import i18n from '../i18n';

const DEFAULT_TIMEZONE = 'America/New_York';

// eslint-disable-next-line import/no-mutable-exports
export let FACILITY_TIMEZONE = DEFAULT_TIMEZONE;

// The first day of the plant's week (0 = Sunday ... 6 = Saturday): where "this week" and a
// weekly chart's bars begin. Monday until the plant says otherwise. A live binding too.
const DEFAULT_WEEK_STARTS_ON = 1;
// eslint-disable-next-line import/no-mutable-exports
export let WEEK_STARTS_ON = DEFAULT_WEEK_STARTS_ON;

// A plant has one to twelve shifts, each with its own key, a start and an end to the minute,
// the days it runs, a name and a paid length. SHIFT_KEYS (in the plant's order) and SHIFTS
// hold the ones in use and are updated in place.
export const MAX_SHIFTS = 12;
// The three an install starts with. Until the plant names one, it goes by the name the
// person's language has for it (common.json shifts).
const STARTER_SHIFTS = [
  { key: 'first', start: '08:00', end: '16:00' },
  { key: 'second', start: '16:00', end: '00:00' },
  { key: 'third', start: '00:00', end: '08:00' }
];
const STARTER_NAMES = { first: 'First Shift', second: 'Second Shift', third: 'Third Shift' };
const STARTER_SHORT_NAMES = { first: '1st', second: '2nd', third: '3rd' };
export const SHIFT_KEYS = STARTER_SHIFTS.map(shift => shift.key);
export const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6]; // Sunday = 0

/** A starter shift's name in the person's language; nothing for a shift the plant added */
export const starterShiftName = key => (STARTER_NAMES[key] ? i18n.t(`common:shifts.${key}`, { defaultValue: STARTER_NAMES[key] }) : '');

/** "06:30" as minutes after midnight, or null */
export const parseTime = (text) => {
  const match = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(String(text || '').trim());
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
};
const pad = n => String(n).padStart(2, '0');
const toTime = minutes => `${pad(Math.floor((minutes % 1440) / 60))}:${pad(minutes % 60)}`;

/** Hour (0-23, or 6.5 for 6:30) as "8:00 AM", or "8AM" when compact and on the hour. */
export const formatHour = (hour, compact = false) => {
  const minutes = Math.round((hour % 24) * 60);
  // In the person's language: "8:00 AM" / "8AM" in English, "8:00" / "8" in Spanish
  const onTheHour = minutes % 60 === 0;
  const text = new Intl.DateTimeFormat(i18n.language || 'en', compact && onTheHour
    ? { hour: 'numeric', timeZone: 'UTC' }
    : { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' }).format(new Date(Date.UTC(2024, 0, 1, Math.floor(minutes / 60), minutes % 60)));
  return compact ? text.replace(/\s/g, '') : text;
};

/**
 * Each shift, by its key: { key, name, shortName, start, end, startTime, endTime, days, hours,
 * compactHours, lengthMinutes, paidMinutes }. start and end are hours (6.5 = 6:30); `end` is
 * always greater than `start` and may pass 24 for an overnight shift.
 */
export const SHIFTS = {};

const buildShifts = (defs) => {
  Object.keys(SHIFTS).forEach((key) => { delete SHIFTS[key]; });
  SHIFT_KEYS.length = 0;
  defs.forEach((def) => {
    const { key } = def;
    const startMinutes = parseTime(def.start) ?? 0;
    let endMinutes = parseTime(def.end) ?? 0;
    if (endMinutes <= startMinutes) endMinutes += 1440;
    const start = startMinutes / 60;
    const end = endMinutes / 60;
    const ownName = (def.name || '').trim();
    SHIFT_KEYS.push(key);
    SHIFTS[key] = {
      key,
      ownName,
      // The plant's own name for it, else the language's for a starter shift
      get name() { return ownName || starterShiftName(key) || key; },
      get shortName() { return ownName || (STARTER_SHORT_NAMES[key] ? i18n.t(`common:shifts.${key}Short`, { defaultValue: STARTER_SHORT_NAMES[key] }) : key); },
      start,
      end,
      startTime: toTime(startMinutes),
      endTime: toTime(endMinutes),
      days: def.days?.length ? [...def.days] : [...ALL_DAYS],
      lengthMinutes: endMinutes - startMinutes,
      // What a person on it is paid for: all of it unless the plant says less
      paidMinutes: def.paidMinutes || endMinutes - startMinutes,
      get hours() { return `${formatHour(start)} - ${formatHour(end)}`; },
      get compactHours() { return `${formatHour(start, true)}-${formatHour(end, true)}`; }
    };
  });
};
buildShifts(STARTER_SHIFTS);

/** Use the plant's timezone, shifts and first day of the week from the server. */
export const applyFacilitySettings = ({ timezone, shifts, weekStartsOn } = {}) => {
  if (timezone) FACILITY_TIMEZONE = timezone;
  WEEK_STARTS_ON = Number.isInteger(weekStartsOn) && weekStartsOn >= 0 && weekStartsOn <= 6 ? weekStartsOn : DEFAULT_WEEK_STARTS_ON;
  const usable = Array.isArray(shifts) && shifts.length > 0
    && shifts.every(s => s.key && parseTime(s.start) !== null && parseTime(s.end) !== null);
  buildShifts(usable ? shifts : STARTER_SHIFTS);
};

/**
 * The shifts in use as plain values, for forms: [{ key, name, start: "06:30", end: "14:30",
 * days, paidMinutes }]. name is the plant's own ('' while a starter shift has none);
 * paidMinutes is null while the shift is paid for all of its length.
 */
export const currentShifts = () => SHIFT_KEYS.map(key => ({
  key,
  name: SHIFTS[key].ownName,
  start: SHIFTS[key].startTime,
  end: SHIFTS[key].endTime,
  days: [...SHIFTS[key].days],
  paidMinutes: SHIFTS[key].paidMinutes < SHIFTS[key].lengthMinutes ? SHIFTS[key].paidMinutes : null
}));

/** A shift's name with its hours, e.g. "First Shift (8 AM - 4 PM)"; null for an unknown key. */
export const shiftLabel = key => (SHIFTS[key] ? i18n.t('common:shifts.label', { name: SHIFTS[key].name, hours: SHIFTS[key].hours }) : null);

/**
 * The key of the shift running at a time of day on a weekday (0 = Sunday) in the plant, by
 * the days each shift runs; undefined between shifts. A shift that runs over midnight counts
 * by the day it started (server: shiftRunning in config/timezone.config.js).
 */
export const shiftKeyRunning = (hour, minute, weekday) => {
  const at = hour + minute / 60;
  const yesterday = (weekday + 6) % 7;
  return SHIFT_KEYS.find((key) => {
    const { start, end, days } = SHIFTS[key];
    return (at >= start && at < end && days.includes(weekday)) || (end > 24 && at < end - 24 && days.includes(yesterday));
  });
};
