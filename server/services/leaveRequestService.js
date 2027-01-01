// services/leaveRequestService.js
// Asking for time off and answering it, the one writer of
// models/LeaveRequest.js.
//
// Time off is counted in the hours the person was due to work each day (their crew's pattern,
// or their shift on the plant's working days: services/crewService.js), so a day they were off
// or a holiday costs nothing. Before asking, a person sees what they have, what they will have
// on that day, and who of their crew or trade is off then. A request goes to whom they report
// to (or that person's stand-in), and anyone further up that same line may answer it, and
// nobody else. The plant's rules: notice, days nobody may take, how many may be off (gone
// over with a reason), a second approval over a length. Approved, its taken lines are written;
// called off after that, returned lines give them back. The person is told of the answer.

const LeaveRequest = require('../models/LeaveRequest');
const LeaveLine = require('../models/LeaveLine');
const User = require('../models/User');
const { APIError } = require('../utils/APIError');
const leaveService = require('./leaveService');
const ruleService = require('./ruleService');

const DAY = 24 * 3600 * 1000;
const ID = /^[a-f0-9]{24}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const same = (a, b) => String(a || '') === String(b || '');
const me = user => ({ person: user.id, name: user.name || '' });

function daysBetween(from, to) {
  if (!DATE.test(String(from || '')) || !DATE.test(String(to || ''))) throw APIError.validation('Say the days as YYYY-MM-DD');
  if (to < from) throw APIError.validation('It ends on or after the day it starts');
  const out = [];
  for (let at = new Date(`${from}T12:00:00Z`); at.toISOString().slice(0, 10) <= to; at = new Date(at.getTime() + DAY)) out.push(at.toISOString().slice(0, 10));
  if (out.length > 90) throw APIError.validation('Ask for up to 90 days at a time');
  return out;
}

/**
 * What each day costs: the minutes the person was due, or the hours asked for on one day (a
 * part day), in the leave type's smallest piece.
 */
async function costOf(person, type, days, hours) {
  const crewService = require('./crewService');
  const out = [];
  for (const day of days) {
    const due = await crewService.minutesDue(person, day);
    if (due === null) throw APIError.validation('Your crew or shift is not set: whoever keeps the records sets it first');
    out.push({ day, minutes: due });
  }
  if (hours !== undefined && hours !== null && hours !== '') {
    if (days.length !== 1) throw APIError.validation('Part of a day is asked for one day at a time');
    const asked = Math.round(Number(hours) * 60);
    if (!Number.isFinite(asked) || asked <= 0 || asked > out[0].minutes) throw APIError.validation('Ask for no more hours than you were due that day');
    const smallest = type.extra?.smallest || 'hour';
    if (smallest === 'shift' && asked !== out[0].minutes) throw APIError.validation('This leave is taken a whole shift at a time');
    if (smallest === 'half_shift' && asked !== out[0].minutes && asked * 2 !== out[0].minutes) throw APIError.validation('This leave is taken half a shift or a shift at a time');
    if (smallest === 'hour' && asked % 60 !== 0) throw APIError.validation('This leave is taken in whole hours');
    out[0].minutes = asked;
  }
  return out;
}

/** Whom the person reports to (or their stand-in) and everyone further up that line */
async function upLine(personId, depth = 6) {
  const peopleService = require('./peopleService');
  const seen = new Set();
  let level = await peopleService.whoTheyReportTo(personId);
  for (let step = 0; step < depth && level.length; step += 1) {
    const next = [];
    for (const one of level) {
      if (seen.has(String(one._id)) || same(one._id, personId)) continue;
      seen.add(String(one._id));
      next.push(...(await peopleService.whoTheyReportTo(one._id, { away: null })));
    }
    level = next;
  }
  return [...seen];
}

