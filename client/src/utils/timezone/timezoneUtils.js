// client/src/utils/timezone/timezoneUtils.js
// The plant's time from the browser's own Intl and Date: a moment's calendar day and clock in
// the plant's timezone, and back from a day and clock in the plant to a moment. The browser's
// own timezone never counts. The *EST names are historical: they work in the plant's
// timezone, whatever it is.
import { FACILITY_TIMEZONE, WEEK_STARTS_ON, shiftKeyRunning, SHIFT_KEYS, SHIFTS } from '../../constants/facility';

const DAY_MS = 24 * 60 * 60 * 1000;
const pad = (n, width = 2) => String(n).padStart(width, '0');

// One formatter per timezone: making one is slow, using one is fast
const partsFormatters = new Map();
const partsFormatter = (zone) => {
  if (!partsFormatters.has(zone)) {
    partsFormatters.set(zone, new Intl.DateTimeFormat('en-US', {
      timeZone: zone, hourCycle: 'h23', weekday: 'short',
      year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit'
    }));
  }
  return partsFormatters.get(zone);
};
const WEEKDAYS = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

/**
 * A moment as the plant's clock and calendar show it
 * @param {Date|string|number} when
 * @returns {{ year: number, month: number, day: number, hour: number, minute: number, second: number, weekday: number }}
 *   month 1 to 12, weekday 0 (Sunday) to 6
 */
export const plantParts = (when, zone = FACILITY_TIMEZONE) => {
  const date = toDate(when);
  if (!isValid(date)) return { year: NaN, month: NaN, day: NaN, hour: NaN, minute: NaN, second: NaN, weekday: NaN };
  const parts = {};
  partsFormatter(zone).formatToParts(date).forEach(({ type, value }) => { parts[type] = value; });
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    hour: Number(parts.hour) % 24,
    minute: Number(parts.minute),
    second: Number(parts.second),
    weekday: WEEKDAYS[parts.weekday]
  };
};

/** How far the plant's clock is ahead of UTC at a moment, in milliseconds */
const offsetAt = (ms, zone) => {
  const p = plantParts(new Date(ms), zone);
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - (ms - (((ms % 1000) + 1000) % 1000));
};

/**
 * The moment the plant's clock shows a day and time. A time the clock skips as summer time
 * starts counts as that much later (02:30 is 03:30); a time it shows twice as it ends is the
 * first of the two.
 * @returns {Date}
 */
export const plantInstant = (year, month, day, hour = 0, minute = 0, second = 0, ms = 0, zone = FACILITY_TIMEZONE) => {
  const wall = Date.UTC(year, month - 1, day, hour, minute, second, ms);
  const before = offsetAt(wall - DAY_MS, zone);
  const after = offsetAt(wall + DAY_MS, zone);
  const fits = [before, after].map(offset => wall - offset).filter(ms2 => offsetAt(ms2, zone) === wall - ms2);
  if (fits.length) return new Date(Math.min(...fits));
  return new Date(wall - before);
};

/** A plant calendar day ('YYYY-MM-DD') a number of days on (or back, when negative) */
export const addDays = (dayString, days) => {
  const day = new Date(`${dayString}T12:00:00Z`);
  day.setUTCDate(day.getUTCDate() + days);
  return day.toISOString().slice(0, 10);
};

/** The moment a plant calendar day ('YYYY-MM-DD') starts in the plant */
export const plantMidnight = (dayString) => {
  const [year, month, day] = dayString.split('-').map(Number);
  return plantInstant(year, month, day);
};

/** The plant's calendar day of a moment, as 'YYYY-MM-DD' */
export const plantDay = (when) => {
  const p = plantParts(when);
  return `${p.year}-${pad(p.month)}-${pad(p.day)}`;
};

/**
 * The first day of the plant's week that holds a moment, as 'YYYY-MM-DD'. Never ISO weeks:
 * a plant whose week starts on Sunday would see its Sunday in last week's bar.
 */
export const startOfPlantWeek = (when) => addDays(plantDay(when), -((plantParts(when).weekday - WEEK_STARTS_ON + 7) % 7));

// A value from the server or a field: a Date, a number, or an ISO string, which counts as UTC
// when it names no zone (as it always has here)
function toDate(value) {
  if (value instanceof Date) return value;
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/.test(value)) return new Date(`${value}Z`);
  return new Date(value);
}
const isValid = date => !Number.isNaN(date.getTime());

/** The plant's short name for its timezone at a moment (EST or EDT; GMT+1 where it has none) */
const nameFormatters = new Map();
const zoneName = (when, zone = FACILITY_TIMEZONE) => {
  const nameIn = (locale) => {
    const key = `${locale} ${zone}`;
    if (!nameFormatters.has(key)) nameFormatters.set(key, new Intl.DateTimeFormat(locale, { timeZone: zone, timeZoneName: 'short' }));
    return nameFormatters.get(key).formatToParts(when).find(part => part.type === 'timeZoneName')?.value || '';
  };
  const name = nameIn('en-US');
  // en-US names only American zones; British English also names Europe's (CET, CEST)
  if (!name.startsWith('GMT')) return name;
  const british = nameIn('en-GB');
  return british.startsWith('GMT') && british !== 'GMT' ? name : british;
};

// The few layouts the app asks for: YYYY MM DD HH hh mm A z
const formatParts = (when, layout) => {
  const p = plantParts(when);
  const tokens = {
    YYYY: String(p.year), MM: pad(p.month), DD: pad(p.day), HH: pad(p.hour),
    hh: pad(p.hour % 12 || 12), mm: pad(p.minute), A: p.hour < 12 ? 'AM' : 'PM', z: zoneName(when)
  };
  return layout.replace(/YYYY|MM|DD|HH|hh|mm|A|z/g, token => tokens[token]);
};

