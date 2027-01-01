// services/actionService.js
// Actions: the one place that reads and writes them.
// Anyone signed in sees and works the actions they own, and can add one for themselves.
// Seeing the plant's actions is VIEW_ACTIONS; adding one for someone else and changing
// anyone's is MANAGE_ACTIONS. The routes check the permission; this service says who may.

const Action = require('../models/Action');
const User = require('../models/User');
const { APIError } = require('../utils/APIError');
const { plantToday } = require('../config/timezone.config');

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const same = (a, b) => String(a || '') === String(b || '');
const text = (value, max, what) => {
  const said = typeof value === 'string' ? value.trim() : '';
  if (said.length > max) throw APIError.validation(`${what} has up to ${max} characters`);
  return said;
};
const refuse = message => { throw APIError.validation(message); };

/** A person on record, named as now: { person, name } */
async function named(personId, what = 'person') {
  const found = /^[a-f0-9]{24}$/i.test(String(personId || '')) && await User.findOne({ _id: personId, deletedAt: null }).select('name');
  if (!found || found.hasEnded()) refuse(`Pick a ${what} who is on record`);
  return { person: found._id, name: found.name };
}

/** When it is due, from a request: a day, an occasion in words, or neither */
function dueFrom(sent = {}) {
  const date = sent.date || null;
  const occasion = text(sent.occasion, 100, 'An occasion') || null;
  if (date && !DAY.test(date)) refuse('A date is written as YYYY-MM-DD');
  if (date && occasion) refuse('Give a date or an occasion, not both');
  return { date, occasion };
}
const dueSays = due => due?.date || due?.occasion || '';

/** What it hangs on, from a request: checked against the record, named as it is now */
async function aboutFrom(sent) {
  if (!sent || !sent.kind) return { kind: null, item: null, name: '', line: null };
  if (!Action.ABOUT.includes(sent.kind)) refuse('An action cannot hang on that');
  if (!/^[a-f0-9]{24}$/i.test(String(sent.item || ''))) refuse('Say what the action is about');
  if (sent.kind === 'issue') {
    const issue = await require('../models/Issue').findById(sent.item).select('description line').populate('line', 'name').lean();
    if (!issue) refuse('That issue was not found');
    return { kind: 'issue', item: issue._id, name: `${issue.description}${issue.line?.name ? `, ${issue.line.name}` : ''}`, line: issue.line?._id || null };
  }
  if (sent.kind === 'line' || sent.kind === 'asset') {
    const asset = await require('../models/Asset').findById(sent.item).select('name role').lean();
    if (!asset) refuse('That was not found in the plant\'s tree');
    return { kind: sent.kind, item: asset._id, name: asset.name, line: asset.role === 'line' ? asset._id : null };
  }
  if (sent.kind === 'problem_solving') {
    const record = await require('../models/ProblemCase').findById(sent.item).select('number title line').lean();
    if (!record) refuse('That problem-solving record was not found');
    return { kind: 'problem_solving', item: record._id, name: `${record.number}: ${record.title}`.slice(0, 200), line: record.line || null };
  }
  if (sent.kind === 'launch') {
    const launch = await require('../models/Launch').findById(sent.item).select('number title').lean();
    if (!launch) refuse('That launch was not found');
    return { kind: 'launch', item: launch._id, name: `${launch.number}: ${launch.title}`.slice(0, 200), line: null };
  }
  // The other records name themselves (their modules hang actions on them as they are rebuilt)
  return { kind: sent.kind, item: sent.item, name: text(sent.name, 200, 'A name'), line: null };
}

// An action hung on a record is also managed and seen by whoever manages and sees that record
const WITH_RECORD = {
  safety: { manage: 'MANAGE_SAFETY_INCIDENTS', see: 'VIEW_SAFETY_INCIDENTS', module: 'safety' },
  kaizen: { manage: 'MANAGE_KAIZEN', see: 'VIEW_KAIZEN', module: 'kaizen' },
  problem_solving: { manage: 'MANAGE_PROBLEM_SOLVING', see: 'VIEW_PROBLEM_SOLVING', module: 'problem_solving' },
  launch: { manage: 'MANAGE_LAUNCHES', see: 'VIEW_LAUNCHES', module: 'launches' }
};
/** The kinds of record whose module is switched off: their actions are left out of the lists */
async function kindsSwitchedOff() {
  const { isModuleOn } = require('./plantSettingsService');
  const off = await Promise.all(Object.entries(WITH_RECORD).map(async ([kind, record]) => ((await isModuleOn(record.module)) ? null : kind)));
  return off.filter(Boolean);
}
const manages = (user, kind) => user.hasPermission('MANAGE_ACTIONS') || Boolean(WITH_RECORD[kind] && user.hasPermission(WITH_RECORD[kind].manage));
const mayChange = (action, user) => manages(user, action.about?.kind) || same(action.owner?.person, user.id);
const maySee = (action, user) => user.hasPermission('VIEW_ACTIONS') || mayChange(action, user)
  || Boolean(WITH_RECORD[action.about?.kind] && user.hasPermission(WITH_RECORD[action.about.kind].see))
  || same(action.createdBy?.person, user.id) || same(action.passedUp?.to?.person, user.id) || same(action.passedUp?.by?.person, user.id);

