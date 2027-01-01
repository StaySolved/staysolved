// services/checkService.js
// Checks: the one place that reads and writes a plan (models/CheckPlan.js)
// and a check done with it (models/Check.js). A check is a set of the plant's questions
// done at a place. PM, audits, changeover checklists and inspection
// checks are kinds of check; the kinds are the plant's list "check_kinds".
//
// Who may: VIEW_CHECKS reads plans and checks; DO_CHECKS starts, answers and finishes one;
// MANAGE_CHECKS writes the plans. The routes check these.

const mongoose = require('mongoose');
const CheckPlan = require('../models/CheckPlan');
const Check = require('../models/Check');
const Asset = require('../models/Asset');
const fieldService = require('./fieldService');
const listService = require('./listService');
const limitService = require('./limitService');
const { APIError } = require('../utils/APIError');

// What a check may ask: every kind of answer the plant's questions take, a photo among them
const CHECK_TYPES = [...fieldService.TYPES];
const isId = value => /^[a-f0-9]{24}$/i.test(String(value || ''));
const me = user => ({ person: user.id, name: user.name });
const same = (a, b) => String(a || '') === String(b || '');

// ---------- When a check is due ----------

const tz = require('../config/timezone.config');
const EVERY = ['shift', 'day', 'week', 'month', 'hours'];
// What can ask for a check: a changeover starting on its line, a run starting there, work
// starting on a call there, a fix there (before the line runs again)
const EVENTS = ['changeover', 'run_start', 'before_work', 'after_fix'];
const DAY_MS = 24 * 60 * 60 * 1000;
// A fixed day the every-so-many periods count from, so "every 2 weeks" falls the same for everyone
const ANCHOR = '2024-01-01';

/** When a plan is due, from a request: { every, count?, whileRunning? }, or nothing for "by hand" */
function whenFrom(sent, was) {
  if (sent?.event) {
    if (!EVENTS.includes(sent.event)) throw APIError.validation('A check is asked for by a changeover, the start of a run, work starting on a call, or a fix');
    if (sent.every) throw APIError.validation('A check is due at a frequency or on an event, not both');
    // (a changeover's check can be for one kind of changeover only)
    const kind = sent.event === 'changeover' && sent.changeoverKind ? sent.changeoverKind : null;
    if (kind && !isId(String(kind))) throw APIError.validation('Pick the kind of changeover from the plant\'s list');
    return { every: null, event: sent.event, changeoverKind: kind, count: 1, whileRunning: false };
  }
  if (!sent || !sent.every) return { every: null, event: null, count: 1, whileRunning: false };
  if (!EVERY.includes(sent.every)) throw APIError.validation('A check is due every shift, day, week or month, or every so-many hours');
  const count = sent.count === undefined || sent.count === '' ? 1 : Number(sent.count);
  const most = { shift: 1, day: 90, week: 52, month: 24, hours: 12 }[sent.every];
  if (!Number.isInteger(count) || count < 1 || count > most) throw APIError.validation(sent.every === 'shift' ? 'A check that is due every shift is due each one' : `Every 1 to ${most}`);
  const same = was && was.every === sent.every && (was.count || 1) === count;
  return { every: sent.every, event: null, count, whileRunning: sent.whileRunning === true, since: same && was.since ? was.since : new Date() };
}

/**
 * The period a moment falls in for a plan: { key, every, date, shift?, fromHour?, toHour? },
 * or null where the plan has none (it is done by hand, or no shift is running then).
 * Two moments are in the same period when their keys are the same.
 */
function periodAt(plan, at = new Date()) {
  const { every, count = 1 } = plan.when || {};
  if (!every) return null;
  const today = tz.plantToday(at);
  if (every === 'shift') {
    const shift = tz.shiftAt(at);
    return shift.key ? { key: `shift:${shift.date}:${shift.key}`, every, date: shift.date, shift: shift.name || shift.key } : null;
  }
  if (every === 'hours') {
    const slot = Math.floor(tz.plantClock(at).hour / count);
    return { key: `hours:${today}:${slot}`, every, date: today, fromHour: slot * count, toHour: Math.min(24, (slot + 1) * count) };
  }
  if (every === 'day') {
    const index = Math.floor(tz.daysBetween(ANCHOR, today) / count);
    return { key: `day:${count}:${index}`, every, date: tz.plantToday(new Date(Date.parse(`${ANCHOR}T12:00:00Z`) + index * count * DAY_MS)) };
  }
  if (every === 'week') {
    const start = tz.startOfPlantWeek(at).format('YYYY-MM-DD');
    const index = Math.floor(tz.daysBetween(ANCHOR, start) / (7 * count));
    return { key: `week:${count}:${index}`, every, date: start };
  }
  const months = Number(today.slice(0, 4)) * 12 + Number(today.slice(5, 7)) - 1;
  const index = Math.floor(months / count);
  return { key: `month:${count}:${index}`, every, date: `${String(Math.floor((index * count) / 12)).padStart(4, '0')}-${String(((index * count) % 12) + 1).padStart(2, '0')}-01` };
}

