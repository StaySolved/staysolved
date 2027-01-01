// server/config/timezone.config.js
// Single source for the plant's timezone and shifts.
//
// Admins set them in Setup > Plant Settings (PlantSettings.timezone / shifts).
// server/.env only gives the timezone for a plant that hasn't saved its own:
//   FACILITY_TIMEZONE=America/New_York        (any IANA timezone name)
// A plant that hasn't saved its shifts has three: 8 to 4, 4 to midnight, midnight to 8.
// The saved values are applied with applyFacilitySettings() at startup and on every
// save (services/plantSettingsService.js). Read the timezone with getFacilityTimezone(),
// never a copy, because it can change while the server runs. SHIFTS is updated in place.
// Code that fixes the timezone at setup time (the cron jobs) listens with onTimezoneChange().
// Client counterpart: client/src/constants/facility.js (filled from /api/plant-settings).

const moment = require('moment-timezone');

// A plant's shifts: each with a start and an end to the
// minute, the weekdays it runs, a name, and how many of its minutes are paid. Shifts may
// leave gaps (a one-shift plant) but not overlap.
// A shift's key is its id: given when the shift is added and kept wherever the shift is
// moved in the list, so an issue stamped with it is not re-labelled when the plant puts a
// new shift before it. Nothing reads a shift by its position.
const SHIFT_KEY_PATTERN = /^[a-z0-9][a-z0-9_-]{0,31}$/;
const MAX_SHIFTS = 12;
// The three shifts an install starts with. Until the plant names one, it is shown under
// the name the person's language has for it.
const STARTER_SHIFTS = [
  { key: 'first', start: '08:00', end: '16:00' },
  { key: 'second', start: '16:00', end: '00:00' },
  { key: 'third', start: '00:00', end: '08:00' }
];
const STARTER_SHIFT_NAMES = { first: 'First Shift', second: 'Second Shift', third: 'Third Shift' };
// The keys in use now, in the plant's order. Updated in place, so modules may keep a reference to it.
const SHIFT_KEYS = STARTER_SHIFTS.map(shift => shift.key);
const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6]; // Sunday = 0

/** "06:30" as minutes after midnight, or null */
function parseTime(text) {
  const match = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(String(text || '').trim());
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}
const pad = n => String(n).padStart(2, '0');
const toTime = minutes => `${pad(Math.floor((minutes % 1440) / 60))}:${pad(minutes % 60)}`;

/** A shift's span in minutes after midnight; the end passes 1440 when it runs overnight */
function span(shift) {
  const start = parseTime(shift?.start);
  let end = parseTime(shift?.end);
  if (start === null || end === null) return null;
  if (end <= start) end += 1440;
  return { start, end };
}

/** True for text that can be a shift's key (whether or not the plant has such a shift) */
const isShiftKey = value => typeof value === 'string' && SHIFT_KEY_PATTERN.test(value);

/** A key for a shift the plant adds: never one of the keys it has */
function newShiftKey(taken = []) {
  for (;;) {
    const key = `shift-${Math.random().toString(36).slice(2, 8).padEnd(6, '0')}`;
    if (!taken.includes(key)) return key;
  }
}

/**
 * True for one to twelve shifts, each { key, start: "HH:MM", end: "HH:MM", days?: [0-6],
 * name?, paidMinutes? }: no two with the same key, none longer than 24 hours, no two that
 * share a weekday overlapping, each named (a starter shift may go by its language's name),
 * and none paid for more minutes than it lasts.
 * @param {object} [options]
 * @param {boolean} [options.keyed=true] - false for a list as an administrator sends it,
 *   where a shift being added has no key yet
 */
