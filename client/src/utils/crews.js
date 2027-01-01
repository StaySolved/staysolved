// client/src/utils/crews.js
// What a crew's pattern says, as the server works it out (services/crewService.js): the
// shift a crew works on a day, and its pattern in a few words. A crew is always on one
// shift (on the days that shift runs), or follows a pattern: a repeating run of days counted
// from a start date, each on one of the plant's shifts or off.

import { SHIFTS } from '../constants/facility';

const DAY_MS = 24 * 60 * 60 * 1000;
const atNoon = day => Date.parse(`${day}T12:00:00Z`);

/** A YYYY-MM-DD day a number of days after another */
export const dayAfter = (day, days) => new Date(atNoon(day) + days * DAY_MS).toISOString().slice(0, 10);

/**
 * The key of the shift a crew works on a calendar day, or null for a day off.
 * @param {{ shift?: string, pattern?: { startsOn?: string, days?: Array<string|null> } }} crew
 * @param {string} day - YYYY-MM-DD
 */
export function crewWorksOn(crew, day) {
  const days = crew.pattern?.days;
  if (days?.length && crew.pattern.startsOn) {
    const since = Math.round((atNoon(day) - atNoon(crew.pattern.startsOn)) / DAY_MS);
    const key = days[((since % days.length) + days.length) % days.length];
    return key && SHIFTS[key] ? key : null;
  }
  return crew.shift && SHIFTS[crew.shift]?.days.includes(new Date(atNoon(day)).getUTCDay()) ? crew.shift : null;
}

/** A pattern's days as runs of the same thing: [{ key: 'first', count: 4 }, { key: null, count: 4 }] */
export function patternRuns(days = []) {
  const runs = [];
  for (const key of days) {
    const last = runs[runs.length - 1];
    if (last && last.key === (key || null)) last.count += 1;
    else runs.push({ key: key || null, count: 1 });
  }
  return runs;
}

/**
 * What a crew works, in the person's language: "Always on Days", "4 on Days, 4 off", or
 * the words for a crew that has not been given either.
 * @param {object} crew
 * @param {function} t - the admin wording (crews.*)
 */
export function crewSays(crew, t) {
  const name = key => SHIFTS[key]?.name || key;
  if (crew.pattern?.days?.length) {
    return patternRuns(crew.pattern.days)
      .map(run => (run.key ? t('crews.runOn', { count: run.count, shift: name(run.key) }) : t('crews.runOff', { count: run.count })))
      .join(', ');
  }
  return crew.shift ? t('crews.alwaysOn', { shift: name(crew.shift) }) : t('crews.noPattern');
}