/** The period before the one a moment is in (stepping back until the key changes) */
function periodBefore(plan, at = new Date()) {
  const now = periodAt(plan, at);
  const step = { shift: 60 * 60 * 1000, hours: 60 * 60 * 1000, day: DAY_MS, week: 7 * DAY_MS, month: 20 * DAY_MS }[plan.when.every];
  for (let back = 1; back <= 400; back += 1) {
    const moment = new Date(at.getTime() - back * step);
    const before = periodAt(plan, moment);
    if (before && before.key !== now?.key) return { ...before, at: moment };
  }
  return null;
}

/**
 * Where each plan stands now: { due: the period it is due in and not done, or null;
 * missed: the period before, where nobody did it and nobody has said why, or null }.
 * A plan that is only due while its line runs is not due while no run is open there.
 */
async function standing(plans, at = new Date()) {
  const timed = plans.filter(plan => plan.when?.every);
  if (!timed.length) return new Map();
  const now = new Map(timed.map(plan => [String(plan._id), periodAt(plan, at)]));
  const before = new Map(timed.map(plan => [String(plan._id), periodBefore(plan, at)]));
  const keys = [...now.values(), ...before.values()].filter(Boolean).map(period => period.key);
  const there = await Check.find({ plan: { $in: timed.map(plan => plan._id) }, 'period.key': { $in: keys } }).select('plan period.key state').lean();
  const has = (plan, period) => Boolean(period) && there.some(check => same(check.plan, plan._id) && check.period.key === period.key);
  const places = timed.filter(plan => plan.when.whileRunning && plan.place?.item).map(plan => plan.place.item);
  const running = places.length ? await require('./runService').nowOn(places) : new Map();
  const idle = plan => plan.when.whileRunning && plan.place?.item && !running.get(String(plan.place.item))?.run;
  return new Map(timed.map((plan) => {
    const [period, earlier] = [now.get(String(plan._id)), before.get(String(plan._id))];
    // (a period that began before the plan was due this way was never missed)
    const wasDue = earlier && plan.when.since && earlier.at > new Date(plan.when.since) && !plan.when.whileRunning;
    const { at: unused, ...missed } = earlier || {};
    return [String(plan._id), {
      due: period && !has(plan, period) && !idle(plan) ? period : null,
      missed: wasDue && !has(plan, earlier) ? missed : null
    }];
  }));
}

// ---------- Corrections ----------

/**
 * A wrong answer on a check that is done, corrected: by whoever did or answered it, or whoever
 * manages checks, with why. The answer it replaces is kept in the check's corrections, and the
 * result is counted again. What the failed answers raised when it was done stays as it was.
 * @param {{ field: string, value: any, reason: string }} sent
 */
async function correct(id, sent, user) {
  const check = await found(id);
  if (check.state !== 'done') throw APIError.conflict('Only a check that is done is corrected: an open one is answered again', { reason: 'NOT_DONE' });
  const answered = same(check.doneBy?.person, user.id) || (check.answers || []).some(one => same(one.by, user.id));
  if (!answered && !user.hasPermission('MANAGE_CHECKS')) throw APIError.forbidden('Whoever did this check, or whoever manages checks, corrects it');
  const reason = typeof sent?.reason === 'string' ? sent.reason.trim().slice(0, 300) : '';
  if (!reason) throw APIError.validation('Say why the answer is corrected');
  const field = check.asked.find(one => one.key === sent?.field);
  if (!field) throw APIError.validation('That question is not on this check');
  const before = (check.answers || []).find(one => one.field === field.key);
  const [now] = await fieldService.answersFrom([field.toObject()], { [field.key]: sent.value }, { was: before ? [before.toObject()] : [], by: user.id });
  if (!now) throw APIError.validation('Give the right answer');
  check.answers = before
    ? check.answers.map(one => (one.field === field.key ? now : one))
    : [...check.answers, now];
  check.corrections.push({ field: field.key, name: field.name, was: before ? fieldService.inWords(before) : '', now: fieldService.inWords(now), reason, by: me(user), at: new Date() });
  // The result counted again from the answers as they are now
  const judged = check.answers.filter(one => one.ok === true || one.ok === false);
  check.result = { ...(check.result?.toObject ? check.result.toObject() : check.result || {}), judged: judged.length, failed: judged.filter(one => one.ok === false).length, warned: check.answers.filter(one => one.warn).length || undefined };
  await check.save();
  return check;
}

// ---------- Gauges ----------

/**
 * Where a gauge stands: a thing in the tree with a calibration check at it. Overdue when the
 * period before this one passed with no calibration done, and none is done in this one.
 * @returns {Promise<{ calibrated: boolean, overdue: boolean, lastCalibrated: Date|null }>}
 */