/**
 * A moment in the plant's timezone, laid out as asked
 * @param {Date|string} utcDate
 * @param {string} format - made of YYYY, MM, DD, HH, hh, mm, A and z
 * @returns {string} with the zone's name after it when the layout has a time
 */
export const formatInEST = (utcDate, format = 'MM/DD/YYYY hh:mm A') => {
  if (!utcDate) return 'N/A';
  const date = toDate(utcDate);
  if (!isValid(date)) return 'Invalid Date';
  const formatted = formatParts(date, format);
  if (format.includes('h') || format.includes('H')) return `${formatted} ${zoneName(date)}`;
  return formatted;
};

/** A moment's day in the plant as MM/DD/YYYY */
export const formatInESTDateOnly = utcDate => formatInEST(utcDate, 'MM/DD/YYYY');

/** Now in the plant, as MM/DD/YYYY hh:mm A and the zone's name */
export const getCurrentESTTime = () => formatParts(new Date(), 'MM/DD/YYYY hh:mm A z');

/** Today in the plant, as YYYY-MM-DD (for date fields) */
export const getCurrentESTDate = () => plantDay(new Date());

const DAY_AND_TIME = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3})\d*)?)?)?/;

/**
 * A day and time typed in plant time (a datetime-local field's YYYY-MM-DDTHH:mm), as an ISO
 * string in UTC. A day alone counts as its noon, so it is the same day in every timezone.
 * @returns {string|null} null for something that is not a date
 */
export const convertESTInputToUTC = (facilityDateTime, isDateOnly = false) => {
  if (!facilityDateTime) return null;
  const text = String(facilityDateTime);
  const found = DAY_AND_TIME.exec(text);
  if (!found) {
    console.error('Invalid date input:', facilityDateTime);
    return null;
  }
  const [, year, month, day, hour = 0, minute = 0, second = 0, ms = '0'] = found;
  if (isDateOnly) return plantInstant(+year, +month, +day, 12).toISOString();
  // A value that says its own zone is that moment
  if (/(Z|[+-]\d{2}:?\d{2})$/.test(text)) {
    const date = new Date(text);
    return isValid(date) ? date.toISOString() : null;
  }
  return plantInstant(+year, +month, +day, +hour, +minute, +second, Number(ms.padEnd(3, '0'))).toISOString();
};

/** A moment as a datetime-local field in plant time shows it: YYYY-MM-DDTHH:mm */
export const formatUTCForESTInput = (utcDate) => {
  if (!utcDate) return '';
  const date = toDate(utcDate);
  return isValid(date) ? formatParts(date, 'YYYY-MM-DDTHH:mm') : '';
};

/** A moment as a date field in plant time shows it: YYYY-MM-DD */
export const formatUTCForESTDateInput = (utcDate) => {
  if (!utcDate) return '';
  const date = toDate(utcDate);
  return isValid(date) ? plantDay(date) : '';
};

/** The first and last moment of today in the plant */
export const getTodayInEST = () => {
  const today = plantDay(new Date());
  const start = plantMidnight(today);
  // The moment before tomorrow starts: a day whose last hour repeats ends after the second one
  const end = new Date(plantMidnight(addDays(today, 1)).getTime() - 1);
  return { start, end, startISO: start.toISOString(), endISO: end.toISOString() };
};

/** Whether a moment falls on today in the plant */
export const isTodayEST = utcDate => Boolean(utcDate) && plantDay(toDate(utcDate)) === plantDay(new Date());

/**
 * The shift that ended most recently, and the date it started: what a supervisor wants to
 * see at the start of theirs. null when the plant has no finished shift in the last week.
 * @returns {{ shift: string, date: string }|null}
 */
export const lastFinishedShift = (now = new Date()) => {
  let best = null;
  const today = plantDay(now);
  for (let back = 0; back <= 7; back += 1) {
    const date = addDays(today, -back);
    const midnight = plantMidnight(date).getTime();
    const weekday = new Date(`${date}T12:00:00Z`).getUTCDay();
    for (const key of SHIFT_KEYS) {
      const shift = SHIFTS[key];
      const end = midnight + Math.round(shift.end * 60) * 60000;
      if (shift.days.includes(weekday) && end <= new Date(now).getTime() && (!best || end > best.end)) {
        best = { shift: key, date, end };
      }
    }
  }
  return best && { shift: best.shift, date: best.date };
};

/** The key of the shift running at a moment, by the days each shift runs; 'unknown' between shifts */
export const getShiftForTime = (utcDate) => {
  if (!utcDate) return 'unknown';
  const p = plantParts(utcDate);
  return shiftKeyRunning(p.hour, p.minute, p.weekday) || 'unknown';
};

/** Whole plant calendar days from one moment's day to another's */
export const daysBetweenEST = (startDate, endDate) => {
  const calendar = (when) => {
    const p = plantParts(when);
    return Date.UTC(p.year, p.month - 1, p.day);
  };
  return Math.round((calendar(endDate) - calendar(startDate)) / DAY_MS);
};

/** The plant's short name for its timezone (EST or EDT), now or at a moment */
export const getTimezoneAbbreviation = utcDate => zoneName(utcDate ? toDate(utcDate) : new Date());

/** A stored moment as a field shows it: a date field, or a datetime-local one */
export const handleDateTimeOutput = (utcValue, isDateOnly = false) => {
  if (!utcValue) return '';
  return isDateOnly ? formatUTCForESTDateInput(utcValue) : formatUTCForESTInput(utcValue);
};
