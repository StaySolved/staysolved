// services/problemCaseService.js
// Problem solving, the one writer of models/ProblemCase.js.
//
// A record is opened for a chronic problem (offered once a problem has come back as often as
// the plant's rule says) or for one from outside the floor. Its kind (the plant's list
// "problem_solving_kinds") gives its questions and each step's days: contained, cause found,
// closed; a step past its day is told of (config/events.js "problem.step_late"). New calls of
// its problem join it while it is open; one after it closed opens it again, with its history.
// It closes when its actions are done and someone other than its owner says the fix held.

const ProblemCase = require('../models/ProblemCase');
const Issue = require('../models/Issue');
const Action = require('../models/Action');
const { APIError } = require('../utils/APIError');
const listService = require('./listService');
const ruleService = require('./ruleService');

const DAY = 24 * 3600 * 1000;
const ID = /^[a-f0-9]{24}$/i;
const text = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '');
const me = user => ({ person: user.id, name: user.name || '' });
const same = (a, b) => String(a || '') === String(b || '');

async function find(id) {
  const found = ID.test(String(id)) && await ProblemCase.findById(id);
  if (!found) throw APIError.notFound('Problem-solving record not found');
  return found;
}

/** Its owner, its team, or whoever manages problem solving may work it */
const mayWork = (record, user) => user.hasPermission('MANAGE_PROBLEM_SOLVING')
  || same(record.owner?.person, user.id) || (record.team || []).some(member => same(member.person, user.id));

async function kindOf(key) {
  const entry = (await listService.byKey('problem_solving_kinds')).get(key);
  if (!entry) throw APIError.validation('That kind is not one of the plant\'s');
  return entry;
}

async function people(ids) {
  const User = require('../models/User');
  const list = Array.isArray(ids) ? ids.filter(id => ID.test(String(id))) : [];
  const found = await User.find({ _id: { $in: list }, deletedAt: null }).select('name').lean();
  return found.map(one => ({ person: one._id, name: one.name }));
}

/** The calls of a problem (on a line, or anywhere) in the last `days` */
const callsOf = (problem, line, days, now = new Date()) => Issue.find({
  problem, ...(line && { line }), createdAt: { $gte: new Date(now - days * DAY) }, isProblem: { $ne: false }, trial: { $ne: true }
}).select('_id').lean();

/**
 * A record as the screens read it: with its kind's name and questions, each step's state,
 * the causes its calls were closed with (beside its own), its actions, and how often the
 * problem came back since it closed ("Did it hold?").
 */
async function shaped(record, now = new Date()) {
  const one = record.toObject ? record.toObject() : record;
  const kind = (await listService.byKey('problem_solving_kinds')).get(one.kind);
  const calls = await Issue.find({ _id: { $in: one.calls || [] } }).select('description line status createdAt resolution.rootCause resolution.resolvedAt')
    .populate('line', 'name names').sort({ createdAt: -1 }).lean();
  const causes = await listService.byKey('root_causes');
  const causeName = key => causes.get(key)?.name || key || '';
  const since = one.closed?.at || null;
  const cameBack = since && one.problem
    ? await Issue.countDocuments({ problem: one.problem, ...(one.line && { line: one.line }), createdAt: { $gt: since }, isProblem: { $ne: false } })
    : null;
  const steps = Object.fromEntries(ProblemCase.STEPS.map((step) => {
    const at = one.steps?.[step] || {};
    return [step, { due: at.due || null, doneAt: at.doneAt || null, late: Boolean(at.due && !at.doneAt && new Date(at.due) < now) }];
  }));
  return {
    ...one,
    kindName: kind?.name || one.kind,
    kindNames: kind?.names || {},
    fields: kind?.extra?.fields || [],
    steps,
    callsShown: calls.map(call => ({ ...call, cause: call.resolution?.rootCause ? causeName(call.resolution.rootCause) : '' })),
    rootCauseName: one.cause?.rootCause ? causeName(one.cause.rootCause) : '',
    actions: await require('./actionService').hungOn('problem_solving', one._id),
    cameBack
  };
}

/**
 * Open a record. sent: { kind, title, source?, from?, problem?, line?, team?, answers? }.
 * From a problem, the calls of it in the rule's window (on the line, if one is given) are
 * its calls from the start.
 */