async function gaugeState(thingId, at = new Date()) {
  const plans = await CheckPlan.find({ kind: 'calibration', 'place.item': thingId, switchedOffAt: null }).lean();
  const timed = plans.filter(plan => plan.when?.every);
  const last = await Check.findOne({ plan: { $in: plans.map(plan => plan._id) }, state: 'done' }).sort({ doneAt: -1 }).select('doneAt').lean();
  let overdue = false;
  for (const plan of timed) {
    const now = periodAt(plan, at);
    const before = periodBefore(plan, at);
    const done = await Check.exists({ plan: plan._id, state: 'done', 'period.key': { $in: [now?.key, before?.key].filter(Boolean) } });
    if (!done && before && (!plan.when.since || before.at > new Date(plan.when.since))) overdue = true;
  }
  return { calibrated: plans.length > 0, overdue, lastCalibrated: last?.doneAt || null };
}

/** The gauges: things that have a calibration check, with where each stands */
async function gauges() {
  const ids = await CheckPlan.distinct('place.item', { kind: 'calibration', switchedOffAt: null, 'place.item': { $ne: null } });
  const things = await Asset.find({ _id: { $in: ids } }).select('name names').sort({ name: 1 }).lean();
  return Promise.all(things.map(async thing => ({ ...thing, ...(await gaugeState(thing._id)) })));
}

/** Say which gauge an open check used: kept with whether its calibration was overdue then */
async function useGauge(id, gaugeId, _user) {
  const check = await found(id);
  refuseIfDone(check);
  if (!gaugeId) {
    check.gauge = undefined;
    await check.save();
    return check;
  }
  const thing = /^[a-f0-9]{24}$/i.test(String(gaugeId)) && await Asset.findById(gaugeId).select('name').lean();
  if (!thing) throw APIError.validation('That gauge is not in the plant\'s tree');
  const state = await gaugeState(thing._id);
  check.gauge = { item: thing._id, name: thing.name, overdue: state.overdue, lastCalibrated: state.lastCalibrated };
  await check.save();
  return check;
}

// ---------- Events ----------

/**
 * Something happened on a line that plans there ask a check for. Each plan due on that
 * event, at that line or at no place in particular, gets an open check that says what
 * asked for it (one that is open already is left as it is). Never throws: a check that
 * could not be asked for must not stop the changeover, the run or the fix.
 * @param {string} event - one of EVENTS
 * @param {object} what - { line: id, says: words for what asked, by?: user id, issue?, run?, changeover?,
 *   changeoverKind?: the kind of the changeover that asks (a plan for another kind is left out) }
 */
async function onEvent(event, { line, says, by, changeoverKind, ...refs }) {
  try {
    const found = (await CheckPlan.find({ 'when.event': event, switchedOffAt: null, $or: [{ 'place.item': line }, { 'place.item': null }] }).lean())
      .filter(plan => !plan.when.changeoverKind || same(plan.when.changeoverKind, changeoverKind));
    if (!found.length) return [];
    const [place, person] = await Promise.all([
      require('../models/Asset').findById(line).select('name').lean(),
      by ? require('../models/User').findById(by).select('name').lean() : null
    ]);
    const made = [];
    for (const plan of found) {
      // (a plan at no place in particular is done where the event was)
      const at = plan.place?.item ? plan.place : { item: line, name: place?.name || '' };
      // (one that is open for another changeover stays; this changeover gets its own)
      const open = await Check.findOne({ plan: plan._id, state: 'open', 'place.item': at.item, ...(refs.changeover && { 'askedBy.changeover': refs.changeover }) });
      if (open) continue;
      const one = await once(Check.create({
        plan: plan._id, name: plan.name, kind: plan.kind, place: at, asked: await limitService.asNow(fieldService.asked(plan.fields), at.item), needs: plan.needs || undefined,
        askedBy: { event, says: String(says || '').slice(0, 200), ...refs },
        startedBy: person ? { person: person._id, name: person.name } : undefined, secondPerson: { needed: plan.secondPerson === true }, firstPiece: plan.firstPiece === true
      }), () => null);
      if (one) made.push(one);
    }
    return made;
  } catch (error) {
    require('../utils/errorHandler').logger.warn('A check could not be asked for', { event, line: String(line), error: error.message });
    return [];
  }
}

// ---------- Plans ----------

/** Where a plan is done, from a request: a thing in the tree (named as it is now), or nowhere */
async function placeFrom(sent) {
  if (!sent) return { item: null, name: '' };
  if (!isId(sent)) throw APIError.validation('Pick where it is done from the plant\'s tree');
  const thing = await require('../models/Asset').findById(sent).inUse().select('name').lean();
  if (!thing) throw APIError.validation('That place is not in the plant\'s tree');
  return { item: thing._id, name: thing.name };
}

