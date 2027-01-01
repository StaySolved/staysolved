// client/src/i18n/format.js
// Dates, times and numbers in the person's language and the plant's timezone.
// Use these instead of toLocaleString(), moment().format() or hand-built strings, as each
// screen's text moves into the language files.

import i18n from './index';
import { FACILITY_TIMEZONE } from '../constants/facility';

// Named styles, so screens ask for a kind of date rather than build one
const STYLES = {
  date: {},                                                       // 11/21/2026
  shortDate: { month: 'short', day: 'numeric' },                  // Nov 21
  weekday: { weekday: 'short', month: 'short', day: 'numeric' },  // Sat, Nov 21
  longDate: { month: 'short', day: 'numeric', year: 'numeric' },  // Nov 21, 2026
  monthYear: { month: 'long', year: 'numeric' },                  // November 2026
  fullDate: { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }, // Saturday, November 21, 2026
  time: { hour: 'numeric', minute: '2-digit' },                   // 2:30 PM
  dateTime: { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' } // Nov 21, 2:30 PM
};

/**
 * A date in the plant's timezone, e.g. formatDate(issue.createdAt, 'dateTime')
 * @param {Date|string|number} value
 * @param {keyof STYLES} [style]
 */
export function formatDate(value, style = 'date') {
  if (value === null || value === undefined || value === '') return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat(i18n.language, { timeZone: FACILITY_TIMEZONE, ...STYLES[style] }).format(date);
}

/**
 * A date-only value (a target date, kept as midnight UTC of that day) as that calendar day:
 * in the plant's timezone it would show a day early west of UTC
 */
export function formatDay(value, style = 'date') {
  if (value === null || value === undefined || value === '') return '';
  const date = new Date(typeof value === 'string' && value.length === 10 ? `${value}T00:00:00Z` : value);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat(i18n.language, { timeZone: 'UTC', ...STYLES[style] }).format(date);
}

/** A weekday's name in the person's language: weekdayName(0) is "Sunday", "domingo" */
export function weekdayName(day, width = 'long') {
  // Jan 7, 2024 was a Sunday
  return new Intl.DateTimeFormat(i18n.language, { weekday: width, timeZone: 'UTC' }).format(new Date(Date.UTC(2024, 0, 7 + day)));
}

/**
 * Today in the plant, as YYYY-MM-DD (for date pickers and date-only comparisons), or the
 * plant's calendar day of the moment given. Never new Date().toISOString().slice(0, 10):
 * that is the UTC day, which is tomorrow in the Americas every evening.
 */
export const plantToday = (date = new Date()) => new Date(date).toLocaleDateString('en-CA', { timeZone: FACILITY_TIMEZONE });

/** The plant's calendar day a number of days before (negative) or after today */
export const plantDayOffset = (days) => {
  const day = new Date(`${plantToday()}T12:00:00Z`);
  day.setUTCDate(day.getUTCDate() + days);
  return day.toISOString().slice(0, 10);
};

/** The time in the plant right now, as HH:mm (for time pickers) */
export const plantClockTime = () => new Date().toLocaleTimeString('en-GB', { timeZone: FACILITY_TIMEZONE, hour: '2-digit', minute: '2-digit' });

/** A number with the language's separators, e.g. 1,800 or 1.800 */
export function formatNumber(value, options) {
  return new Intl.NumberFormat(i18n.language, options).format(value);
}

/** How long ago: "12 min ago", "1h 5m ago", then the date */
export function timeAgo(value, now = new Date()) {
  const date = new Date(value);
  const minutes = Math.floor((now - date) / 60000);
  if (minutes < 60) return i18n.t('common:time.minutesAgo', { count: minutes });
  if (minutes < 1440) return i18n.t('common:time.hoursMinutesAgo', { hours: Math.floor(minutes / 60), minutes: minutes % 60 });
  // A day as the app writes one ("Nov 11"; with its year when it was another year), not 11/11/2026
  return formatDate(date, date.getFullYear() === now.getFullYear() ? 'shortDate' : 'longDate');
}
