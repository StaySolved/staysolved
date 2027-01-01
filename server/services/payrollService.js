// services/payrollService.js
// Hours for payroll, and who is off.
//
// A pay period is HR's setting (a week, two weeks, half a month, a month). Its export is the
// hours taken per person by pay code: the taken and returned lines dated in it, and any line
// dated in an earlier, closed period that came after that period was closed (a correction),
// marked as a change. Closing a period stamps the lines it sent, so nothing is sent twice.
// "Who is off": approved time off and unplanned leave, by crew, trade and area, the type said
// only where the leave type lets a supervisor see it or the person may see absences.

const LeaveLine = require('../models/LeaveLine');
const PayPeriod = require('../models/PayPeriod');
const HrSettings = require('../models/HrSettings');
const User = require('../models/User');
const { APIError } = require('../utils/APIError');
const listService = require('./listService');

const DAY = 24 * 3600 * 1000;
const iso = date => date.toISOString().slice(0, 10);
const noon = day => new Date(`${day}T12:00:00Z`);

/** The pay period a day is in: { start, end } (YYYY-MM-DD, end inclusive) */
function periodOf(day, settings) {
  const { length = 'two_weeks', anchor = '2026-01-05' } = settings?.payPeriod || {};
  const at = noon(day);
  if (length === 'month') {
    const start = new Date(Date.UTC(at.getUTCFullYear(), at.getUTCMonth(), 1, 12));
    const end = new Date(Date.UTC(at.getUTCFullYear(), at.getUTCMonth() + 1, 0, 12));
    return { start: iso(start), end: iso(end) };
  }
  if (length === 'half_month') {
    const first = at.getUTCDate() <= 15;
    const start = new Date(Date.UTC(at.getUTCFullYear(), at.getUTCMonth(), first ? 1 : 16, 12));
    const end = first ? new Date(Date.UTC(at.getUTCFullYear(), at.getUTCMonth(), 15, 12)) : new Date(Date.UTC(at.getUTCFullYear(), at.getUTCMonth() + 1, 0, 12));
    return { start: iso(start), end: iso(end) };
  }
  const days = length === 'week' ? 7 : 14;
  const offset = Math.floor((at - noon(anchor)) / DAY);
  const start = new Date(noon(anchor).getTime() + Math.floor(offset / days) * days * DAY);
  return { start: iso(start), end: iso(new Date(start.getTime() + (days - 1) * DAY)) };
}

/** A period's rows: [{ person, name, payCode, type, hours, change: bool, day? }] */
async function exportOf(day) {
  const settings = await HrSettings.get();
  const period = periodOf(day, settings);
  const types = await listService.byKey('leave_types');
  const closed = await PayPeriod.findOne({ start: period.start }).lean();
  const from = noon(period.start);
  const to = new Date(noon(period.end).getTime() + DAY / 2);
  const inPeriod = await LeaveLine.find({ kind: { $in: ['taken', 'returned'] }, at: { $gte: from, $lt: to }, ...(closed ? { paidIn: period.start } : { paidIn: '' }) }).lean();
  // Corrections to earlier closed periods, not yet sent
  const late = closed ? [] : await LeaveLine.find({ kind: { $in: ['taken', 'returned'] }, at: { $lt: from }, paidIn: '', createdAt: { $gte: new Date(Date.now() - 400 * DAY) } }).lean();
  const people = new Map((await User.find({ _id: { $in: [...inPeriod, ...late].map(line => line.person) } }).select('name badgeNumber').lean()).map(one => [String(one._id), one]));
  const rows = new Map();
  for (const [line, change] of [...inPeriod.map(one => [one, false]), ...late.map(one => [one, true])]) {
    const type = types.get(line.type);
    const key = `${line.person}:${line.type}:${change}`;
    const row = rows.get(key) || { person: String(line.person), name: people.get(String(line.person))?.name || '', badge: people.get(String(line.person))?.badgeNumber || '', type: line.type, payCode: type?.extra?.payCode || line.type, paid: type?.extra?.paid !== false, minutes: 0, change };
    row.minutes += -line.minutes;
    rows.set(key, row);
  }
  return { period, closed: Boolean(closed), rows: [...rows.values()].filter(row => row.minutes !== 0).map(row => ({ ...row, hours: Math.round(row.minutes / 6) / 10 })) };
}