/** A plan from a request: { name, names?, kind, place?: asset id, fields, secondPerson? } */
async function savePlan(id, sent, user) {
  const plan = id ? await CheckPlan.findById(isId(id) ? id : null) : new CheckPlan({ addedBy: user.id });
  if (!plan) throw APIError.notFound('That check was not found');
  const name = typeof sent.name === 'string' ? sent.name.trim() : '';
  if (!name || name.length > 120) throw APIError.validation('A check needs a name of up to 120 characters');
  if (!(await listService.entries('check_kinds', { all: Boolean(id) })).some(kind => kind.key === sent.kind)) throw APIError.validation('Pick what kind of check it is');
  plan.name = name;
  plan.kind = sent.kind;
  if (sent.names !== undefined) plan.setNames(sent.names);
  if (sent.place !== undefined || !id) plan.place = await placeFrom(sent.place);
  plan.fields = fieldService.fieldsFrom(sent.fields || [], plan.fields.map(field => (field.toObject ? field.toObject() : field)), { types: CHECK_TYPES });
  if (!fieldService.asked(plan.fields).length) throw APIError.validation('A check asks at least one question');
  if (sent.when !== undefined || !id) plan.when = whenFrom(sent.when, plan.when?.toObject ? plan.when.toObject() : plan.when);
  if (sent.roles !== undefined) {
    const ids = Array.isArray(sent.roles) ? [...new Set(sent.roles.map(String))] : [];
    if (ids.some(one => !isId(one)) || (ids.length && await require('../models/Role').countDocuments({ _id: { $in: ids } }) !== ids.length)) throw APIError.validation('Pick the roles it is for from the plant\'s roles');
    plan.roles = ids;
  }
  if (sent.needs !== undefined) {
    const needs = typeof sent.needs === 'string' ? sent.needs.trim() : '';
    if (needs.length > 1000) throw APIError.validation('What to bring has up to 1,000 characters');
    plan.needs = needs;
  }
  if (sent.target !== undefined) {
    const target = sent.target === null || sent.target === '' ? null : Number(sent.target);
    if (target !== null && !(target >= 0 && target <= 100)) throw APIError.validation('A target score is from 0 to 100');
    plan.target = target;
  }
  if (sent.onFail !== undefined) {
    if (!['nothing', 'action', 'call', 'hold'].includes(sent.onFail)) throw APIError.validation('A failed answer raises nothing, an action, a call or a hold');
    plan.onFail = sent.onFail;
  }
  plan.secondPerson = sent.secondPerson === true;
  plan.firstPiece = sent.firstPiece === true;
  if (sent.isActive === false && plan.switchedOffAt == null) Object.assign(plan, { switchedOffAt: new Date(), switchedOffBy: user.id });
  if (sent.isActive === true) Object.assign(plan, { switchedOffAt: null, switchedOffBy: null });
  await plan.save();
  return plan.toObject({ virtuals: true });
}

/** The plans, by name: those in use, or with `all` the switched-off ones too. { kind, place } narrow them. */
async function plans({ all = false, kind, place } = {}) {
  const filter = { ...(all ? {} : { switchedOffAt: null }), ...(kind && { kind }), ...(place && isId(place) && { 'place.item': place }) };
  const found = await CheckPlan.find(filter).sort({ name: 1 }).lean();
  // Where each stands: due now, or missed in the period before
  const stands = await standing(found.filter(plan => plan.switchedOffAt == null));
  return found.map(plan => ({ ...plan, isActive: plan.switchedOffAt == null, ...(stands.get(String(plan._id)) || { due: null, missed: null }) }));
}

// ---------- A check ----------

async function found(id) {
  const check = isId(id) && await Check.findById(id);
  if (!check) throw APIError.notFound('That check was not found');
  return check;
}
const refuseIfDone = (check) => { if (check.state !== 'open') throw APIError.conflict('This check is done', { reason: 'CHECK_DONE' }); };

/**
 * Start a check from a plan. One that is open already for the plan is handed back: a check
 * stays open across a shift change, and the next person carries it on.
 */
async function start(planId, user) {
  const plan = isId(planId) && await CheckPlan.findOne({ _id: planId, switchedOffAt: null }).lean();
  if (!plan) throw APIError.notFound('That check was not found, or is switched off');
  const open = () => Check.findOne({ plan: plan._id, state: 'open' });
  const already = await open();
  if (already) return already;
  return once(Check.create({
    // (a reading that watches a product's limit takes it from what is running there now)
    plan: plan._id, name: plan.name, kind: plan.kind, place: plan.place, asked: await limitService.asNow(fieldService.asked(plan.fields), plan.place?.item), needs: plan.needs || undefined,
    // The period it is started in, where the plan is due at a frequency
    period: periodAt(plan) || undefined,
    startedBy: me(user), secondPerson: { needed: plan.secondPerson === true }, firstPiece: plan.firstPiece === true
  }), open);
}

/** A check made at the same moment by someone else (the unique open index): theirs is the one */
async function once(making, theOpenOne) {
  try { return await making; } catch (error) {
    if (error.code !== 11000) throw error;
    return theOpenOne();
  }
}

// ---------- Steps (a checklist: a changeover's, a start-up's) ----------

const isGiven = value => value !== undefined && value !== null && value !== '';

