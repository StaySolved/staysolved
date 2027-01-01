// services/earningService.js
// How leave is earned: the plant's rule per leave type and
// group (models/EarningRule.js), run once a day by the scheduler and on asking. For each
// person in a group with a rule, what they should have earned so far this leave year is
// worked out and the difference is written as one "earned" line, so running it twice writes
// nothing twice. At the start of a leave year, what is over the carry-over expires, and what
// carried expires after the rule's months, less what was taken since. A balance never goes
// over the most that can be held: what would is not earned.

const LeaveLine = require('../models/LeaveLine');
const EarningRule = require('../models/EarningRule');
const HrSettings = require('../models/HrSettings');
const User = require('../models/User');
const { APIError } = require('../utils/APIError');
const listService = require('./listService');

const DAY = 24 * 3600 * 1000;
const iso = date => date.toISOString().slice(0, 10);
// Writes a line the engine makes, once: [line], or [] where another run wrote it a moment
// before (its marker is unique: "year:<minutes earned before it>", "carry", ...)
const once = async line => {
  try { return [await LeaveLine.create(line)]; } catch (error) { if (error.code === 11000) return []; throw error; }
};

/** The leave year a day is in for a person: { start, end } (end the next start) */
function leaveYearOf(person, day, settings) {
  const starts = settings?.leaveYear?.starts || 'calendar';
  let month = 0;
  let date = 1;
  if (starts === 'date') [month, date] = (settings.leaveYear.date || '01-01').split('-').map((one, index) => (index === 0 ? Number(one) - 1 : Number(one)));
  if (starts === 'hire' && person.hiredOn) { month = person.hiredOn.getUTCMonth(); date = person.hiredOn.getUTCDate(); }
  let start = new Date(Date.UTC(day.getUTCFullYear(), month, date));
  if (start > day) start = new Date(Date.UTC(day.getUTCFullYear() - 1, month, date));
  const end = new Date(Date.UTC(start.getUTCFullYear() + 1, month, date));
  return { start, end };
}

const wholeMonths = (from, to) => Math.max(0, (to.getUTCFullYear() - from.getUTCFullYear()) * 12 + to.getUTCMonth() - from.getUTCMonth() - (to.getUTCDate() < from.getUTCDate() ? 1 : 0));

/** The hours a year a rule gives a person: their exception, or their band of service, or the rule's */
function hoursFor(rule, person, yearStart) {
  const exception = (rule.exceptions || []).find(one => String(one.person) === String(person._id));
  if (exception) return exception.hoursPerYear;
  const years = person.hiredOn ? Math.floor((yearStart - person.hiredOn) / (365.25 * DAY)) : 0;
  const band = [...(rule.serviceBands || [])].filter(one => years >= one.afterYears).sort((a, b) => b.afterYears - a.afterYears)[0];
  return band ? band.hoursPerYear : rule.hoursPerYear;
}

/** Minutes a person should have earned under a rule from the start of a leave year to a day */
function entitlement(rule, person, year, asOf) {
  const perYear = hoursFor(rule, person, year.start) * 60;
  const eligible = person.hiredOn ? new Date(person.hiredOn.getTime() + (rule.waitDays || 0) * DAY) : year.start;
  if (eligible > asOf) return 0;
  const hiredThisYear = person.hiredOn && person.hiredOn > year.start;
  if (hiredThisYear && rule.firstYear === 'none') return 0;
  const from = eligible > year.start ? eligible : year.start;
  if (rule.mode === 'each_month') {
    const share = hiredThisYear && rule.firstYear === 'full' ? perYear : Math.round((perYear / 12) * Math.min(12, wholeMonths(from, asOf) + 1));
    return Math.min(perYear, share);
  }
  if (hiredThisYear && rule.firstYear === 'share') return Math.round(perYear * ((year.end - from) / (year.end - year.start)));
  return perYear;
}