/** Who of the person's crew or trades is off on each of these days (approved or asked) */
async function othersOff(person, days, exceptId = null) {
  const peers = await User.find({ _id: { $ne: person._id }, deletedAt: null, $or: [...(person.crew ? [{ crew: person.crew }] : []), ...((person.trades || []).length ? [{ trades: { $in: person.trades } }] : [])] })
    .select('_id name').lean();
  if (!peers.length) return { most: 0, people: [] };
  const requests = await LeaveRequest.find({ person: { $in: peers.map(one => one._id) }, state: { $in: ['asked', 'approved', 'cancel_asked'] }, from: { $lte: days[days.length - 1] }, to: { $gte: days[0] }, ...(exceptId && { _id: { $ne: exceptId } }) })
    .select('person from to state').lean();
  const names = new Map(peers.map(one => [String(one._id), one.name]));
  const perDay = days.map(day => new Set(requests.filter(one => one.from <= day && one.to >= day).map(one => String(one.person))).size);
  return { most: Math.max(0, ...perDay), people: [...new Set(requests.map(one => names.get(String(one.person))))].filter(Boolean) };
}

/** The balance checks a request must pass: its limit, and what is there (less what may be advanced) */
async function checkBalance(person, type, minutes, from, exceptId = null) {
  if (type.extra?.limit) {
    const { per, hours } = type.extra.limit;
    if (per === 'event' && minutes > hours * 60) throw APIError.conflict(`This leave is up to ${hours} hours at a time`, { reason: 'OVER_LIMIT' });
    if (per === 'year') {
      const year = String(from).slice(0, 4);
      const taken = await LeaveRequest.aggregate([{ $match: { person: person._id, type: type.key, state: { $in: ['asked', 'approved', 'cancel_asked'] }, from: { $gte: `${year}-01-01`, $lte: `${year}-12-31` }, ...(exceptId && { _id: { $ne: exceptId } }) } }, { $group: { _id: null, minutes: { $sum: '$minutes' } } }]);
      if ((taken[0]?.minutes || 0) + minutes > hours * 60) throw APIError.conflict(`This leave is up to ${hours} hours a year`, { reason: 'OVER_LIMIT' });
    }
  }
  if (!type.extra?.balance) return null;
  const at = new Date(`${from}T23:59:59Z`);
  const there = (await leaveService.balances(person._id, at)).find(one => one.type === type.key)?.minutes || 0;
  const rule = person.hrGroup && await require('../models/EarningRule').findOne({ type: type.key, group: person.hrGroup }).select('advanceHours').lean();
  if (there - minutes < -((rule?.advanceHours || 0) * 60)) throw APIError.conflict('There is not enough of it on that day', { reason: 'NOT_ENOUGH', there });
  return there - minutes;
}

/**
 * What asking would look like, before asking: { days, minutes, balanceNow, balanceThen, others }
 */
async function preview(user, sent) {
  const person = await User.findById(user.id).select('_id name crew shift trades hrGroup').lean();
  const type = await leaveService.typeOf(sent.type);
  const days = await costOf(person, type, daysBetween(sent.from, sent.to || sent.from), sent.hours);
  const minutes = days.reduce((sum, one) => sum + one.minutes, 0);
  const now = (await leaveService.balances(person._id)).find(one => one.type === type.key)?.minutes ?? null;
  const then = type.extra?.balance ? ((await leaveService.balances(person._id, new Date(`${days[0].day}T23:59:59Z`))).find(one => one.type === type.key)?.minutes || 0) - minutes : null;
  return { days, minutes, balanceNow: now, balanceThen: then, others: await othersOff(person, days.map(one => one.day)) };
}

/** The taken lines of an approved request, a line each day it costs */
async function take(request) {
  for (const one of request.days.filter(day => day.minutes > 0)) {
    await leaveService.write({ person: request.person, type: request.type, kind: 'taken', minutes: -one.minutes, at: new Date(`${one.day}T12:00:00Z`), request: request._id });
  }
}