async function found(id, user, { toChange = false } = {}) {
  const action = /^[a-f0-9]{24}$/i.test(String(id)) && await Action.findById(id);
  if (!action) throw APIError.notFound('Action not found');
  if (!maySee(action, user)) throw APIError.forbidden('This action is not yours to see');
  if (toChange && !mayChange(action, user)) throw APIError.forbidden('Only its owner, or someone who manages actions, changes an action');
  return action;
}

const me = user => ({ person: user.id, name: user.name });
const addNote = (action, user, words, photo) => action.notes.push({ text: words, by: user.id, name: user.name, at: new Date(), ...(photo && { photo }) });

// ---------- Writing ----------

/**
 * Add an action.
 * @param {object} sent - { what, owner?: person id, due?: { date | occasion }, about?: { kind, item, name? }, note?, check?: true where done has to be checked }
 * @param {object} user - req.user
 */
async function create(sent, user) {
  const what = text(sent.what, 500, 'What is to be done');
  if (!what) refuse('Say what is to be done');
  const owner = sent.owner && !same(sent.owner, user.id) ? await named(sent.owner, 'person to own it') : me(user);
  if (!same(owner.person, user.id) && !manages(user, sent.about?.kind)) throw APIError.forbidden('Your role lets you add actions for yourself');
  const due = dueFrom(sent.due);
  const action = new Action({ what, owner, due, firstDue: due, about: await aboutFrom(sent.about), createdBy: me(user), check: { asked: sent.check === true } });
  const note = text(sent.note, 1000, 'A note');
  if (note) addNote(action, user, note);
  return action.save();
}

/** Change what it says, who owns it, or when it is due. A new date is a move, and is counted. */
async function change(id, sent, user) {
  const action = await found(id, user, { toChange: true });
  if (action.state === 'done' || action.state === 'dropped') throw APIError.conflict('This action is closed. Reopen it first.', { reason: 'ACTION_CLOSED' });
  if (sent.what !== undefined) {
    const what = text(sent.what, 500, 'What is to be done');
    if (!what) refuse('Say what is to be done');
    action.what = what;
  }
  if (sent.owner !== undefined && !same(sent.owner, action.owner?.person)) {
    if (!manages(user, action.about?.kind)) throw APIError.forbidden('Only someone who manages actions gives one to another person');
    const owner = await named(sent.owner, 'person to own it');
    addNote(action, user, `Owner changed from ${action.owner?.name || 'nobody'} to ${owner.name}.`);
    action.owner = owner;
  }
  if (sent.due !== undefined) {
    const due = dueFrom(sent.due);
    if (dueSays(due) !== dueSays(action.due)) {
      const reason = text(sent.reason, 300, 'A reason');
      // The first date said is the first date; every change after it is a move
      if (!dueSays(action.firstDue)) action.firstDue = due;
      else {
        action.moves += 1;
        addNote(action, user, `Moved from ${dueSays(action.due) || 'no date'} to ${dueSays(due) || 'no date'}.${reason ? ` ${reason}` : ''}`);
      }
      action.due = due;
    }
  }
  return action.save();
}

async function note(id, sent, user) {
  const action = await found(id, user);
  const words = text(sent.text, 1000, 'A note');
  if (!words) refuse('Write the note');
  addNote(action, user, words, typeof sent.photo === 'string' ? sent.photo.slice(0, 500) : undefined);
  return action.save();
}

async function done(id, sent, user) {
  const action = await found(id, user, { toChange: true });
  if (action.state === 'done') throw APIError.conflict('This action is done already', { reason: 'ACTION_CLOSED' });
  const words = text(sent?.note, 1000, 'A note');
  if (words) addNote(action, user, words);
  Object.assign(action, { state: 'done', doneAt: new Date(), doneBy: me(user), parked: undefined });
  return action.save();
}

/**
 * A done action is checked: someone who manages the record it hangs on says it was done,
 * and how well it worked. { effectiveness? }
 */
