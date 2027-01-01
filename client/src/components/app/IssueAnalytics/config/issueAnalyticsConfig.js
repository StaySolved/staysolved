// client/src/components/app/IssueAnalytics/config/issueAnalyticsConfig.js
// Date ranges, URL filter keys and formatting for Issue Analytics.


import { addDays, plantDay, plantMidnight } from '../../../../utils/timezone/timezoneUtils';

// Labels: analytics.json issues.ranges
export const RANGE_OPTIONS = [
  { value: '7' },
  { value: '28' },
  { value: '90' },
  { value: '365' },
  { value: 'custom' }
];

export const DEFAULT_RANGE = '28';

// Filters live in the URL so a view can be shared: ?range=&from=&to=&line=&station=&shift=&runs=
// runs=trial shows the issues of trial runs only: every other view leaves them out
export const FILTER_DEFAULTS = { range: DEFAULT_RANGE, from: '', to: '', line: '', station: '', shift: '', runs: '' };
export const TRIAL_RUNS = 'trial';

// Bars shown in a Pareto chart; the running share still counts every group
export const PARETO_MAX_BARS = 12;

/**
 * Start and end (ISO) for the API, whole days in plant time.
 * Presets end now; custom dates run from the start of `from` to the end of `to`.
 * @returns {{ startDate: string, endDate: string } | null} null while custom dates are incomplete
 */
export const getRangeDates = ({ range, from, to }) => {
  if (range === 'custom') {
    if (!from || !to) return null;
    const day = /^\d{4}-\d{2}-\d{2}$/;
    if (!day.test(from) || !day.test(to)) return null;
    const start = plantMidnight(from);
    const end = plantMidnight(addDays(to, 1));
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end <= start) return null;
    return { startDate: start.toISOString(), endDate: end.toISOString() };
  }
  const days = Number(range) || Number(DEFAULT_RANGE);
  const start = plantMidnight(addDays(plantDay(new Date()), -(days - 1)));
  return { startDate: start.toISOString(), endDate: new Date().toISOString() };
};

/** Minutes as "45m", "3h 20m" or "2d 5h"; "—" when there is no value. */
export const formatMinutes = (minutes) => {
  if (minutes === null || minutes === undefined) return '—';
  if (minutes < 1) return '<1m';
  const total = Math.round(minutes);
  const days = Math.floor(total / 1440);
  const hours = Math.floor((total % 1440) / 60);
  const mins = total % 60;
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${mins}m`;
  return `${mins}m`;
};

/**
 * Whether a root cause's fixes held, in words: how many came back, and how many are so new
 * that they could still come back (never counted as held).
 * @param {Function} t - of the "analytics" texts
 * @param {{ count: number, cameBack?: number, tooNew?: number, days?: number }} fixes - days:
 *   the plant's days within which a return counts (the rule cameBackDays)
 */
export const heldSays = (t, { count, cameBack = 0, tooNew = 0, days = 7 }) => {
  if (cameBack > 0) {
    const says = t('issues.cameBackOf', { cameBack, count, days });
    return tooNew > 0 ? t('issues.alsoTooNew', { says, tooNew }) : says;
  }
  if (tooNew === 0) return t('issues.allHeld', { count });
  return tooNew < count ? t('issues.someTooNew', { count, held: count - tooNew, tooNew }) : t('issues.allTooNew', { count });
};

/**
 * The API's parameters for the page's filters (the charts and the issues behind a bar
 * send the same ones), or null while custom dates are incomplete.
 */
export function toApiParams({ range, from, to, line, station, shift, runs }) {
  const dates = getRangeDates({ range, from, to });
  if (!dates) return null;
  return {
    ...dates,
    ...(line && { lineId: line }),
    ...(station && { stationId: station }),
    ...(shift && { shift }),
    ...(runs === TRIAL_RUNS && { runs })
  };
}