const sumOf = async (match) => {
  const [row] = await LeaveLine.aggregate([{ $match: match }, { $group: { _id: null, minutes: { $sum: '$minutes' } } }]);
  return row?.minutes || 0;
};

/** Earn, carry and expire for one person under one rule, to a day. Returns the lines written. */
async function runFor(rule, person, now, settings) {
  const written = [];
  const year = leaveYearOf(person, now, settings);
  const yearKey = iso(year.start);
  const mine = { person: person._id, type: rule.type };
  // The year turned: what is over the carry-over expires, once
  if (!(await LeaveLine.exists({ ...mine, marker: 'carry', year: yearKey })) && await LeaveLine.exists({ ...mine, at: { $lt: year.start } })) {
    const before = await sumOf({ ...mine, at: { $lt: year.start } });
    const carry = rule.carryOver === null || rule.carryOver === undefined ? before : Math.min(before, rule.carryOver * 60);
    if (before > carry) written.push(...await once({ ...mine, kind: 'expired', minutes: -(before - carry), at: year.start, year: yearKey, marker: 'carry_over', note: 'Over what carries over' }));
    written.push(...await once({ ...mine, kind: 'carried', minutes: 0, carriedMinutes: Math.max(0, carry), at: year.start, year: yearKey, marker: 'carry' }));
  }
  // What carried expires after the rule's months, less what was taken since
  if (rule.carryExpiresMonths > 0) {
    const expiresAt = new Date(Date.UTC(year.start.getUTCFullYear(), year.start.getUTCMonth() + rule.carryExpiresMonths, year.start.getUTCDate()));
    const carried = await LeaveLine.findOne({ ...mine, marker: 'carry', year: yearKey }).lean();
    if (carried && now >= expiresAt && !(await LeaveLine.exists({ ...mine, marker: 'carry_expiry', year: yearKey }))) {
      const taken = -(await sumOf({ ...mine, kind: 'taken', at: { $gte: year.start, $lt: expiresAt } }));
      const left = Math.max(0, carried.carriedMinutes - taken);
      const balance = await sumOf({ ...mine, at: { $lte: now } });
      const expire = Math.min(left, Math.max(0, balance));
      if (expire > 0) written.push(...await once({ ...mine, kind: 'expired', minutes: -expire, at: expiresAt, year: yearKey, marker: 'carry_expiry', note: 'What carried over expired' }));
    }
  }
  // Earned so far this year, less what was written as earned: the difference, capped by the most held
  const due = entitlement(rule, person, year, now);
  const earned = await sumOf({ ...mine, kind: 'earned', year: yearKey });
  let more = due - earned;
  if (more > 0 && rule.maxHeld !== null && rule.maxHeld !== undefined) {
    const balance = await sumOf({ ...mine, at: { $lte: now } });
    more = Math.min(more, Math.max(0, rule.maxHeld * 60 - balance));
  }
  if (more > 0) written.push(...await once({ ...mine, kind: 'earned', minutes: more, at: now, year: yearKey, marker: `year:${earned}`, note: `Earned for the leave year from ${yearKey}` }));
  return written;
}

/** Run every rule for everyone in its group, to a day (the scheduler's daily job) */
async function run(now = new Date()) {
  const settings = await HrSettings.get();
  const rules = await EarningRule.find({}).lean();
  let lines = 0;
  for (const rule of rules) {
    const people = await User.find({ hrGroup: rule.group, deletedAt: null }).select('_id hiredOn hrGroup').lean();
    for (const person of people) lines += (await runFor(rule, person, now, settings)).length;
  }
  return { rules: rules.length, lines };
}

