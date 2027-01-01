// services/crewService.js
// What the plant's crews say about time: the shift a crew works on a day, the crews on a
// shift, the crew to stamp on an issue, and the hours a person was due to work on a day.
// Everything that asks "who is on" asks here. The answers come from each crew's own pattern
// (models/Crew.js) and the plant's shifts; nothing here knows who actually came in.

const Crew = require('../models/Crew');
const { APIError } = require('../utils/APIError');
const { SHIFTS, shiftAt, daysBetween, weekdayOf } = require('../config/timezone.config');

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** The plant's crews, in its order */
const list = () => Crew.find({}).select('name names shift pattern order').sort({ order: 1, name: 1 }).lean();

/**
 * The key of the shift a crew works on a calendar day, or null for a day off.
 * @param {{ shift?: string, pattern?: { startsOn?: string, days?: Array<string|null> } }} crew
 * @param {string} day - YYYY-MM-DD, the day the shift starts
 */
function worksOn(crew, day) {
  const days = crew.pattern?.days;
  if (days?.length && crew.pattern.startsOn) {
    const index = ((daysBetween(crew.pattern.startsOn, day) % days.length) + days.length) % days.length;
    const key = days[index];
    return key && SHIFTS[key] ? key : null;
  }
  // No pattern: on its shift whenever that shift runs
  return crew.shift && SHIFTS[crew.shift]?.days.includes(weekdayOf(day)) ? crew.shift : null;
}

/**
 * The crews that work a shift on a day, in the plant's order: the ones whose pattern puts
 * them on it, less the ones the plant's calendar gives that day off (a holiday, a shutdown).
 */
async function crewsOn(shiftKey, day) {
  const crews = (await list()).filter(crew => worksOn(crew, day) === shiftKey);
  if (!crews.length) return crews;
  // (asked for here: the calendar reads the crews)
  const closing = await require('./calendarService').entriesOn(day);
  if (!closing.length) return crews;
  const { isFor } = require('./calendarService');
  return crews.filter(crew => !closing.some(entry => isFor(entry, { crew: crew._id })));
}

/**
 * The shift running at a moment and the crews its day belongs to.
 * @returns {Promise<{ shift: { key: string, name: string }|null, date: string, crews: object[] }>}
 */
async function on(date = new Date()) {
  const { key, name, date: day } = shiftAt(date);
  return { shift: key ? { key, name } : null, date: day, crews: key ? await crewsOn(key, day) : [] };
}

/**
 * The crew to stamp on something that happened at a moment: the one crew the patterns say
 * was on. With no crew on, or more than one on the same shift, the calendar cannot say whose
 * it was, and nothing is stamped.
 * @returns {Promise<{ item: object, name: string, names?: object }|undefined>}
 */
async function stampFor(date = new Date()) {
  const { crews } = await on(date);
  if (crews.length !== 1) return undefined;
  const [crew] = crews;
  return { item: crew._id, name: crew.name, names: crew.names };
}

/**
 * The minutes a person was due to work on a day: the paid length of the shift their crew's
 * pattern puts them on, or of their own shift on a day it runs. 0 for a day off and for a
 * day the plant's calendar closes for them; null for a person with neither a crew nor a
 * shift, of whom the app cannot say.
 * @param {{ crew?: object, shift?: string }} person - crew as the crew itself, or its id
 * @param {string} day - YYYY-MM-DD
 */
async function minutesDue(person, day, { ignoreClosed = false } = {}) {
  let key = null;
  let crewId = null;
  if (person.crew) {
    const crew = person.crew.name !== undefined ? person.crew : await Crew.findById(person.crew).lean();
    if (!crew) return null;
    crewId = crew._id;
    key = worksOn(crew, day);
  } else if (person.shift) {
    key = SHIFTS[person.shift]?.days.includes(weekdayOf(day)) ? person.shift : null;
  } else {
    return null;
  }
  if (!key) return 0;
  // A holiday or a shutdown that is for them: the day is not one they were due (HR books a
  // shutdown by asking what they would have been due without it)
  if (ignoreClosed) return SHIFTS[key].paidMinutes;
  const closed = await require('./calendarService').closedFor(day, { crew: crewId });
  return closed.length ? 0 : SHIFTS[key].paidMinutes;
}

/**
 * What a crew holds beside its name, from a request: one shift, or a pattern, or neither.
 * Throws in words when it names a shift the plant does not have.
 */
function whenItWorks({ shift, pattern } = {}) {
  const known = key => Boolean(SHIFTS[key]);
  if (pattern?.days?.length) {
    if (!DAY.test(pattern.startsOn || '')) throw APIError.validation('A pattern needs the date its first day falls on');
    if (pattern.days.length > Crew.MAX_PATTERN_DAYS) throw APIError.validation(`A pattern can be up to ${Crew.MAX_PATTERN_DAYS} days long`);
    const days = pattern.days.map(key => key || null);
    if (days.some(key => key !== null && !known(key))) throw APIError.validation('A pattern\'s days are each on one of the plant\'s shifts, or off');
    if (days.every(key => key === null)) throw APIError.validation('A pattern needs at least one day on a shift');
    return { shift: null, pattern: { startsOn: pattern.startsOn, days } };
  }
  if (shift && !known(shift)) throw APIError.validation('That shift is not one of the plant\'s shifts');
  return { shift: shift || null, pattern: undefined };
}

/** The crew a request names for a person, as its id; undefined for none. Refused when the plant has no such crew. */
async function idFrom(value) {
  if (!value) return undefined;
  const crew = await Crew.findById(value).select('_id').lean();
  if (!crew) throw APIError.validation('That crew is not one of the plant\'s crews');
  return crew._id;
}

/** The crews that name a shift: the plant cannot remove a shift a crew works */
async function namingShift(shiftKey) {
  return (await list()).filter(crew => crew.shift === shiftKey || crew.pattern?.days?.includes(shiftKey));
}

module.exports = { list, worksOn, crewsOn, on, stampFor, minutesDue, whenItWorks, idFrom, namingShift };