async function open(sent, user, now = new Date()) {
  const kind = await kindOf(sent?.kind);
  const title = text(sent?.title, 200);
  if (!title) throw APIError.validation('Say what the record is about');
  const source = ProblemCase.SOURCES.includes(sent.source) ? sent.source : 'floor';
  const record = new ProblemCase({ kind: kind.key, title, source, from: text(sent.from, 200), owner: me(user), team: await people(sent.team), createdBy: me(user) });
  if (sent.problem) {
    const Problem = require('../models/Problem');
    if (!ID.test(String(sent.problem)) || !(await Problem.exists({ _id: sent.problem }))) throw APIError.notFound('That problem was not found');
    record.problem = sent.problem;
  }
  if (sent.line) {
    const Asset = require('../models/Asset');
    if (!ID.test(String(sent.line)) || !(await Asset.exists({ _id: sent.line }))) throw APIError.notFound('That is not in the plant');
    record.line = sent.line;
  }
  if (record.problem) record.calls = (await callsOf(record.problem, record.line, await ruleService.get('problemSolvingDays'), now)).map(call => call._id);
  const days = kind.extra?.days || {};
  for (const step of ProblemCase.STEPS) record.steps[step] = { due: days[step] ? new Date(now.getTime() + days[step] * DAY) : null };
  if (sent.answers !== undefined && (kind.extra?.fields || []).length) {
    record.answers = await require('./fieldService').answersFrom(kind.extra.fields, sent.answers, { by: user.id });
  }
  record.history.push({ by: me(user), says: 'Opened' });
  await record.save();
  return shaped(record);
}

/**
 * Change what the record says: { title?, team?, cause?: { says, rootCause? }, containment?:
 * { kind, item, says? } | null, changed?: [{ kind, item?, says }], waitingOn?: string | null,
 * answers?, calls?: { add?, remove? }, holds?: { add?, remove? }, done?: step }
 */
async function change(id, sent, user) {
  const record = await find(id);
  if (!mayWork(record, user)) throw APIError.forbidden('Its owner, its team, or whoever manages problem solving works it');
  if (record.state === 'closed') throw APIError.conflict('It is closed', { reason: 'CLOSED' });
  const said = [];
  if (sent.title !== undefined) { const title = text(sent.title, 200); if (!title) throw APIError.validation('Say what the record is about'); record.title = title; }
  if (sent.team !== undefined) record.team = await people(sent.team);
  if (sent.cause !== undefined) {
    const says = text(sent.cause?.says, 2000);
    const rootCause = text(sent.cause?.rootCause, 80);
    if (rootCause && !(await listService.byKey('root_causes')).has(rootCause)) throw APIError.validation('That root cause is not one of the plant\'s');
    record.cause = { says, rootCause };
    if (says && !record.steps.cause?.doneAt) record.steps.cause = { ...record.steps.cause, doneAt: new Date() };
    said.push('The cause is said');
  }
  if (sent.containment !== undefined) {
    if (sent.containment === null) record.containment = { kind: null, item: null, says: '' };
    else {
      const kind = sent.containment.kind;
      if (!['temporary_fix', 'hold'].includes(kind) || !ID.test(String(sent.containment.item || ''))) throw APIError.validation('Containment is a temporary fix or a hold');
      const exists = kind === 'hold' ? await require('../models/Hold').exists({ _id: sent.containment.item })
        : await Issue.exists({ _id: sent.containment.item, 'resolution.temporary.isTemporary': true });
      if (!exists) throw APIError.notFound(kind === 'hold' ? 'That hold was not found' : 'That is not a temporary fix');
      record.containment = { kind, item: sent.containment.item, says: text(sent.containment.says, 300) };
      if (!record.steps.contain?.doneAt) record.steps.contain = { ...record.steps.contain, doneAt: new Date() };
      said.push('Contained');
    }
  }
  if (sent.changed !== undefined) {
    if (!Array.isArray(sent.changed) || sent.changed.length > 30) throw APIError.validation('Say what was changed, up to 30 things');
    record.changed = sent.changed.map((one) => {
      if (!ProblemCase.CHANGED.includes(one?.kind)) throw APIError.validation('What was changed is a setting, a check, a document or something else');
      const says = text(one.says, 300);
      if (!says) throw APIError.validation('Say what was changed');
      return { kind: one.kind, item: ID.test(String(one.item || '')) ? one.item : null, says };
    });
  }
  if (sent.waitingOn !== undefined) {
    const what = text(sent.waitingOn, 300);
    record.waitingOn = what ? { what, since: record.waitingOn?.what ? record.waitingOn.since : new Date() } : { what: '', since: null };
    said.push(what ? `Waiting on: ${what}` : 'No longer waiting');
  }
  if (sent.answers !== undefined) {
    const kind = await kindOf(record.kind);
    record.answers = await require('./fieldService').answersFrom(kind.extra?.fields || [], sent.answers, { was: record.answers || [], by: user.id });
  }
  for (const what of ['calls', 'holds']) {
    const sentList = sent[what];
    if (!sentList) continue;
    const add = (sentList.add || []).filter(one => ID.test(String(one)));
    const remove = new Set((sentList.remove || []).map(String));
    record[what] = [...new Set([...record[what].map(String), ...add])].filter(one => !remove.has(one));
  }
  for (const line of said) record.history.push({ by: me(user), says: line });
  await record.save();
  return shaped(record);
}

