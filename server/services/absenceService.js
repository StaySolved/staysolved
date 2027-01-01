// services/absenceService.js
// Who is absent on a shift (models/Absence.js): the people the plant's crews and shifts say
// were due on it, the tick a supervisor sets on one of them, and whether a person is away
// at a moment. Everything that asks "is this person away" asks here. Nothing here counts a
// person's absences over time: the tick is that shift's, and stays with it.

const moment = require('moment-timezone');
const Absence = require('../models/Absence');
const User = require('../models/User');
const crewService = require('./crewService');
const calendarService = require('./calendarService');
const { APIError } = require('../utils/APIError');
const { SHIFTS, shiftAt, weekdayOf, plantToday, getFacilityTimezone, daysBetween } = require('../config/timezone.config');

// A tick can be set, or taken back, for a shift of the last month: a correction, not a plan
const DAYS_BACK = 31;

/**
 * The people due on a shift on a day, by name: the members of the crews whose pattern puts
 * them on it (less a crew the calendar gives the day off), and the people on that shift
 * with no crew when the shift runs that day and the plant is not closed. People on record
 * with no sign-in count; wall displays, erased people and accounts ended before that day do not.
 * @returns {Promise<Array<{ _id: object, name: string, crew: { name: string }|null }>>}
 */
async function dueOn(shiftKey, day) {
  const shift = SHIFTS[shiftKey];
  if (!shift) return [];
  const crews = await crewService.crewsOn(shiftKey, day);
  const runs = shift.days.includes(weekdayOf(day)) && !(await calendarService.closedFor(day)).length;
  const who = [
    ...(crews.length ? [{ crew: { $in: crews.map(crew => crew._id) } }] : []),
    ...(runs ? [{ shift: shiftKey, crew: null }] : [])
  ];
  if (!who.length) return [];
  const people = await User.find({ $or: who, isDisplayAccount: { $ne: true }, anonymisedAt: null })
    .select('name crew endsOn').populate('crew', 'name names').sort({ name: 1 }).lean();
  return people.filter(person => !person.endsOn || person.endsOn >= day)
    .map(person => ({ _id: person._id, name: person.name, crew: person.crew ? { name: person.crew.name, names: person.crew.names } : null }));
}

/**
 * A shift's people with who is absent, for its report.
 * @returns {Promise<{ people: object[], absent: object[] }>} people: everyone due, each with
 *   absent: { from } or null; absent: the ones ticked ({ _id, name, from }), by name
 */
async function forShift(day, shiftKey) {
  const [due, ticks] = await Promise.all([
    dueOn(shiftKey, day),
    Absence.find({ shiftDate: day, shiftKey }).populate('person', 'name').lean()
  ]);
  const ticked = new Map(ticks.filter(tick => tick.person).map(tick => [String(tick.person._id), tick]));
  const people = due.map(person => ({ ...person, absent: ticked.has(String(person._id)) ? { from: ticked.get(String(person._id)).from, kind: ticked.get(String(person._id)).kind || '' } : null }));
  // (someone ticked and since moved to another crew still shows as absent on that shift's report)
  const absent = [...ticked.values()].map(tick => ({ _id: tick.person._id, name: tick.person.name, from: tick.from, kind: tick.kind || '' }))
    .sort((a, b) => a.name.localeCompare(b.name));
  return { people, absent };
}

/** The shift's day must be one a tick can be set for: not ahead of today, and not long gone */
function refuseBadDay(day) {
  const back = daysBetween(day, plantToday());
  if (back < 0) throw APIError.validation('A person is marked absent for a shift that has come, not one ahead');
  if (back > DAYS_BACK) throw APIError.validation(`A shift of more than ${DAYS_BACK} days ago is not changed`);
}

/** "10:30" on a shift's day as a moment: after midnight of an overnight shift it is the next day */
function momentIn(shiftKey, day, time) {
  const shift = SHIFTS[shiftKey];
  const [hours, minutes] = time.split(':').map(Number);
  let at = hours + minutes / 60;
  if (at < shift.start) at += 24;
  if (at < shift.start || at >= shift.end) throw APIError.validation(`${time} is not inside ${shift.name}`);
  return moment.tz(day, 'YYYY-MM-DD', getFacilityTimezone()).startOf('day').add(Math.round(at * 60), 'minutes').toDate();
}

/**
 * Set the tick: this person was absent for the shift, or from a time in it.
 * @param {object} tick
 * @param {string} tick.day - the day the shift started, YYYY-MM-DD
 * @param {string} tick.shiftKey
 * @param {string} tick.personId
 * @param {string} [tick.from] - "HH:MM" in the plant; none: the whole shift
 * @param {string} tick.byUserId
 */
async function mark({ day, shiftKey, personId, from = '', byUserId, kind, user = null }) {
  if (!SHIFTS[shiftKey]) throw APIError.validation('That shift is not one of the plant\'s shifts');
  refuseBadDay(day);
  const due = await dueOn(shiftKey, day);
  const person = due.find(one => String(one._id) === String(personId));
  if (!person) throw APIError.validation('That person was not due on that shift that day');
  const since = from ? momentIn(shiftKey, day, from) : null;
  const tick = await Absence.findOneAndUpdate(
    { person: person._id, shiftDate: day, shiftKey },
    { $set: { from: since, shiftName: SHIFTS[shiftKey].name, markedBy: byUserId } },
    { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true }
  );
  // With HR on, the tick says its kind and becomes leave of the plant's type for it (services/leaveService.js)
  if (kind !== undefined && await require('./plantSettingsService').isModuleOn('hr')) await require('./leaveService').chargeAbsence(tick, kind, user);
  return { person, from: since };
}

/** Take the tick back */
async function unmark({ day, shiftKey, personId }) {
  refuseBadDay(day);
  // What the tick became in HR is given back
  const tick = await Absence.findOne({ person: personId, shiftDate: day, shiftKey });
  if (tick?.leaveLines?.length) await require('./leaveService').returnAbsence(tick);
  // Its attendance points are taken back, and kept
  if (tick?.kind) { tick.kind = ''; await require('./attendancePointService').forAbsence(tick, null); }
  const removed = await Absence.deleteOne({ person: personId, shiftDate: day, shiftKey });
  return removed.deletedCount > 0;
}

/**
 * Whether a person is away at a moment: ticked absent for the shift running then, for the
 * whole of it or from a time that has come.
 */
async function isAway(personId, at = new Date()) {
  const { key, date } = shiftAt(at);
  if (!key) return false;
  const tick = await Absence.findOne({ person: personId, shiftDate: date, shiftKey: key }).select('from').lean();
  return Boolean(tick) && (!tick.from || tick.from <= at);
}

module.exports = { dueOn, forShift, mark, unmark, isAway, DAYS_BACK };
