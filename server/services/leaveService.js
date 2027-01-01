// services/leaveService.js
// HR and leave, the one writer of models/LeaveLine.js.
//
// A leave type is the plant's (list "leave_types"), with what it is in its extra. A balance is
// the sum of the person's ledger lines for a type counted against a balance; every change is a
// line (opening, earned, taken, returned, carried, expired, corrected with a reason). Kept in
// minutes, shown as hours. The app knows no country's leave law: the plant enters its own rules.

const LeaveLine = require('../models/LeaveLine');
const User = require('../models/User');
const { APIError } = require('../utils/APIError');
const listService = require('./listService');

const ID = /^[a-f0-9]{24}$/i;
const me = user => ({ person: user.id, name: user.name || '' });
const minutesFrom = (hours, what) => {
  const number = Number(hours);
  if (!Number.isFinite(number) || Math.abs(number) > 10000) throw APIError.validation(`${what} is a number of hours`);
  return Math.round(number * 60);
};

async function typeOf(key) {
  const entry = (await listService.byKey('leave_types')).get(key);
  if (!entry) throw APIError.validation('That leave type is not one of the plant\'s');
  return entry;
}

async function personOf(id) {
  const person = ID.test(String(id || '')) && await User.findOne({ _id: id, deletedAt: null }).select('name email badgeNumber hrGroup crew shift').lean();
  if (!person) throw APIError.notFound('That person was not found');
  return person;
}

/** Whether a person may see another's balances: their own always, others with the permission */
function maySee(user, personId) {
  return String(user.id) === String(personId) || user.hasPermission('VIEW_LEAVE_BALANCES') || user.hasPermission('MANAGE_LEAVE');
}

/** A person's balance of each type kept against a balance, at a day (default now): [{ type, name, minutes }] */
async function balances(personId, at = new Date()) {
  const types = [...(await listService.byKey('leave_types')).values()].filter(type => type.extra?.balance && type.switchedOffAt == null);
  const sums = await LeaveLine.aggregate([
    { $match: { person: new (require('mongoose').Types.ObjectId)(String(personId)), type: { $in: types.map(type => type.key) }, at: { $lte: at } } },
    { $group: { _id: '$type', minutes: { $sum: '$minutes' } } }
  ]);
  const of = new Map(sums.map(row => [row._id, row.minutes]));
  return types.map(type => ({ type: type.key, name: type.name, names: type.names, minutes: of.get(type.key) || 0 }));
}

/** A person's ledger, newest first, for one type or all */
async function ledger(personId, type = null) {
  return LeaveLine.find({ person: personId, ...(type && { type }) }).sort({ at: -1, createdAt: -1 }).limit(500).lean();
}

/** Write a line (the other parts of HR write through this) */
async function write(line) {
  const type = await typeOf(line.type);
  if (!LeaveLine.KINDS.includes(line.kind)) throw APIError.validation('That is not a kind of ledger line');
  return LeaveLine.create({ ...line, type: type.key });
}

/** Correct a balance by hand: { type, hours (signed), reason, note? } — whoever manages leave */
async function correct(personId, sent, user) {
  await personOf(personId);
  const reason = typeof sent?.reason === 'string' ? sent.reason : '';
  if (!(await listService.byKey('hr_correction_reasons')).has(reason)) throw APIError.validation('Give one of the plant\'s reasons for the correction');
  const minutes = minutesFrom(sent.hours, 'The correction');
  if (!minutes) throw APIError.validation('A correction is more or fewer hours, not none');
  return write({ person: personId, type: sent.type, kind: 'corrected', minutes, at: new Date(), reason, note: typeof sent.note === 'string' ? sent.note.trim().slice(0, 500) : '', by: me(user) });
}

/** A person's group (a key of "hr_groups"), or none */
async function setGroup(personId, group, user) {
  await personOf(personId);
  if (group && !(await listService.byKey('hr_groups')).has(group)) throw APIError.validation('That group is not one of the plant\'s');
  await User.updateOne({ _id: personId }, { $set: { hrGroup: group || '' } });
  return { person: personId, hrGroup: group || '', by: user.id };
}

/**
 * Opening balances from a file's rows: [{ person: email, badge number or name, type, hours, at? }].
 * With `check`, each row is answered and nothing is written. A person and type that already
 * have an opening line are refused, so a file brought in twice adds nothing twice.
 */
async function openings(rows, { check = false } = {}, user) {
  if (!Array.isArray(rows) || !rows.length || rows.length > 2000) throw APIError.validation('Send 1 to 2000 rows');
  const types = await listService.byKey('leave_types');
  const answered = [];
  for (const [index, row] of rows.entries()) {
    const who = String(row?.person || '').trim();
    const person = who && await User.findOne({ deletedAt: null, $or: [{ email: who.toLowerCase() }, { badgeNumber: who }, { name: who }] }).select('_id name').lean();
    const type = types.get(String(row?.type || '').trim());
    let problem = null;
    let minutes = 0;
    try { minutes = minutesFrom(row?.hours, 'The balance'); } catch (error) { problem = error.message; }
    if (!person) problem = 'No such person';
    else if (!type || !type.extra?.balance) problem = 'Not a leave type kept against a balance';
    else if (await LeaveLine.exists({ person: person._id, type: type.key, kind: 'opening' })) problem = 'Has an opening balance already';
    const at = row?.at ? new Date(row.at) : new Date();
    if (!problem && Number.isNaN(at.getTime())) problem = 'Not a day';
    answered.push({ row: index + 1, person: person?.name || who, type: type?.key || row?.type, hours: minutes / 60, problem });
    if (!problem && !check) await LeaveLine.create({ person: person._id, type: type.key, kind: 'opening', minutes, at, by: me(user) });
  }
  return { rows: answered, written: check ? 0 : answered.filter(one => !one.problem).length };
}