async function check(id, sent, user) {
  const action = await found(id, user);
  if (!manages(user, action.about?.kind)) throw APIError.forbidden('An action is checked by someone who manages what it is about');
  if (action.state !== 'done') throw APIError.conflict('An action is checked once it is done', { reason: 'ACTION_NOT_DONE' });
  action.check = { asked: true, by: me(user), at: new Date(), effectiveness: text(sent?.effectiveness, 40, 'How well it worked') || undefined };
  return action.save();
}

/** Every action hung on one record, oldest first (the route has checked the person may see the record) */
const hungOn = (kind, item) => Action.find({ 'about.kind': kind, 'about.item': item }).sort({ createdAt: 1 }).lean();

async function reopen(id, user) {
  const action = await found(id, user, { toChange: true });
  if (action.state === 'open') throw APIError.conflict('This action is open', { reason: 'ACTION_OPEN' });
  addNote(action, user, `Reopened (it was ${action.state}).`);
  Object.assign(action, { state: 'open', doneAt: undefined, doneBy: undefined, parked: undefined, droppedReason: undefined });
  // (what was checked is the doing that has just been undone)
  action.check = { asked: Boolean(action.check?.asked) };
  return action.save();
}

/** Park it: not being worked, with why and the day to look again */
async function park(id, sent, user) {
  const action = await found(id, user, { toChange: true });
  if (action.state !== 'open') throw APIError.conflict('Only an open action is parked', { reason: 'ACTION_NOT_OPEN' });
  const reason = text(sent.reason, 300, 'A reason');
  if (!reason) refuse('Say why it is parked');
  if (!DAY.test(sent.lookAgainOn || '')) refuse('Say the day to look at it again, as YYYY-MM-DD');
  action.state = 'parked';
  action.parked = { reason, lookAgainOn: sent.lookAgainOn, at: new Date(), by: user.id };
  addNote(action, user, `Parked until ${sent.lookAgainOn}. ${reason}`);
  return action.save();
}

async function drop(id, sent, user) {
  const action = await found(id, user, { toChange: true });
  if (action.state === 'dropped' || action.state === 'done') throw APIError.conflict('This action is closed', { reason: 'ACTION_CLOSED' });
  const reason = text(sent.reason, 300, 'A reason');
  if (!reason) refuse('Say why it is dropped');
  Object.assign(action, { state: 'dropped', droppedReason: reason, parked: undefined });
  addNote(action, user, `Dropped. ${reason}`);
  return action.save();
}

/** Pass it up to a person. The sender sees when that person opened it. */
async function passUp(id, sent, user) {
  const action = await found(id, user);
  if (!mayChange(action, user) && !same(action.createdBy?.person, user.id)) throw APIError.forbidden('Only its owner, the person who added it, or someone who manages actions passes an action up');
  if (action.state === 'done' || action.state === 'dropped') throw APIError.conflict('This action is closed', { reason: 'ACTION_CLOSED' });
  const to = await named(sent.to, 'person to pass it to');
  if (same(to.person, user.id)) refuse('Pick someone else');
  const why = text(sent.note, 1000, 'A note');
  action.passedUp = { to, by: me(user), at: new Date(), openedAt: undefined };
  addNote(action, user, `Passed up to ${to.name}.${why ? ` ${why}` : ''}`);
  await action.save();
  // The person it went to is told; so is whoever the plant's rules name
  const tellService = require('./tellService');
  const what = { title: `Passed up to you: ${action.what}`.slice(0, 300), body: why, link: '/actions', about: { kind: 'action', item: action._id } };
  tellService.direct(to.person, 'action.passed_up', what);
  tellService.happened('action.passed_up', { ...what, title: `Passed up to ${to.name}: ${action.what}`.slice(0, 300) });
  return action;
}

/** One action. The person it was passed up to opening it is kept, once. */
async function open(id, user) {
  const action = await found(id, user);
  if (same(action.passedUp?.to?.person, user.id) && !action.passedUp.openedAt) {
    action.passedUp.openedAt = new Date();
    await action.save();
  }
  return action;
}

// ---------- Lists ----------

const LISTS = ['mine', 'overdue', 'passed_up', 'all', 'parked', 'closed'];

/**
 * A list of actions for a person.
 *   mine       open or parked, owned by the person
 *   overdue    open, with a day that has passed; the plant's with VIEW_ACTIONS, else the person's own
 *   passed_up  passed up by the person or to the person, still open
 *   all        the plant's open actions (VIEW_ACTIONS): the long-term list
 *   parked     parked ones; closed: done or dropped, newest first
 * @param {object} [more] - about: { kind, item } to list what hangs on one record
 */