function isValidShifts(shifts, { keyed = true } = {}) {
  if (!Array.isArray(shifts) || shifts.length < 1 || shifts.length > MAX_SHIFTS) return false;
  const spans = [];
  const keys = new Set();
  for (const shift of shifts) {
    if (!shift || typeof shift !== 'object') return false;
    const s = span(shift);
    if (!s) return false;
    if (shift.key !== undefined || keyed) {
      if (!isShiftKey(shift.key) || keys.has(shift.key)) return false;
      keys.add(shift.key);
    }
    if (shift.name != null && (typeof shift.name !== 'string' || shift.name.length > 40)) return false;
    if (!shift.name?.trim() && !STARTER_SHIFT_NAMES[shift.key]) return false;
    if (shift.paidMinutes != null && !(Number.isInteger(shift.paidMinutes) && shift.paidMinutes >= 1 && shift.paidMinutes <= s.end - s.start)) return false;
    const days = shift.days === undefined ? ALL_DAYS : shift.days;
    if (!Array.isArray(days) || days.length === 0 || !days.every(d => ALL_DAYS.includes(d))) return false;
    spans.push({ ...s, days });
  }
  for (let i = 0; i < spans.length; i += 1) {
    for (let j = i + 1; j < spans.length; j += 1) {
      const a = spans[i];
      const b = spans[j];
      if (!a.days.some(d => b.days.includes(d))) continue;
      // Compared on a 24-hour circle, so an overnight shift meets the next morning's
      const overlap = [0, 1440, -1440].some(shift => a.start < b.end + shift && b.start + shift < a.end);
      if (overlap) return false;
    }
  }
  return true;
}

/** True for a timezone name Node knows, e.g. "Europe/Berlin". */
function isValidTimezone(timeZone) {
  if (typeof timeZone !== 'string' || !timeZone.includes('/')) return timeZone === 'UTC';
  try {
    new Intl.DateTimeFormat('en-US', { timeZone });
    return true;
  } catch {
    return false;
  }
}

// Defaults for a plant that hasn't saved its own (from server/.env)
const DEFAULT_TIMEZONE = isValidTimezone(process.env.FACILITY_TIMEZONE) ? process.env.FACILITY_TIMEZONE : 'America/New_York';

// Readable zone name, e.g. "Eastern Time" for America/New_York
function zoneDisplayName(timeZone) {
  try {
    const parts = new Intl.DateTimeFormat('en-US', { timeZone, timeZoneName: 'longGeneric' }).formatToParts(new Date());
    return parts.find(p => p.type === 'timeZoneName')?.value || timeZone;
  } catch {
    return timeZone;
  }
}

/** Minutes after midnight as "6:30 AM" */
function formatMinutes(minutes) {
  const m = minutes % 1440;
  const h = Math.floor(m / 60);
  return `${h % 12 === 0 ? 12 : h % 12}:${pad(m % 60)} ${h < 12 ? 'AM' : 'PM'}`;
}

let currentTimezone = DEFAULT_TIMEZONE;
// The first day of the plant's week (0 = Sunday ... 6 = Saturday): where "this week" and a
// weekly chart's bars begin. Monday until the plant says otherwise.
const DEFAULT_WEEK_STARTS_ON = 1;
const WEEKDAY_NAMES = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const isValidWeekStart = value => Number.isInteger(value) && value >= 0 && value <= 6;
let currentWeekStartsOn = DEFAULT_WEEK_STARTS_ON;
let currentShiftDefs = STARTER_SHIFTS.map(shift => ({ ...shift }));

// Each shift, by its key: { key, name, ownName, start, end, startTime, endTime, hours, days,
// lengthMinutes, paidMinutes }. start and end are hours (6.5 = 6:30); `end` is always greater
// than `start` and passes 24 for a shift that runs over midnight (22 -> 30 means 10 PM - 6 AM).
// ownName is the plant's name for it ('' while a starter shift has none). Updated in place by
// applyFacilitySettings(), so modules may keep a reference to SHIFTS, but not to one shift.
const SHIFTS = {};

function buildShifts(defs) {
  Object.keys(SHIFTS).forEach((key) => { delete SHIFTS[key]; });
  SHIFT_KEYS.length = 0;
  defs.forEach((def) => {
    const { key } = def;
    const { start, end } = span(def);
    const ownName = def.name?.trim() || '';
    SHIFT_KEYS.push(key);
    SHIFTS[key] = {
      key,
      name: ownName || STARTER_SHIFT_NAMES[key] || key,
      ownName,
      start: start / 60,
      end: end / 60,
      startTime: toTime(start),
      endTime: toTime(end),
      hours: `${formatMinutes(start)} - ${formatMinutes(end)}`,
      days: def.days?.length ? [...def.days] : [...ALL_DAYS],
      lengthMinutes: end - start,
      // What a person on it is paid for: all of it, unless the plant says less (an unpaid break)
      paidMinutes: def.paidMinutes || end - start
    };
  });
}
buildShifts(currentShiftDefs);