/** Close a period once it is sent: its lines (and the corrections it carried) are stamped */
async function close(day, user) {
  const settings = await HrSettings.get();
  const period = periodOf(day, settings);
  if (await PayPeriod.exists({ start: period.start })) throw APIError.conflict('That period is closed already', { reason: 'CLOSED' });
  if (period.end >= iso(new Date())) throw APIError.conflict('A period is closed once it has ended', { reason: 'NOT_ENDED' });
  const from = noon(period.start);
  const to = new Date(noon(period.end).getTime() + DAY / 2);
  const stamped = await LeaveLine.updateMany({ kind: { $in: ['taken', 'returned'] }, at: { $lt: to }, paidIn: '' }, { $set: { paidIn: period.start } });
  await PayPeriod.create({ start: period.start, end: period.end, closedAt: new Date(), closedBy: { person: user.id, name: user.name || '' }, lines: stamped.modifiedCount });
  return { period, lines: stamped.modifiedCount, from };
}

/** Who is off between two days: [{ person, name, crew, trades, areas, day, minutes, says }] */
async function whoIsOff(from, to, user) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(from || '')) || !/^\d{4}-\d{2}-\d{2}$/.test(String(to || '')) || to < from) throw APIError.validation('Say the days as YYYY-MM-DD');
  const types = await listService.byKey('leave_types');
  const lines = await LeaveLine.find({ kind: 'taken', at: { $gte: noon(from), $lt: new Date(noon(to).getTime() + DAY / 2) } }).lean();
  const returned = new Set((await LeaveLine.find({ kind: 'returned', at: { $gte: noon(from), $lt: new Date(noon(to).getTime() + DAY / 2) } }).lean()).map(line => `${line.person}:${iso(line.at)}:${line.type}:${-line.minutes}`));
  const people = new Map((await User.find({ _id: { $in: lines.map(line => line.person) } }).select('name crew trades areas').populate('crew', 'name').populate('trades', 'name').populate('areas', 'name').lean()).map(one => [String(one._id), one]));
  const seesKinds = user.hasPermission('SEE_ABSENCES') || user.hasPermission('VIEW_HR_RECORDS');
  return lines
    .filter(line => !returned.has(`${line.person}:${iso(line.at)}:${line.type}:${line.minutes}`))
    .map((line) => {
      const person = people.get(String(line.person));
      const type = types.get(line.type);
      const sayType = seesKinds || type?.extra?.supervisorSees === 'type';
      return {
        person: String(line.person), name: person?.name || '', crew: person?.crew?.name || '', trades: (person?.trades || []).map(one => one.name), areas: (person?.areas || []).map(one => one.name),
        day: iso(line.at), minutes: -line.minutes, says: sayType ? (type?.name || line.type) : null
      };
    })
    .sort((a, b) => a.day.localeCompare(b.day) || a.name.localeCompare(b.name));
}

/** Absence by month: hours taken of each type, the last so many months; the types only for whoever may see absences */
async function byMonth(months, user) {
  const count = Math.min(Math.max(Number(months) || 12, 1), 36);
  const since = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth() - count + 1, 1));
  const rows = await LeaveLine.aggregate([
    { $match: { kind: { $in: ['taken', 'returned'] }, at: { $gte: since } } },
    { $group: { _id: { month: { $dateToString: { format: '%Y-%m', date: '$at' } }, type: '$type' }, minutes: { $sum: '$minutes' } } }
  ]);
  const seesKinds = user.hasPermission('SEE_ABSENCES') || user.hasPermission('VIEW_HR_RECORDS');
  const out = new Map();
  for (const row of rows) {
    const month = out.get(row._id.month) || { month: row._id.month, minutes: 0, byType: {} };
    month.minutes += -row.minutes;
    if (seesKinds) month.byType[row._id.type] = (month.byType[row._id.type] || 0) - row.minutes;
    out.set(row._id.month, month);
  }
  return [...out.values()].sort((a, b) => a.month.localeCompare(b.month));
}

module.exports = { periodOf, exportOf, close, whoIsOff, byMonth };