function tellThePerson(request, says) {
  require('./tellService').direct(request.person, 'leave.answered', {
    title: says.slice(0, 300), body: `${request.from}${request.to !== request.from ? ` to ${request.to}` : ''}`, link: '/hr', about: { kind: 'leave', item: request._id }
  });
}

/** Ask: { type, from, to?, hours?, note? }. A type that needs no approving is approved at once. */
async function ask(sent, user) {
  const person = await User.findById(user.id).select('_id name crew shift trades hrGroup').lean();
  const type = await leaveService.typeOf(sent?.type);
  const dayList = daysBetween(sent.from, sent.to || sent.from);
  const days = await costOf(person, type, dayList, sent.hours);
  const minutes = days.reduce((sum, one) => sum + one.minutes, 0);
  if (!minutes) throw APIError.validation('You were not due to work on those days');
  if (type.extra?.approval) {
    const notice = await ruleService.get('leaveNoticeDays');
    const today = require('../config/timezone.config').plantToday();
    if (notice && (new Date(`${dayList[0]}T12:00:00Z`) - new Date(`${today}T12:00:00Z`)) / DAY < notice) throw APIError.conflict(`Ask for this ${notice} days ahead`, { reason: 'NOTICE' });
    const closed = ((await require('../models/HrSettings').get()).closedDays || []).find(one => dayList.some(day => day >= one.from && day <= one.to));
    if (closed) throw APIError.conflict(`Nobody may take time off from ${closed.from} to ${closed.to}${closed.why ? `: ${closed.why}` : ''}`, { reason: 'CLOSED_DAYS' });
  }
  await checkBalance(person, type, minutes, dayList[0]);
  const approvers = type.extra?.approval ? await upLine(person._id) : [];
  if (type.extra?.approval && !approvers.length) throw APIError.conflict('You report to nobody yet: whoever keeps the records sets it first', { reason: 'NO_APPROVER' });
  const second = await ruleService.get('leaveSecondOverDays');
  const request = await LeaveRequest.create({
    person: person._id, type: type.key, from: dayList[0], to: dayList[dayList.length - 1], days, minutes,
    note: typeof sent.note === 'string' ? sent.note.trim().slice(0, 500) : '', approvers,
    needsSecond: Boolean(type.extra?.approval && second && days.filter(one => one.minutes > 0).length > second),
    state: type.extra?.approval ? 'asked' : 'approved'
  });
  if (request.state === 'approved') await take(request);
  return request.toObject();
}

/** Whether a person may answer a request: in the line above its person, and not their own */
async function mayAnswer(request, user) {
  if (same(request.person, user.id)) return false;
  return (await upLine(request.person)).includes(String(user.id));
}