/** The steps a step waits for that have no answer yet, counting what is being sent now */
function waitsFor(check, asked, key, sent = {}) {
  const field = asked.find(one => one.key === key);
  const answered = new Set([...check.answers.map(one => one.field), ...Object.keys(sent || {}).filter(one => isGiven(sent[one]))]);
  return (field?.after || []).filter(first => asked.some(one => one.key === first) && !answered.has(first)).map(first => asked.find(one => one.key === first).name);
}

/** A step is not answered before the steps that come first */
function refuseOutOfOrder(check, asked, sent) {
  Object.keys(sent || {}).filter(key => isGiven(sent[key])).forEach((key) => {
    const waits = waitsFor(check, asked, key, sent);
    if (waits.length) throw APIError.conflict(`${asked.find(one => one.key === key).name} comes after: ${waits.join(', ')}`, { reason: 'STEP_WAITS', waits });
  });
}

/**
 * Someone starts a step, so the time it took can be told from the time it was expected to
 * (the answer's own time is when it ended). Starting it again changes nothing.
 */
async function startStep(id, key, user) {
  const check = await found(id);
  refuseIfDone(check);
  const asked = check.asked.map(field => field.toObject());
  if (!asked.some(field => field.key === key)) throw APIError.notFound('That step is not in this check');
  const waits = waitsFor(check, asked, key);
  if (waits.length) throw APIError.conflict(`This step comes after: ${waits.join(', ')}`, { reason: 'STEP_WAITS', waits });
  if (!check.started?.[key] && !check.answers.some(one => one.field === key)) {
    check.started = { ...(check.started || {}), [key]: { at: new Date(), by: me(user) } };
    check.markModified('started');
    await check.save();
  }
  return check;
}

/**
 * Where the checks stand that each of some changeovers asked for:
 * Map(changeover id -> [{ _id, name, state, asks, answered }]), oldest first.
 */
async function ofChangeovers(ids) {
  const byChangeover = new Map();
  if (!ids?.length) return byChangeover;
  const found = await Check.find({ 'askedBy.changeover': { $in: ids.map(id => new mongoose.Types.ObjectId(String(id))) } })
    .select('name state asked.key answers.field askedBy.changeover startedAt').sort({ startedAt: 1 }).lean();
  found.forEach((check) => {
    const key = String(check.askedBy.changeover);
    const asks = new Set(check.asked.map(field => field.key));
    byChangeover.set(key, [...(byChangeover.get(key) || []), { _id: check._id, name: check.name, state: check.state, asks: asks.size, answered: check.answers.filter(one => asks.has(one.field)).length }]);
  });
  return byChangeover;
}

/** What asked for some checks went away (a changeover abandoned): the open ones are not done, with why */
async function giveUp(refs, reason, user) {
  const [[what, id]] = Object.entries(refs);
  const person = user ? await require('../models/User').findById(user).select('name').lean() : null;
  await Check.updateMany({ [`askedBy.${what}`]: new mongoose.Types.ObjectId(String(id)), state: 'open' },
    { $set: { state: 'missed', missedReason: String(reason || '').slice(0, 300), doneAt: new Date(), ...(person && { doneBy: { person: person._id, name: person.name } }) } });
}

/** The checks something asked for: { changeover: id }, { run: id } or { issue: id }; oldest first */
async function askedFor(refs) {
  const [[what, id]] = Object.entries(refs);
  if (!id) return [];
  return Check.find({ [`askedBy.${what}`]: new mongoose.Types.ObjectId(String(id)) }).sort({ startedAt: 1 }).lean();
}

/** Answer some of a check's questions: { [field key]: value }. Each answer keeps who gave it. */
async function answer(id, sent, user, { notes } = {}) {
  const check = await found(id);
  refuseIfDone(check);
  const asked = check.asked.map(field => field.toObject());
  refuseOutOfOrder(check, asked, sent);
  check.answers = await fieldService.answersFrom(asked, sent || {}, { was: check.answers.map(one => one.toObject()), by: user.id, partial: true, notes, tries: true });
  await check.save();
  return check;
}

/** A second person confirms an open check, where its plan asks for one: not someone who answered it */
async function confirm(id, user) {
  const check = await found(id);
  refuseIfDone(check);
  if (!check.secondPerson?.needed) throw APIError.validation('This check does not ask for a second person');
  if (same(check.startedBy?.person, user.id) || check.answers.some(one => same(one.by, user.id))) {
    throw APIError.forbidden('The second person is someone who did not answer the check');
  }
  check.secondPerson.by = me(user);
  check.secondPerson.at = new Date();
  await check.save();
  return check;
}

/**
 * Finish a check: every needed question is answered, the second person has confirmed where
 * one is asked for. `sent` may carry the last answers. The result counts the answers that
 * have a verdict of their own and how many of them failed.
 */