async function list(which, user, { about } = {}) {
  if (!LISTS.includes(which)) refuse('There is no such list');
  const seesAll = user.hasPermission('VIEW_ACTIONS') || user.hasPermission('MANAGE_ACTIONS');
  const own = { $or: [{ 'owner.person': user.id }, { 'createdBy.person': user.id }, { 'passedUp.to.person': user.id }, { 'passedUp.by.person': user.id }] };
  const today = plantToday();
  const filters = {
    mine: { state: { $in: ['open', 'parked'] }, 'owner.person': user.id },
    overdue: { state: 'open', 'due.date': { $ne: null, $lt: today }, ...(seesAll ? {} : own) },
    passed_up: { state: { $in: ['open', 'parked'] }, $or: [{ 'passedUp.by.person': user.id }, { 'passedUp.to.person': user.id }] },
    all: { state: 'open', ...(seesAll ? {} : own) },
    parked: { state: 'parked', ...(seesAll ? {} : own) },
    closed: { state: { $in: ['done', 'dropped'] }, ...(seesAll ? {} : own) }
  };
  const filter = { ...filters[which] };
  if (about?.kind && about?.item) Object.assign(filter, { 'about.kind': about.kind, 'about.item': about.item });
  else {
    const off = await kindsSwitchedOff();
    if (off.length) filter['about.kind'] = { $nin: off };
  }
  const actions = await Action.find(filter).sort(which === 'closed' ? { updatedAt: -1 } : { 'due.date': 1, createdAt: 1 }).limit(300).lean();
  // No day comes after every day; an occasion sits with the ones with no day
  const withDay = actions.filter(action => action.due?.date);
  return [...withDay, ...actions.filter(action => !action.due?.date)].map(action => ({ ...action, overdue: isOverdue(action, today) }));
}

// ---------- On an issue set aside ----------

const isOverdue = (action, today = plantToday()) => action.state === 'open' && Boolean(action.due?.date) && action.due.date < today;
// What an issue carries of the action it was set aside with (the plan and its day are
// stored on the action only). Answers built with a query populate it; lists built another
// way (an aggregate) fill it with onDeferrals(). The screens say "overdue" from the day.
const ON_ISSUE = 'what due firstDue moves owner state';

/** Plain issues (one or a list): each deferral's action id becomes what the action says */
async function onDeferrals(issues) {
  const all = (Array.isArray(issues) ? issues : [issues]).filter(issue => issue?.deferral?.action);
  if (!all.length) return issues;
  const actions = await Action.find({ _id: { $in: all.map(issue => issue.deferral.action) } }).select(ON_ISSUE).lean();
  const byId = new Map(actions.map(action => [String(action._id), action]));
  all.forEach((issue) => { issue.deferral.action = byId.get(String(issue.deferral.action)) || null; });
  return issues;
}

/** Actions are closed from the record they hang on: done or dropped, with a note saying why */
async function closeAll(filter, state, words, personId) {
  const by = personId ? await named(personId).catch(() => null) : null;
  const at = new Date();
  await Action.updateMany({ ...filter, state: { $in: ['open', 'parked'] } }, {
    $set: { state, ...(state === 'done' ? { doneAt: at, ...(by && { doneBy: by }) } : { droppedReason: words }) },
    $unset: { parked: 1 },
    $push: { notes: { text: words, ...(by && { by: by.person, name: by.name }), at } }
  });
}

// The actions an issue was set aside with, where still open: done when the issue is fixed,
// dropped when it is set aside again with a new plan
const deferralsOf = issue => ({ _id: { $in: [issue.deferral?.action, ...(issue.deferral?.history || []).map(past => past.action)].filter(Boolean) } });
const issueResolved = issue => closeAll(deferralsOf(issue), 'done', 'The issue was resolved', [...(issue.resolvedBy || [])].pop());
const issueSetAsideAgain = (issue, user) => closeAll(deferralsOf(issue), 'dropped', 'The issue was set aside again with a new plan', user.id);
/** The record an action hangs on says the work is done (a kaizen marked done) */
const doneWith = (id, words, user) => closeAll({ _id: id }, 'done', words, user.id);

/** How many of each list a person has, for the page's tabs and the menu */
async function counts(user) {
  const [mine, overdue, passedUp] = await Promise.all([list('mine', user), list('overdue', user), list('passed_up', user)]);
  return { mine: mine.length, overdue: overdue.length, passedUp: passedUp.length };
}

module.exports = { LISTS, create, change, note, done, check, hungOn, reopen, park, drop, passUp, open, list, counts, ON_ISSUE, onDeferrals, issueResolved, issueSetAsideAgain, doneWith };