/** It closes when its actions are done and someone other than its owner says the fix held */
async function close(id, sent, user) {
  const record = await find(id);
  if (record.state === 'closed') throw APIError.conflict('It is closed already', { reason: 'CLOSED' });
  if (same(record.owner?.person, user.id)) throw APIError.forbidden('Someone other than its owner says the fix held');
  if (!record.cause?.says) throw APIError.conflict('Say its cause before it is closed', { reason: 'NO_CAUSE' });
  const open = await Action.countDocuments({ 'about.kind': 'problem_solving', 'about.item': record._id, state: { $in: ['open', 'parked'] } });
  if (open) throw APIError.conflict('Its actions are not all done', { reason: 'ACTIONS_OPEN', open });
  record.state = 'closed';
  record.closed = { by: me(user), at: new Date(), confirmedBy: me(user), note: text(sent?.note, 1000) };
  record.steps.close = { ...record.steps.close, doneAt: new Date() };
  record.history.push({ by: me(user), says: 'Closed: the fix held' });
  await record.save();
  return shaped(record);
}

/**
 * A call was just reported (the issue's save): it joins an open record of its problem (on
 * its line, or one for the whole plant); after a record closed, it opens that record again.
 */
async function callReported(issue) {
  if (!issue?.problem || issue.isProblem === false || issue.trial === true) return null;
  if (!(await require('./plantSettingsService').isModuleOn('problem_solving'))) return null;
  const match = { problem: issue.problem, $or: [{ line: null }, { line: issue.line }] };
  const open = await ProblemCase.findOne({ ...match, state: 'open' });
  if (open) {
    if (!open.calls.map(String).includes(String(issue._id))) {
      open.calls.push(issue._id);
      open.history.push({ says: `A new call joined it: ${issue.description || ''}`.slice(0, 500) });
      await open.save();
    }
    return open;
  }
  const closed = await ProblemCase.findOne({ ...match, state: 'closed' }).sort({ 'closed.at': -1 });
  if (!closed) return null;
  closed.reopened.push({ at: new Date(), call: issue._id, was: { by: closed.closed.by, at: closed.closed.at, confirmedBy: closed.closed.confirmedBy } });
  closed.state = 'open';
  closed.closed = undefined;
  closed.steps.close = { due: closed.steps.close?.due, doneAt: null };
  closed.calls.push(issue._id);
  closed.history.push({ says: `It came back, and was opened again: ${issue.description || ''}`.slice(0, 500) });
  await closed.save();
  return closed;
}

/** Whether a record is offered for a problem (on a line): it came back as often as the rule says, and none is open */
async function offer(problem, line, now = new Date()) {
  if (!ID.test(String(problem || ''))) throw APIError.validation('Say which problem');
  const [times, days] = await Promise.all([ruleService.get('problemSolvingTimes'), ruleService.get('problemSolvingDays')]);
  const count = (await callsOf(problem, ID.test(String(line || '')) ? line : null, days, now)).length;
  const already = await ProblemCase.findOne({ problem, state: 'open', $or: [{ line: null }, ...(line ? [{ line }] : [])] }).select('_id number').lean();
  return { offered: !already && count >= times, count, times, days, open: already || null };
}

/** The records: open or closed, or a person's own (owner or team) */
async function list({ state = 'open', mine = false } = {}, user) {
  const filter = { ...(state === 'closed' ? { state: 'closed' } : state === 'all' ? {} : { state: 'open' }) };
  if (mine) filter.$or = [{ 'owner.person': user.id }, { 'team.person': user.id }];
  const found = await ProblemCase.find(filter).sort({ createdAt: -1 }).limit(200).populate('problem', 'problemName').populate('line', 'name names').lean();
  const kinds = await listService.byKey('problem_solving_kinds');
  const now = new Date();
  return found.map(one => ({
    _id: one._id, number: one.number, title: one.title, state: one.state, kind: one.kind, kindName: kinds.get(one.kind)?.name || one.kind,
    source: one.source, owner: one.owner, problem: one.problem, line: one.line, calls: (one.calls || []).length, createdAt: one.createdAt,
    late: ProblemCase.STEPS.some(step => one.steps?.[step]?.due && !one.steps[step].doneAt && new Date(one.steps[step].due) < now),
    waitingOn: one.waitingOn?.what || ''
  }));
}

async function one(id) {
  const record = await ProblemCase.findById(ID.test(String(id)) ? id : null).populate('problem', 'problemName').populate('line', 'name names');
  if (!record) throw APIError.notFound('Problem-solving record not found');
  return shaped(record);
}

/** For "Who is told": each step past its day, not done, of an open record */
async function lateSteps(from, by) {
  const records = await ProblemCase.find({ state: 'open' }).select('number title steps owner line').lean();
  return records.flatMap(record => ProblemCase.STEPS
    .filter(step => record.steps?.[step]?.due && !record.steps[step].doneAt && new Date(record.steps[step].due) >= from && new Date(record.steps[step].due) <= by)
    .map(step => ({
      item: `${record._id}:${step}`, title: `Late (${step}): ${record.number}, ${record.title}`.slice(0, 300), body: record.owner?.name || '',
      link: `/problem-solving/${record._id}`, line: record.line, about: { kind: 'problem_solving', item: record._id }
    })));
}

module.exports = { open, change, close, callReported, offer, list, one, lateSteps, mayWork };