async function finish(id, sent, user, { lateReason, notes, clientKey } = {}) {
  const check = await found(id);
  // The same finish come again (a tablet that held it): it was done the first time
  if (clientKey && check.state === 'done' && check.doneKey === clientKey) return check;
  refuseIfDone(check);
  // Finished after its period ended, it is late: the person says why
  if (check.period?.key) {
    const plan = await CheckPlan.findById(check.plan).select('when').lean();
    const now = plan?.when?.every ? periodAt(plan) : null;
    if (plan?.when?.every && now?.key !== check.period.key) {
      const reason = typeof lateReason === 'string' ? lateReason.trim().slice(0, 300) : '';
      if (!reason) throw APIError.conflict('This check is late: say why', { reason: 'CHECK_LATE' });
      Object.assign(check, { late: true, lateReason: reason });
    }
  }
  // A first piece is accepted by whoever may accept one
  if (check.firstPiece && !user.hasPermission('ACCEPT_FIRST_PIECE')) throw APIError.forbidden('Accepting a first piece is for whoever your plant lets accept one');
  const asked = check.asked.map(field => field.toObject());
  refuseOutOfOrder(check, asked, sent);
  check.answers = await fieldService.answersFrom(asked, sent || {}, { was: check.answers.map(one => one.toObject()), by: user.id, notes, tries: true });
  if (check.secondPerson?.needed && !check.secondPerson.at) throw APIError.conflict('A second person has to confirm this check before it is done', { reason: 'SECOND_PERSON' });
  const judged = check.answers.filter(one => one.ok === true || one.ok === false);
  const failed = judged.filter(one => one.ok === false);
  // An audit's score: each score question as a share of its top, averaged over the check
  // and under each heading
  const share = (answers) => {
    const scored = answers.map((one) => { const field = asked.find(f => f.key === one.field); return field?.type === 'score' ? one.value / (field.max || 5) : null; }).filter(value => value !== null);
    return scored.length ? Math.round((scored.reduce((sum, value) => sum + value, 0) / scored.length) * 100) : null;
  };
  const headings = [...new Set(asked.filter(field => field.type === 'score' && field.group).map(field => field.group))];
  const score = share(check.answers);
  const plan = score === null ? null : await CheckPlan.findById(check.plan).select('target').lean();
  Object.assign(check, {
    state: 'done', doneBy: me(user), doneAt: new Date(), doneKey: clientKey || null,
    result: {
      judged: judged.length, failed: failed.length,
      // Answers that pass and are outside their warning limit: an adjustment is asked for, nothing is raised
      ...(check.answers.some(one => one.warn) && { warned: check.answers.filter(one => one.warn).length }),
      ...(score !== null && { score, scores: Object.fromEntries(headings.map(heading => [heading, share(check.answers.filter(one => asked.find(f => f.key === one.field)?.group === heading))]).filter(([, value]) => value !== null)) })
    },
    ...(plan?.target != null && { target: plan.target })
  });
  await check.save();
  // A first piece that failed, asked for by a changeover: asked again at once, so the
  // changeover stays open until a first piece passes (or it is abandoned)
  if (failed.length && check.firstPiece && check.askedBy?.changeover) {
    await once(Check.create({
      plan: check.plan, name: check.name, kind: check.kind, place: check.place, asked: check.asked.map(field => field.toObject()), needs: check.needs,
      askedBy: { ...(check.askedBy.toObject ? check.askedBy.toObject() : check.askedBy), says: 'The first piece failed: check the next one' },
      secondPerson: { needed: check.secondPerson?.needed === true }, firstPiece: true
    }), () => null);
  }
  // What the failed answers raise, where the plan says they do; and whoever the plant's rules name is told
  if (failed.length) {
    require('./tellService').happened('check.failed', {
      title: `${check.name}${check.place?.name ? `, ${check.place.name}` : ''}`,
      body: failed.map(one => `${one.name}: ${fieldService.inWords(one)}`).join('; '), link: '/checks',
      line: await lineOf(check.place?.item), about: { kind: 'check', item: check._id }
    });
    const raised = await raise(check, failed, user);
    if (raised) {
      check.raised = raised;
      await check.save();
    }
  }
  return check;
}

/** The line a place is, or is on: itself where it is a line, else the line above it in the tree */
async function lineOf(placeId) {
  if (!placeId) return null;
  const Asset = require('../models/Asset');
  const place = await Asset.findById(placeId).select('role ancestors').lean();
  if (!place) return null;
  if (place.role === 'line') return place._id;
  const above = await Asset.findOne({ _id: { $in: place.ancestors || [] }, role: 'line' }).select('_id').lean();
  return above?._id || null;
}

/**
 * What a finished check's failed answers raise, as its plan says: an action for the person
 * who finished it, or a call on the check's line in the check's own words (it is reported
 * as "something else": whoever keeps the problem list names it). A plan that asks for a
 * call at a place with no line gets an action. Returns { kind, item }, or null.
 */