/** The plant's timezone right now. */
function getFacilityTimezone() {
  return currentTimezone;
}

/** The first day of the plant's week right now: 0 = Sunday ... 6 = Saturday */
function getWeekStartsOn() {
  return currentWeekStartsOn;
}

/** The first day of the plant's week as MongoDB's $dateTrunc takes it: 'monday' */
function weekStartName() {
  return WEEKDAY_NAMES[currentWeekStartsOn];
}

/**
 * The first moment of the plant's week that holds a moment, in the plant's timezone.
 * Never startOf('isoWeek'): a plant whose week starts on Sunday would see its Sunday in
 * last week's bar.
 * @returns {moment.Moment}
 */
function startOfPlantWeek(date = new Date()) {
  const day = moment.tz(date, currentTimezone).startOf('day');
  return day.subtract((day.day() - currentWeekStartsOn + 7) % 7, 'days');
}

/**
 * The plant's shifts right now, in its order: [{ key, name, start: "06:30", end: "14:30",
 * days, paidMinutes }]. name is the plant's own name for the shift, '' while a starter shift
 * has none (the client then shows its language's name for it).
 */
function getShifts() {
  return SHIFT_KEYS.map(key => ({
    key, name: SHIFTS[key].ownName, start: SHIFTS[key].startTime, end: SHIFTS[key].endTime,
    days: [...SHIFTS[key].days], paidMinutes: SHIFTS[key].paidMinutes
  }));
}

const timezoneListeners = new Set();

/** Call `listener(timezone)` whenever the plant's timezone changes. Returns an unsubscribe function. */
function onTimezoneChange(listener) {
  timezoneListeners.add(listener);
  return () => timezoneListeners.delete(listener);
}

/**
 * Use the plant's saved timezone and shift hours. Missing or invalid values fall back
 * to the defaults. Returns true when anything changed.
 */
function applyFacilitySettings({ timezone, shifts, weekStartsOn } = {}) {
  const nextTimezone = isValidTimezone(timezone) ? timezone : DEFAULT_TIMEZONE;
  // Shifts as the plant set them; else the three an install starts with
  const nextDefs = isValidShifts(shifts) ? shifts.map(s => ({ ...s })) : STARTER_SHIFTS.map(s => ({ ...s }));
  const nextWeekStart = isValidWeekStart(weekStartsOn) ? weekStartsOn : DEFAULT_WEEK_STARTS_ON;
  const changed = nextTimezone !== currentTimezone || nextWeekStart !== currentWeekStartsOn || JSON.stringify(nextDefs) !== JSON.stringify(currentShiftDefs);
  if (!changed) return false;

  const timezoneChanged = nextTimezone !== currentTimezone;
  currentTimezone = nextTimezone;
  currentShiftDefs = nextDefs;
  currentWeekStartsOn = nextWeekStart;
  buildShifts(currentShiftDefs);
  if (timezoneChanged) timezoneListeners.forEach(listener => listener(currentTimezone));
  return true;
}

/**
 * Shift key for a time of day in the plant (hour 0-23, minute), whatever the day; undefined
 * between shifts. Only for a record that has lost its date: everything else asks shiftAt(),
 * which knows the days each shift runs.
 */
function getShiftKeyForHour(hour, minute = 0) {
  const at = hour + minute / 60;
  return SHIFT_KEYS.find((key) => {
    const { start, end } = SHIFTS[key];
    return (((at - start) % 24) + 24) % 24 < (end - start);
  });
}

/**
 * The shift running at a time of day on a weekday (0 = Sunday), by the days each shift runs.
 * A shift that runs over midnight counts by the day it started: Friday's night shift is
 * still running at 3 on Saturday morning, and a day shift that runs Monday to Friday is not
 * running on Saturday at 9.
 * @returns {{ key: string, startedYesterday: boolean }|null} null between shifts
 */
function shiftRunning(hour, minute, weekday) {
  const at = hour + minute / 60;
  const yesterday = (weekday + 6) % 7;
  for (const key of SHIFT_KEYS) {
    const { start, end, days } = SHIFTS[key];
    if (at >= start && at < end && days.includes(weekday)) return { key, startedYesterday: false };
    if (end > 24 && at < end - 24 && days.includes(yesterday)) return { key, startedYesterday: true };
  }
  return null;
}