/** A rule from what was sent (whoever manages leave), checked */
async function ruleFrom(sent, was = null) {
  const value = key => (sent[key] !== undefined ? sent[key] : was?.[key]);
  const type = (await listService.byKey('leave_types')).get(value('type'));
  if (!type || !type.extra?.balance) throw APIError.validation('A rule is for a leave type kept against a balance');
  if (!(await listService.byKey('hr_groups')).has(value('group'))) throw APIError.validation('That group is not one of the plant\'s');
  const exceptions = (value('exceptions') || []).map((one) => {
    if (!/^[a-f0-9]{24}$/i.test(String(one?.person || ''))) throw APIError.validation('An exception names a person');
    const reason = typeof one.reason === 'string' ? one.reason.trim() : '';
    if (!reason) throw APIError.validation('An exception says why');
    return { person: one.person, hoursPerYear: Number(one.hoursPerYear), reason };
  });
  return {
    type: type.key, group: value('group'), mode: value('mode') || 'year_start', hoursPerYear: Number(value('hoursPerYear')),
    serviceBands: (value('serviceBands') || []).map(one => ({ afterYears: Number(one.afterYears), hoursPerYear: Number(one.hoursPerYear) })),
    waitDays: Number(value('waitDays') || 0), firstYear: value('firstYear') || 'share',
    maxHeld: value('maxHeld') === null || value('maxHeld') === undefined || value('maxHeld') === '' ? null : Number(value('maxHeld')),
    carryOver: value('carryOver') === null || value('carryOver') === undefined || value('carryOver') === '' ? null : Number(value('carryOver')),
    carryExpiresMonths: Number(value('carryExpiresMonths') || 0), advanceHours: Number(value('advanceHours') || 0), exceptions
  };
}

async function saveRule(sent, user, id = null) {
  const was = id ? await EarningRule.findById(id).lean() : null;
  if (id && !was) throw APIError.notFound('That rule was not found');
  const rule = await ruleFrom(sent || {}, was);
  if (!was && await EarningRule.exists({ type: rule.type, group: rule.group })) throw APIError.conflict('That leave type has a rule for that group already');
  const doc = was ? await EarningRule.findById(id) : new EarningRule();
  Object.assign(doc, rule, { updatedBy: user.id });
  await doc.save();
  return doc.toObject();
}

async function setSettings(sent, user) {
  const update = {};
  if (sent.leaveYear) {
    if (!['calendar', 'date', 'hire'].includes(sent.leaveYear.starts)) throw APIError.validation('A leave year starts with the calendar year, on a date, or on each person\'s start date');
    if (sent.leaveYear.starts === 'date' && !/^\d{2}-\d{2}$/.test(String(sent.leaveYear.date || ''))) throw APIError.validation('Say the date as MM-DD');
    update.leaveYear = { starts: sent.leaveYear.starts, date: sent.leaveYear.date || '01-01' };
  }
  if (sent.payPeriod) {
    if (!['week', 'two_weeks', 'half_month', 'month'].includes(sent.payPeriod.length)) throw APIError.validation('A pay period is a week, two weeks, half a month or a month');
    if (sent.payPeriod.anchor && !/^\d{4}-\d{2}-\d{2}$/.test(sent.payPeriod.anchor)) throw APIError.validation('Say the day a period starts as YYYY-MM-DD');
    update.payPeriod = { length: sent.payPeriod.length, anchor: sent.payPeriod.anchor || '2026-01-05' };
  }
  if (sent.closedDays !== undefined) {
    if (!Array.isArray(sent.closedDays) || sent.closedDays.length > 50) throw APIError.validation('Say up to 50 stretches of days');
    update.closedDays = sent.closedDays.map((one) => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(String(one?.from || '')) || !/^\d{4}-\d{2}-\d{2}$/.test(String(one?.to || '')) || one.to < one.from) throw APIError.validation('Each stretch is from a day to a day');
      return { from: one.from, to: one.to, why: typeof one.why === 'string' ? one.why.trim().slice(0, 200) : '' };
    });
  }
  await HrSettings.updateOne({ _singleton: true }, { $set: { ...update, updatedBy: user.id } }, { upsert: true });
  return HrSettings.get();
}

module.exports = { run, runFor, entitlement, leaveYearOf, hoursFor, saveRule, setSettings };