/** Answer: { said: 'approved'|'refused', why?, over? } — over: why the most off is gone over */
async function answer(id, sent, user) {
  const request = ID.test(String(id)) && await LeaveRequest.findById(id);
  if (!request) throw APIError.notFound('That request was not found');
  if (!['asked', 'cancel_asked'].includes(request.state)) throw APIError.conflict('It is not waiting for an answer', { reason: 'ANSWERED' });
  if (!(await mayAnswer(request, user))) throw APIError.forbidden('Only someone in the line its person reports to answers it');
  const said = sent?.said;
  if (!['approved', 'refused'].includes(said)) throw APIError.validation('Approve or refuse it');
  const why = typeof sent.why === 'string' ? sent.why.trim().slice(0, 300) : '';
  if (said === 'refused' && !why) throw APIError.validation('Say why it is refused');

  if (request.state === 'cancel_asked') {
    // Calling off approved time off: approved, it is given back
    request.answers.push({ by: me(user), at: new Date(), said, why });
    if (said === 'approved') {
      for (const line of await LeaveLine.find({ request: request._id, kind: 'taken' }).lean()) {
        await leaveService.write({ person: line.person, type: line.type, kind: 'returned', minutes: -line.minutes, at: line.at, request: request._id });
      }
      request.state = 'cancelled';
    } else request.state = 'approved';
    await request.save();
    tellThePerson(request, said === 'approved' ? 'Your time off is called off' : `Your time off stands: ${why}`);
    return request.toObject();
  }

  if (said === 'refused') {
    request.answers.push({ by: me(user), at: new Date(), said, why });
    request.state = 'refused';
    await request.save();
    tellThePerson(request, `Your time off was refused: ${why}`);
    return request.toObject();
  }
  const person = await User.findById(request.person).select('_id crew trades hrGroup').lean();
  const most = await ruleService.get('leaveMaxOff');
  if (most) {
    const others = await othersOff(person, request.days.map(one => one.day), request._id);
    const over = typeof sent.over === 'string' ? sent.over.trim().slice(0, 300) : '';
    if (others.most >= most && !over) throw APIError.conflict(`${others.most} of the crew or trade are off then already`, { reason: 'TOO_MANY_OFF', others });
    if (over) request.overWhy = over;
  }
  const type = await leaveService.typeOf(request.type);
  await checkBalance(person, type, request.minutes, request.from, request._id);
  const firstBy = request.answers.find(one => one.said === 'approved');
  if (request.needsSecond && !firstBy) {
    request.answers.push({ by: me(user), at: new Date(), said, why });
    await request.save();
    return request.toObject();
  }
  if (request.needsSecond && firstBy) {
    // The second is the first approver's own manager, or anyone above them
    if (same(firstBy.by.person, user.id) || !(await upLine(firstBy.by.person)).includes(String(user.id))) throw APIError.forbidden('The second approval is by the first approver\'s own manager');
  }
  request.answers.push({ by: me(user), at: new Date(), said, why });
  request.state = 'approved';
  await request.save();
  await take(request);
  tellThePerson(request, 'Your time off is approved');
  return request.toObject();
}

/** The person asks to call off their time off: before approval it is called off; after, it goes back to the approver */
async function cancel(id, sent, user) {
  const request = ID.test(String(id)) && await LeaveRequest.findById(id);
  if (!request) throw APIError.notFound('That request was not found');
  if (!same(request.person, user.id)) throw APIError.forbidden('Only the person calls off their own time off');
  const why = typeof sent?.why === 'string' ? sent.why.trim().slice(0, 300) : '';
  if (request.state === 'asked') request.state = 'cancelled';
  else if (request.state === 'approved') {
    const type = await leaveService.typeOf(request.type);
    if (!type.extra?.approval) {
      for (const line of await LeaveLine.find({ request: request._id, kind: 'taken' }).lean()) {
        await leaveService.write({ person: line.person, type: line.type, kind: 'returned', minutes: -line.minutes, at: line.at, request: request._id });
      }
      request.state = 'cancelled';
    } else request.state = 'cancel_asked';
  } else throw APIError.conflict('It cannot be called off now', { reason: 'TOO_LATE' });
  request.cancelWhy = why;
  await request.save();
  return request.toObject();
}

/** A person's own requests, and those waiting for this person to answer */
async function mine(user) {
  const own = await LeaveRequest.find({ person: user.id }).sort({ from: -1 }).limit(100).lean();
  const waiting = await LeaveRequest.find({ approvers: user.id, state: { $in: ['asked', 'cancel_asked'] } }).sort({ from: 1 }).populate('person', 'name').lean();
  return { own, toAnswer: waiting };
}

/** For "Who is told": requests waiting for an answer since between two moments */
async function unanswered(from, by) {
  const waiting = await LeaveRequest.find({ state: { $in: ['asked', 'cancel_asked'] }, updatedAt: { $gte: from, $lte: by } }).populate('person', 'name').lean();
  return waiting.map(one => ({ item: `${one._id}:${one.state}`, title: `Time off waiting: ${one.person?.name || ''}, ${one.from}`.slice(0, 300), link: '/hr', about: { kind: 'leave', item: one._id } }));
}

module.exports = { ask, answer, cancel, preview, mine, unanswered, upLine, mayAnswer };