async function raise(check, failed, user) {
  const plan = await CheckPlan.findById(check.plan).select('onFail').lean();
  if (!plan || !plan.onFail || plan.onFail === 'nothing') return null;
  const words = `${check.name}: ${failed.map(one => `${one.name} ${fieldService.inWords(one)}`).join('; ')}`.slice(0, 300);
  // A hold on what was made since the last good check of this plan there
  if (plan.onFail === 'hold') {
    const good = await Check.findOne({ plan: check.plan, 'place.item': check.place?.item || null, state: 'done', 'result.failed': 0, _id: { $ne: check._id } }).sort({ doneAt: -1 }).select('doneAt').lean();
    const onLine = await lineOf(check.place?.item);
    const run = onLine ? await require('../models/Run').findOne({ line: onLine, state: 'open' }).select('products').lean() : null;
    const hold = await require('./holdService').place({
      title: words, source: 'check', line: onLine || undefined, productNames: (run?.products || []).map(product => product.name),
      location: check.place?.name || 'Not said',
      cleanPointIdentified: good ? 'yes' : 'no',
      cleanPointDescription: good ? `Since the last good check: ${good.doneAt.toISOString()}` : 'No good check before this one'
    }, user);
    return { kind: 'hold', item: hold._id };
  }
  const line = plan.onFail === 'call' ? await lineOf(check.place?.item) : null;
  if (line) {
    const Issue = require('../models/Issue');
    const kind = await require('./callKindService').kindFor(null, user.id);
    const issue = await Issue.create({
      ...require('./callKindService').stamp(kind), description: words, unlisted: { words, at: new Date() },
      additionalComments: '', createdBy: user.id, line, ...(await require('./runService').stampFor(line)), status: 'open'
    });
    return { kind: 'call', item: issue._id };
  }
  const action = await require('./actionService').create({
    what: `Check failed. ${words}`.slice(0, 500),
    ...(check.place?.item && { about: { kind: 'asset', item: check.place.item } })
  }, user);
  return { kind: 'action', item: action._id };
}

/**
 * Nobody did a check in the period before this one: someone says why, and that is kept as
 * a check that was missed (so the same period is not asked about again).
 */
async function missed(planId, sent, user) {
  const plan = isId(planId) && await CheckPlan.findOne({ _id: planId, switchedOffAt: null }).lean();
  if (!plan?.when?.every) throw APIError.notFound('That check was not found, or is not due at a frequency');
  const stands = (await standing([plan])).get(String(plan._id));
  if (!stands?.missed) throw APIError.conflict('This check was not missed', { reason: 'NOT_MISSED' });
  const reason = typeof sent?.reason === 'string' ? sent.reason.trim().slice(0, 300) : '';
  if (!reason) throw APIError.validation('Say why it was not done');
  return Check.create({
    plan: plan._id, name: plan.name, kind: plan.kind, place: plan.place, asked: [], period: stands.missed,
    state: 'missed', missedReason: reason, startedBy: me(user), doneBy: me(user), doneAt: new Date()
  });
}

/**
 * How a kind of check went, week by week (the plant's own week) for the last so-many weeks,
 * and plan by plan: how many were done in their period, done late, and not done. The on-time
 * rate is the share done in their period of all that were due, as PM compliance is counted:
 * each plan for the periods it was due this way (from when.since, until it was switched off),
 * so a check planned today never changes the weeks before (the usual
 * industry measure). A period that ended with nothing done counts as not done, whether or not
 * someone said why. A check due only while its line runs is counted by what was done, as the
 * runs of the past are not read here. A check with no period (done by hand) counts as on time.
 * @returns {{ weeks: [{ week, onTime, late, missed }], plans: [{ plan, name, onTime, late, missed }], onTime, late, missed, rate }}
 */