/** Give back the leave an absent tick became (its lines returned), where it became any */
async function returnAbsence(absence) {
  const lines = await LeaveLine.find({ _id: { $in: absence.leaveLines || [] } }).lean();
  for (const line of lines) await write({ person: line.person, type: line.type, kind: 'returned', minutes: -line.minutes, at: line.at, note: 'The absent tick changed' });
  return lines.length;
}

/**
 * An absent tick says its kind (HR on): it becomes leave of the type the plant chose for that
 * kind, for the shift's paid time or what was left of it from the time it says, with no
 * approval step. A tick changed gives back what it became before. Returns the lines written.
 */
async function chargeAbsence(absence, kindKey, user) {
  const { SHIFTS } = require('../config/timezone.config');
  await returnAbsence(absence);
  const kind = kindKey ? (await listService.byKey('absence_kinds')).get(kindKey) : null;
  if (kindKey && !kind) throw APIError.validation('That kind of absence is not one of the plant\'s');
  absence.kind = kind ? kind.key : '';
  absence.leaveLines = [];
  const typeKey = kind?.extra?.leaveType;
  if (typeKey) {
    const shift = SHIFTS[absence.shiftKey];
    let minutes = shift?.paidMinutes || 0;
    if (absence.from && shift) {
      // (the shift's start in the plant's own time, as the tick's moment is: services/absenceService.js)
      const { getFacilityTimezone } = require('../config/timezone.config');
      const shiftStart = require('moment-timezone').tz(absence.shiftDate, 'YYYY-MM-DD', getFacilityTimezone()).startOf('day').add(Math.round(shift.start * 60), 'minutes').valueOf();
      const startsAt = new Date(absence.from).getTime();
      const length = (shift.end - shift.start) * 3600 * 1000;
      const left = Math.max(0, Math.min(1, 1 - ((startsAt - shiftStart) / length)));
      minutes = Math.round(minutes * left);
    }
    if (minutes > 0) {
      const line = await write({ person: absence.person, type: typeKey, kind: 'taken', minutes: -minutes, at: new Date(`${absence.shiftDate}T12:00:00Z`), note: `Unplanned: ${kind.name}`, by: user ? { person: user.id, name: user.name || '' } : undefined });
      absence.leaveLines = [line._id];
    }
  }
  await absence.save();
  // Attendance points follow the kind, where the plant has them on (services/attendancePointService.js)
  await require('./attendancePointService').forAbsence(absence, user);
  return absence.leaveLines;
}

/**
 * Book a shutdown on the plant's calendar as leave (whoever manages leave): for each person in
 * the groups HR's settings name, each day they would have been due, of the type they name.
 * The people who work through it are left out. Once per shutdown and person.
 * sent: { type, groups, except?: [person ids], noBalance?: 'negative' | 'skip' }
 */
async function bookShutdown(entryId, sent, user) {
  const entry = ID.test(String(entryId || '')) && await require('../models/CalendarEntry').findById(entryId).lean();
  if (!entry || entry.kind !== 'shutdown') throw APIError.notFound('That shutdown was not found');
  const type = await typeOf(sent?.type);
  const groups = Array.isArray(sent.groups) ? sent.groups : [];
  const known = await listService.byKey('hr_groups');
  if (!groups.length || groups.some(group => !known.has(group))) throw APIError.validation('Say which of the plant\'s groups it is charged to');
  const except = new Set((sent.except || []).map(String));
  const crewService = require('./crewService');
  const marker = `shutdown:${entry._id}`;
  const people = await User.find({ hrGroup: { $in: groups }, deletedAt: null }).select('_id name crew shift').lean();
  const booked = [];
  const skipped = [];
  for (const person of people) {
    if (except.has(String(person._id)) || await LeaveLine.exists({ person: person._id, marker })) continue;
    const days = [];
    for (let at = new Date(`${entry.from}T12:00:00Z`); at.toISOString().slice(0, 10) <= entry.to; at = new Date(at.getTime() + 86400000)) {
      const day = at.toISOString().slice(0, 10);
      const due = await crewService.minutesDue(person, day, { ignoreClosed: true });
      if (due) days.push({ day, minutes: due });
    }
    const minutes = days.reduce((sum, one) => sum + one.minutes, 0);
    if (!minutes) continue;
    if (type.extra?.balance && sent.noBalance === 'skip') {
      const there = (await balances(person._id, new Date(`${entry.from}T23:59:59Z`))).find(one => one.type === type.key)?.minutes || 0;
      if (there < minutes) { skipped.push(person.name); continue; }
    }
    for (const one of days) await LeaveLine.create({ person: person._id, type: type.key, kind: 'taken', minutes: -one.minutes, at: new Date(`${one.day}T12:00:00Z`), marker, note: `Shutdown: ${entry.name}`, by: { person: user.id, name: user.name || '' } });
    booked.push(person.name);
  }
  return { booked, skipped };
}

module.exports = { balances, ledger, write, correct, setGroup, openings, maySee, typeOf, personOf, minutesFrom, chargeAbsence, returnAbsence, bookShutdown };