/** The weekday (0 = Sunday) of a YYYY-MM-DD day */
const weekdayOf = day => new Date(`${day}T12:00:00Z`).getUTCDay();

/**
 * The shift a moment belongs to, and the date that shift started (a night shift's small
 * hours belong to the evening before). Stored on each issue when it is reported, so a plant
 * changing its shifts later doesn't rewrite its past. key is null between shifts; name is
 * the shift's name at that moment, kept beside the key so a shift the plant has since removed
 * can still be named.
 * @returns {{ key: string|null, name: string|null, date: string }} date as YYYY-MM-DD in the plant
 */
function shiftAt(date = new Date()) {
  const { hour, minute } = plantClock(date);
  const today = plantToday(date);
  const running = shiftRunning(hour, minute, weekdayOf(today));
  if (!running) return { key: null, name: null, date: today };
  const day = running.startedYesterday ? plantToday(new Date(date.getTime() - 24 * 60 * 60 * 1000)) : today;
  return { key: running.key, name: SHIFTS[running.key].name, date: day };
}

/**
 * The last shift that finished by a moment, and the date it started: the one the Shift Report
 * opens on (the client's lastFinishedShift in utils/timezone/timezoneUtils.js says the same).
 * A shift counts only on the days the plant runs it. Null where none ran in the past week.
 * @returns {{ key: string, name: string, date: string }|null}
 */
function lastFinishedShift(now = new Date()) {
  let best = null;
  for (let back = 0; back <= 7; back += 1) {
    const day = moment.tz(now, currentTimezone).startOf('day').subtract(back, 'days');
    for (const key of SHIFT_KEYS) {
      const shift = SHIFTS[key];
      const end = day.clone().add(Math.round(shift.end * 60), 'minutes');
      if (shift.days.includes(day.day()) && !end.isAfter(now) && (!best || end.isAfter(best.end))) best = { key, date: day.format('YYYY-MM-DD'), end };
    }
  }
  return best && { key: best.key, name: SHIFTS[best.key].name, date: best.date };
}

/** The hour and minute it is in the plant right now (not the server's clock, UTC in Docker) */
function plantClock(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: currentTimezone, hour: 'numeric', minute: 'numeric', hourCycle: 'h23' })
    .formatToParts(date);
  const value = type => Number(parts.find(p => p.type === type)?.value || 0);
  return { hour: value('hour') % 24, minute: value('minute') };
}

/** Today's date in the plant, as YYYY-MM-DD */
function plantToday(date = new Date()) {
  return date.toLocaleDateString('en-CA', { timeZone: currentTimezone });
}

/**
 * A date-only value (a target date, stored as midnight UTC of that day) as YYYY-MM-DD, the
 * calendar day it names wherever the server runs
 */
function calendarDay(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString().slice(0, 10);
}

/**
 * The last moment of a calendar day in the plant: what "due on the 10th" means. Takes
 * YYYY-MM-DD (or an ISO string starting with it) or a Date. Kept as midnight UTC, a due
 * day read as the evening before in the Americas and was overdue all through its own day.
 */
function endOfPlantDay(value, timezone = currentTimezone) {
  const day = typeof value === 'string' && /^\d{4}-\d{2}-\d{2}/.test(value) ? value.slice(0, 10) : plantToday(new Date(value));
  return moment.tz(day, 'YYYY-MM-DD', timezone).endOf('day').toDate();
}

/** Whole days from one YYYY-MM-DD to another */
const daysBetween = (from, to) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000);

/**
 * The plant's shift at a moment, by its own shift start hours and timezone (Merlin once
 * had 6, 14 and 22 written in), with how far into it that is.
 * @returns {{ key: string, name: string, hours: string, start: number, end: number, minutesIn: number, lengthMinutes: number }}
 */