async function trends({ kind, weeks = 12 } = {}) {
  const span = Math.min(Math.max(Number(weeks) || 12, 1), 52);
  const first = tz.startOfPlantWeek(new Date()).subtract(span - 1, 'weeks');
  const closed = await Check.find({ ...(kind && { kind }), state: { $in: ['done', 'missed'] }, doneAt: { $gte: first.toDate() } })
    .select('plan name state late doneAt').lean();
  const tally = () => ({ onTime: 0, late: 0, missed: 0 });
  const what = check => (check.state === 'missed' ? 'missed' : check.late ? 'late' : 'onTime');
  const byWeek = new Map(Array.from({ length: span }, (unused, index) => [first.clone().add(index, 'weeks').format('YYYY-MM-DD'), tally()]));
  const byPlan = new Map();
  const total = tally();
  const count = (plan, name, at, state) => {
    const week = byWeek.get(tz.startOfPlantWeek(at).format('YYYY-MM-DD'));
    if (week) week[state] += 1;
    if (!byPlan.has(String(plan))) byPlan.set(String(plan), { plan, name, ...tally() });
    byPlan.get(String(plan))[state] += 1;
    total[state] += 1;
  };
  closed.forEach(check => count(check.plan, check.name, check.doneAt, what(check)));
  // The periods that were due and ended with nothing done, and nobody said why
  const plans = await CheckPlan.find({ ...(kind && { kind }), 'when.every': { $exists: true, $ne: null }, 'when.whileRunning': { $ne: true }, $or: [{ switchedOffAt: null }, { switchedOffAt: { $gte: first.toDate() } }] })
    .select('name when switchedOffAt createdAt').lean();
  const accounted = new Set((await Check.find({ plan: { $in: plans.map(plan => plan._id) }, 'period.key': { $exists: true } }).select('plan period.key').lean())
    .map(check => `${check.plan}|${check.period.key}`));
  const now = new Date();
  plans.forEach((plan) => {
    const from = Math.max(first.valueOf(), new Date(plan.when.since || plan.createdAt).getTime());
    const until = Math.min(now.getTime(), plan.switchedOffAt ? new Date(plan.switchedOffAt).getTime() : Infinity);
    const current = periodAt(plan, now)?.key;
    // (the period the plan began in was not due in full: never missed, as standing() says)
    const began = periodAt(plan, new Date(plan.when.since || plan.createdAt))?.key;
    const step = ['shift', 'hours'].includes(plan.when.every) ? 60 * 60 * 1000 : DAY_MS;
    const seen = new Set();
    for (let at = from; at < until; at += step) {
      const period = periodAt(plan, new Date(at));
      if (!period || period.key === current || period.key === began || seen.has(period.key)) continue;
      seen.add(period.key);
      if (!accounted.has(`${plan._id}|${period.key}`)) count(plan._id, plan.name, new Date(at), 'missed');
    }
  });
  const all = total.onTime + total.late + total.missed;
  return {
    weeks: [...byWeek.entries()].map(([week, counts]) => ({ week, ...counts })),
    plans: [...byPlan.values()].sort((a, b) => (b.late + b.missed) - (a.late + a.missed) || a.name.localeCompare(b.name)),
    ...total, rate: all ? Math.round((total.onTime / all) * 100) : null
  };
}

/**
 * How the scored checks of a kind went (audits): for each plan, its target and its checks
 * oldest first with each one's score and the score under each heading; and the headings'
 * averages over them all.
 * @returns {{ plans: [{ plan, name, place, target, checks: [{ _id, doneAt, by, score, scores }] }], headings: { [heading]: 0..100 } }}
 */
async function scores({ kind, weeks = 26 } = {}) {
  const since = new Date(Date.now() - Math.min(Math.max(Number(weeks) || 26, 1), 104) * 7 * DAY_MS);
  const done = await Check.find({ ...(kind && { kind }), state: 'done', 'result.score': { $ne: null }, doneAt: { $gte: since } })
    .select('plan name place doneAt doneBy result target').sort({ doneAt: 1 }).lean();
  const targets = new Map((await CheckPlan.find({ _id: { $in: [...new Set(done.map(check => String(check.plan)))] } }).select('target').lean()).map(plan => [String(plan._id), plan.target]));
  const byPlan = new Map();
  const sums = new Map();
  done.forEach((check) => {
    const key = String(check.plan);
    if (!byPlan.has(key)) byPlan.set(key, { plan: check.plan, name: check.name, place: check.place?.name || '', target: targets.get(key) ?? null, checks: [] });
    byPlan.get(key).checks.push({ _id: check._id, doneAt: check.doneAt, by: check.doneBy?.name || '', score: check.result.score, scores: check.result.scores || {} });
    Object.entries(check.result.scores || {}).forEach(([heading, value]) => { const sum = sums.get(heading) || [0, 0]; sums.set(heading, [sum[0] + value, sum[1] + 1]); });
  });
  return {
    plans: [...byPlan.values()].sort((a, b) => a.name.localeCompare(b.name)),
    headings: Object.fromEntries([...sums.entries()].map(([heading, [total, count]]) => [heading, Math.round(total / count)]))
  };
}

/** How many checks at a place were done in their period, done late and not done, between two moments */
async function countsAt(placeId, from, to) {
  const closed = await Check.find({ 'place.item': placeId, state: { $in: ['done', 'missed'] }, doneAt: { $gte: from, $lt: to } }).select('state late').lean();
  return {
    onTime: closed.filter(check => check.state === 'done' && !check.late).length,
    late: closed.filter(check => check.state === 'done' && check.late).length,
    missed: closed.filter(check => check.state === 'missed').length
  };
}

/** Checks, newest first: { state?, closed?, kind?, place?, plan? } */
async function list({ state, closed, kind, place, plan, limit = 100 } = {}) {
  const filter = {
    // closed: the ones done and the ones missed (with why), together
    ...(closed === 'true' || closed === true ? { state: { $in: ['done', 'missed'] } } : Check.STATES.includes(state) && { state }), ...(kind && { kind }),
    ...(isId(place) && { 'place.item': place }), ...(isId(plan) && { plan })
  };
  return Check.find(filter).sort({ startedAt: -1 }).limit(Math.min(Number(limit) || 100, 300)).lean();
}

module.exports = { CHECK_TYPES, EVERY, EVENTS, correct, gaugeState, gauges, useGauge, onEvent, savePlan, plans, start, answer, confirm, finish, startStep, askedFor, ofChangeovers, giveUp, missed, list, countsAt, trends, scores, found, periodAt, periodBefore, standing, lineOf };
