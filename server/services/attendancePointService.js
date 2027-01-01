// services/attendancePointService.js
// Attendance points, the one writer of
// models/AttendancePoint.js. Their own switch inside HR (the rule "attendancePoints", off by
// default). Each kind of unplanned absence scores what the plant says; a kind marked protected
// never scores. A point drops off after the plant's days. Reaching the threshold makes an
// action for whom the person reports to, once per time it is reached, and decides nothing by
// itself. A point is taken back only by a correction that keeps it, with who and why.

const AttendancePoint = require('../models/AttendancePoint');
const { APIError } = require('../utils/APIError');
const ruleService = require('./ruleService');
const listService = require('./listService');

const DAY = 24 * 3600 * 1000;
const ID = /^[a-f0-9]{24}$/i;

/** A person's points that count now, and their sum */
async function live(personId, now = new Date()) {
  const points = await AttendancePoint.find({ person: personId, 'takenBack.at': null, dropsOffAt: { $gt: now } }).sort({ day: -1 }).lean();
  return { points, total: Math.round(points.reduce((sum, one) => sum + one.points, 0) * 100) / 100 };
}

/** Every point of a person, the dropped and taken back ones too, with where each came from */
async function all(personId) {
  const kinds = await listService.byKey('absence_kinds');
  const points = await AttendancePoint.find({ person: personId }).sort({ day: -1 }).lean();
  const now = new Date();
  return points.map(one => ({ ...one, kindName: kinds.get(one.kind)?.name || one.kind, counts: !one.takenBack?.at && new Date(one.dropsOffAt) > now }));
}

/** The threshold is reached: an action for whom the person reports to (once per crossing) */
async function crossed(personId, total) {
  const threshold = await ruleService.get('attendancePointsThreshold');
  if (!threshold || total < threshold) return null;
  const Action = require('../models/Action');
  const User = require('../models/User');
  const person = await User.findById(personId).select('name').lean();
  const opening = `Attendance: ${person.name} has reached `;
  const open = await Action.exists({ 'about.kind': null, what: new RegExp(`^${opening.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`), state: { $in: ['open', 'parked'] } });
  if (open) return null;
  const [manager] = await require('./peopleService').whoTheyReportTo(personId);
  if (!manager) return null;
  // Made through the one writer of actions, as the person it is for: theirs to own
  const as = { id: manager._id, name: manager.name, hasPermission: () => false };
  return require('./actionService').create({
    what: `${opening}${total} points (the plant's threshold is ${threshold}). Talk it through; the points decide nothing by themselves.`.slice(0, 500)
  }, as);
}

/**
 * An absent tick said its kind (or changed it): its points follow. What the tick scored before
 * is taken back, keeping it, and the kind's points are scored anew.
 */
async function forAbsence(absence, user) {
  if (!(await ruleService.get('attendancePoints'))) return null;
  const before = await AttendancePoint.find({ absence: absence._id, 'takenBack.at': null });
  for (const one of before) {
    one.takenBack = { by: user ? { person: user.id, name: user.name || '' } : undefined, at: new Date(), why: 'The absent tick changed' };
    await one.save();
  }
  const kind = absence.kind && (await listService.byKey('absence_kinds')).get(absence.kind);
  if (!kind || kind.extra?.protected || !(kind.extra?.points > 0)) return null;
  const days = await ruleService.get('attendancePointsDays');
  const at = new Date(`${absence.shiftDate}T12:00:00Z`);
  const point = await AttendancePoint.create({ person: absence.person, absence: absence._id, kind: kind.key, day: absence.shiftDate, points: kind.extra.points, dropsOffAt: new Date(at.getTime() + days * DAY) });
  await crossed(absence.person, (await live(absence.person)).total);
  return point;
}

/** Take a point back (whoever manages leave): it is kept, with who and why */
async function takeBack(id, why, user) {
  const point = ID.test(String(id)) && await AttendancePoint.findById(id);
  if (!point) throw APIError.notFound('That point was not found');
  if (point.takenBack?.at) throw APIError.conflict('It was taken back already', { reason: 'TAKEN_BACK' });
  const reason = typeof why === 'string' ? why.trim().slice(0, 300) : '';
  if (!reason) throw APIError.validation('Say why it is taken back');
  point.takenBack = { by: { person: user.id, name: user.name || '' }, at: new Date(), why: reason };
  await point.save();
  return point.toObject();
}

module.exports = { live, all, forAbsence, takeBack, crossed };