function currentShift(date = new Date()) {
  const { hour, minute } = plantClock(date);
  const shift = SHIFTS[shiftAt(date).key];
  // Between shifts (a plant that doesn't run around the clock)
  if (!shift) return { key: null, name: 'No shift', hours: '', start: 0, end: 0, minutesIn: 0, lengthMinutes: 0 };
  const at = hour + minute / 60;
  const hoursIn = at >= shift.start ? at - shift.start : at + 24 - shift.start;
  return { ...shift, minutesIn: Math.round(hoursIn * 60), lengthMinutes: Math.round((shift.end - shift.start) * 60) };
}

module.exports = {
  lastFinishedShift,
  DEFAULT_TIMEZONE,
  SHIFT_KEYS,
  SHIFTS,
  STARTER_SHIFTS,
  MAX_SHIFTS,
  isShiftKey,
  newShiftKey,
  getFacilityTimezone,
  DEFAULT_WEEK_STARTS_ON,
  isValidWeekStart,
  getWeekStartsOn,
  weekStartName,
  startOfPlantWeek,
  getShifts,
  isValidShifts,
  shiftAt,
  applyFacilitySettings,
  onTimezoneChange,
  isValidTimezone,
  getShiftKeyForHour,
  plantClock,
  currentShift,
  plantToday,
  calendarDay,
  endOfPlantDay,
  daysBetween,
  weekdayOf,

  facility: {
    get timezone() { return currentTimezone; },
    get displayName() { return zoneDisplayName(currentTimezone); },
    shifts: SHIFTS,

    // Business hours
    businessHours: {
      start: 6,   // 6:00 AM
      end: 18,    // 6:00 PM
      days: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'],
      includesSaturday: false,
      includesSunday: false
    },
    
    // Maintenance windows (in facility timezone)
    maintenanceWindows: {
      daily: {
        start: 5,   // 5:00 AM
        end: 6      // 6:00 AM
      },
      weekly: {
        day: 'Sunday',
        start: 6,   // 6:00 AM
        end: 12     // 12:00 PM
      }
    }
  },
  
  // Date/time formatting preferences
  formats: {
    // Display formats
    display: {
      dateTime: 'MM/DD/YYYY hh:mm A',
      dateTimeWithZone: 'MM/DD/YYYY hh:mm A z',
      date: 'MM/DD/YYYY',
      time: 'hh:mm A',
      timeWithZone: 'hh:mm A z',
      month: 'MMMM YYYY',
      shortDate: 'MMM D',
      shortDateTime: 'MMM D, h:mm A'
    },
    
    // API formats (always use ISO)
    api: {
      dateTime: 'YYYY-MM-DDTHH:mm:ss.SSSZ',
      date: 'YYYY-MM-DD'
    },
    
    // Input formats (for HTML inputs)
    input: {
      date: 'YYYY-MM-DD',
      dateTime: 'YYYY-MM-DDTHH:mm',
      time: 'HH:mm'
    }
  },
  
  // Validation rules
  validation: {
    // Preventive maintenance
    maintenance: {
      maxFutureDays: 180,      // Can schedule up to 6 months out
      overdueThresholdDays: 7, // Task becomes critical after 7 days overdue
      warningDays: 3           // Show warning 3 days before due
    },
    
    // Safety incidents
    safety: {
      maxPastDays: 365,        // Can report incidents up to 1 year old
      reportingDeadlineHours: 24 // Must report within 24 hours
    },
    
    // Changeovers
    changeover: {
      maxFutureDays: 30,       // Can schedule up to 30 days out
      minNoticeeHours: 2,      // Minimum 2 hours notice
      maxDurationHours: 8      // Maximum expected changeover duration
    }
  },
  
  // Feature flags for timezone handling
  features: {
    autoConvertDates: true,        // Automatically convert dates in middleware
    validateDateRanges: true,      // Validate date ranges in middleware
    addFormattedDates: true,       // Add formatted dates to API responses
    includTimezoneInResponse: true, // Include timezone info in API responses
    logTimezoneConversions: false  // Log all timezone conversions
  },
  
  // Error messages
  errorMessages: {
    invalidDate: 'Invalid date format',
    dateInPast: 'Date cannot be in the past',
    dateInFuture: 'Date cannot be in the future',
    dateTooFarPast: 'Date is too far in the past',
    dateTooFarFuture: 'Date is too far in the future',
    outsideBusinessHours: 'Time must be within business hours',
    invalidShift: 'Invalid shift specified'
  }
};
