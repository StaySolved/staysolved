// services/tellService.js
// Who is told. The one place anything is sent from: an event that happens
// (config/events.js) is matched against the rules the plant wrote (models/TellRule.js), the
// people each rule names are found, and each is told by the rule's channels. Everything
// sent is kept (models/Notice.js): what, to whom, by which channel, whether it failed.
//
// Telling never holds up, and never fails, the thing that happened: happened() answers at
// once and does its work after.

const mongoose = require('mongoose');
const EVENTS = require('../config/events');
const TellRule = require('../models/TellRule');
const Notice = require('../models/Notice');
const User = require('../models/User');
const { APIError } = require('../utils/APIError');
const { logger } = require('../utils/errorHandler');
const { isDemoMode } = require('../config/demoMode');
const { isTestCopy } = require('../config/testCopy');

const isId = value => /^[a-f0-9]{24}$/i.test(String(value || ''));
const ids = list => [...new Set((Array.isArray(list) ? list : []).map(String))];

// ---------- The rules ----------

/** The events a rule can be written for: [{ key, says }] */
const events = () => Object.entries(EVENTS).filter(([, event]) => !event.own).map(([key, event]) => ({ key, says: event.says, ...(event.state && { state: true, usual: event.usual }) }));

/** A rule from a request: { name, event, area?, shift?, urgentOnly?, roles?, trades?, people?, channels?, isActive? } */
async function saveRule(id, sent, user) {
  const rule = id ? await TellRule.findById(isId(id) ? id : null) : new TellRule({ addedBy: user.id });
  if (!rule) throw APIError.notFound('That rule was not found');
  const name = typeof sent.name === 'string' ? sent.name.trim() : '';
  if (!name || name.length > 120) throw APIError.validation('A rule needs a name of up to 120 characters');
  if (!EVENTS[sent.event] || EVENTS[sent.event].own) throw APIError.validation('Pick what the rule is for');
  let area = { item: null, name: '' };
  if (sent.area) {
    const thing = isId(sent.area) && await require('../models/Asset').findById(sent.area).inUse().select('name').lean();
    if (!thing) throw APIError.validation('That area is not in the plant\'s tree');
    area = { item: thing._id, name: thing.name };
  }
  const shift = sent.shift || null;
  if (shift && !require('../config/timezone.config').SHIFT_KEYS.includes(shift)) throw APIError.validation('That shift is not one of the plant\'s');
  const [roles, trades, people, onCall] = [ids(sent.roles), ids(sent.trades), ids(sent.people), ids(sent.onCall)];
  if ([...roles, ...trades, ...people, ...onCall].some(one => !isId(one))) throw APIError.validation('Pick who is told from the lists');
  const counts = await Promise.all([
    require('../models/Role').countDocuments({ _id: { $in: roles } }),
    require('../models/Trade').countDocuments({ _id: { $in: [...new Set([...trades, ...onCall])] } }),
    User.countDocuments({ _id: { $in: people } })
  ]);
  if (counts[0] !== roles.length || counts[1] !== new Set([...trades, ...onCall]).size || counts[2] !== people.length) throw APIError.validation('Someone the rule names was not found');
  // Something in a state: after how many minutes in it
  let after = null;
  if (EVENTS[sent.event].state) {
    after = sent.after === undefined || sent.after === '' || sent.after === null ? EVENTS[sent.event].usual : Number(sent.after);
    if (!Number.isInteger(after) || after < 0 || after > 60 * 24 * 60) throw APIError.validation('Say after how many minutes, from 0 to 60 days');
  }
  const channels = ids(sent.channels === undefined ? ['app'] : sent.channels);
  if (!channels.length || channels.some(one => !TellRule.CHANNELS.includes(one))) throw APIError.validation('Pick how they are told: in the app, by email, or the plant\'s own channels');
  // (the plant's channels need nobody named; the others do)
  if (channels.some(one => one !== 'plant') && !(roles.length + trades.length + people.length + onCall.length)) throw APIError.validation('Say who is told: a role, a trade, a person, or whoever is on call');
  Object.assign(rule, { name, event: sent.event, area, shift, after, urgentOnly: sent.urgentOnly === true, roles, trades, people, onCall, channels });
  if (sent.isActive === false && rule.switchedOffAt == null) Object.assign(rule, { switchedOffAt: new Date(), switchedOffBy: user.id });
  if (sent.isActive === true) Object.assign(rule, { switchedOffAt: null, switchedOffBy: null });
  await rule.save();
  return rule.toObject({ virtuals: true });
}

async function removeRule(id) {
  const rule = isId(id) && await TellRule.findById(id);
  if (!rule) throw APIError.notFound('That rule was not found');
  await rule.deleteOne();
}

/** The people a rule reaches today: in use, holding one of its roles or trades, or named */
async function reaches(rule) {
  // (whoever is on call this week for the trades the rule names)
  const called = rule.onCall?.length
    ? (await require('../models/OnCall').find({ trade: { $in: rule.onCall }, week: thisWeek() }).select('person').lean()).map(one => one.person.person)
    : [];
  const any = [
    ...(rule.roles?.length ? [{ dynamicRole: { $in: rule.roles } }, { additionalRoles: { $in: rule.roles } }] : []),
    ...(rule.trades?.length ? [{ trades: { $in: rule.trades } }] : []),
    ...(rule.people?.length || called.length ? [{ _id: { $in: [...(rule.people || []), ...called] } }] : [])
  ];
  if (!any.length) return [];
  return User.find({ $or: any, deletedAt: null, isActive: { $ne: false }, isDisplayAccount: { $ne: true } }).select('name email language tell').lean();
}

/** The rules, each with how many people it reaches (a rule that reaches nobody says so) */
async function rules() {
  const found = await TellRule.find().sort({ event: 1, name: 1 })
    .populate('roles', 'name').populate('trades', 'name names').populate('people', 'name').populate('onCall', 'name names').lean();
  return Promise.all(found.map(async rule => ({
    ...rule, isActive: rule.switchedOffAt == null,
    reaches: (await reaches({ ...rule, roles: rule.roles.map(one => one._id), trades: rule.trades.map(one => one._id), people: rule.people.map(one => one._id), onCall: (rule.onCall || []).map(one => one._id) })).length,
    plant: rule.channels.includes('plant')
  })));
}

/** What a rule is written from: the plant's roles, trades, people, areas and shifts */
async function choices() {
  const [roles, trades, people, areas] = await Promise.all([
    require('../models/Role').find({ deletedAt: null }).select('name').sort({ name: 1 }).lean(),
    require('../models/Trade').find().select('name names').sort({ name: 1 }).lean(),
    User.find({ deletedAt: null, isDisplayAccount: { $ne: true } }).select('name').sort({ name: 1 }).lean(),
    require('../models/Asset').find({ role: { $in: ['area', 'line'] } }).inUse().select('name names role').sort({ name: 1 }).lean()
  ]);
  const { SHIFT_KEYS, SHIFTS } = require('../config/timezone.config');
  return { roles, trades, people, areas, shifts: SHIFT_KEYS.map(key => ({ key, name: SHIFTS[key]?.ownName || key })) };
}

// ---------- On call ----------

const weekOf = date => require('../config/timezone.config').startOfPlantWeek(date).format('YYYY-MM-DD');
const thisWeek = () => weekOf(new Date());

/**
 * Who is on call for each trade, this week and next:
 * { weeks: [this, next], trades: [{ _id, name, names, onCall: { [week]: { person, name } } }] }
 */
async function onCall() {
  const weeks = [thisWeek(), weekOf(new Date(Date.now() + 7 * 24 * 3600 * 1000))];
  const [trades, set] = await Promise.all([
    require('../models/Trade').find().select('name names order').sort({ order: 1, name: 1 }).lean(),
    require('../models/OnCall').find({ week: { $in: weeks } }).lean()
  ]);
  return {
    weeks,
    trades: trades.map(trade => ({
      ...trade,
      onCall: Object.fromEntries(set.filter(one => String(one.trade) === String(trade._id)).map(one => [one.week, one.person]))
    }))
  };
}

/** Say who is on call for a trade in a week: { trade, week, person } (no person: nobody) */
async function setOnCall(sent, user) {
  const OnCall = require('../models/OnCall');
  const trade = isId(sent?.trade) && await require('../models/Trade').findById(sent.trade).select('_id').lean();
  if (!trade) throw APIError.validation('Pick the trade from the plant\'s list');
  const { weeks } = await onCall();
  if (!weeks.includes(sent.week)) throw APIError.validation('On call is set for this week or the next');
  if (!sent.person) {
    await OnCall.deleteOne({ trade: trade._id, week: sent.week });
    return null;
  }
  const person = isId(sent.person) && await User.findOne({ _id: sent.person, deletedAt: null, isDisplayAccount: { $ne: true } }).select('name').lean();
  if (!person) throw APIError.validation('That person was not found');
  return OnCall.findOneAndUpdate({ trade: trade._id, week: sent.week }, { $set: { person: { person: person._id, name: person.name }, setBy: user.id } }, { upsert: true, returnDocument: 'after' }).lean();
}

// ---------- Something happened ----------

/** The area a line is in: the nearest thing above it in the tree that is an area */
async function areasOf(lineId) {
  if (!lineId) return [];
  const line = await require('../models/Asset').findById(lineId).select('ancestors').lean();
  return [String(lineId), ...(line?.ancestors || []).map(String)];
}

/**
 * Something happened that people may be told about.
 * @param {string} event - a key of config/events.js
 * @param {object} what - { title, body?, link?, line?: id, urgent?: boolean, about?: { kind, item },
 *   alert?: what the plant's own channels are sent (services/alertService.js) }
 * @returns {Promise<object[]>} the notices kept, once everything has been sent (tests wait for it)
 */
async function happened(event, what) {
  try {
    if (!EVENTS[event]) throw new Error(`Unknown event ${event}`);
    const written = await TellRule.find({ event }).lean();
    // With no rule written for it, an event of today goes where it always went
    const matching = written.length
      ? await matchingRules(written.filter(rule => rule.switchedOffAt == null), what)
      : (EVENTS[event].plant ? [{ _id: null, channels: ['plant'], roles: [], trades: [], people: [] }] : []);
    return await deliver(event, matching, what);
  } catch (error) {
    logger.warn('Nobody could be told', { event, error: error.message });
    return [];
  }
}

/** Tell the people some rules name of one thing, once by each channel, and keep what was sent */
async function deliver(event, matching, what) {
  {
    const notices = [];
    const told = new Set();
    let plantTold = false;
    for (const rule of matching) {
      const base = { event, rule: rule._id, title: String(what.title || '').slice(0, 300), body: String(what.body || '').slice(0, 1000), link: what.link || '', about: what.about };
      if (rule.channels.includes('plant') && !plantTold) {
        plantTold = true;
        notices.push(await toThePlant(base, what));
      }
      for (const person of await reaches(rule)) {
        for (const channel of rule.channels.filter(one => one !== 'plant')) {
          const key = `${person._id}:${channel}`;
          // (told once by each channel, however many rules name them; and not where they said no)
          if (told.has(key) || person.tell?.[channel] === false) continue;
          told.add(key);
          notices.push(await toAPerson(base, person, channel));
        }
      }
    }
    const kept = notices.filter(Boolean);
    if (kept.length) await Notice.insertMany(kept);
    return kept;
  }
}

async function matchingRules(rules, what) {
  if (!rules.length) return [];
  const above = await areasOf(what.line);
  const shift = require('../config/timezone.config').shiftAt(new Date()).key;
  return rules.filter(rule => (!rule.area?.item || above.includes(String(rule.area.item)))
    && (!rule.shift || rule.shift === shift)
    && (!rule.urgentOnly || what.urgent === true));
}

/** The plant's own channels, once for the event; nothing where none is set up, or on the demo */
async function toThePlant(base, what) {
  const alertService = require('./alertService');
  await require('./channelService').ready();
  if (isDemoMode() || !alertService.channels().length) return null;
  try {
    await alertService.send(what.alert || { plain: true, title: base.title, description: base.body });
    return { ...base, channel: 'plant', to: { person: null, name: alertService.channels().join(', ') } };
  } catch (error) {
    return { ...base, channel: 'plant', to: { person: null, name: '' }, state: 'failed', error: error.message.slice(0, 300) };
  }
}

async function toAPerson(base, person, channel) {
  const notice = { ...base, channel, to: { person: person._id, name: person.name } };
  if (channel === 'app') {
    // (their open pages hear of it at once)
    try { require('../utils/realTimeUpdates').toUser(person._id, 'NOTICE', { title: base.title }); } catch (error) { /* told at their next look */ }
    return notice;
  }
  // By email: only to a real address, and only where the plant has set email up
  const emailService = require('./emailService');
  if (!person.email) return { ...notice, state: 'failed', error: 'This person has no email address' };
  if (isTestCopy()) return { ...notice, state: 'failed', error: 'This is a test copy: it sends nothing' };
  if (!emailService.isEnabled || isDemoMode()) return { ...notice, state: 'failed', error: 'Email is not set up' };
  try {
    const site = (process.env.SITE_URL || '').replace(/\/+$/, '');
    // It goes out a little later: a notice whose email is given up then says so
    const _id = new mongoose.Types.ObjectId();
    emailService.queue(
      { to: person.email, subject: base.title, text: [base.body, site && base.link ? `${site}${base.link}` : ''].filter(Boolean).join('\n\n') || base.title },
      error => Notice.updateOne({ _id }, { $set: { state: 'failed', error: error.message.slice(0, 300) } })
        .catch(failed => logger.error('A notice could not be marked as not sent', { notice: String(_id), error: failed.message }))
    );
    return { ...notice, _id };
  } catch (error) {
    return { ...notice, state: 'failed', error: error.message.slice(0, 300) };
  }
}

// ---------- Something has been in a state this long ----------

const DAY_MS = 24 * 3600 * 1000;
// (nothing that entered its state more than this before a rule's wait ended is told of:
// a rule written today does not wake last year's)
const LOOK_BACK_MS = 30 * DAY_MS;
const lineName = async id => (id ? (await require('../models/Asset').findById(id).select('name').lean())?.name || '' : '');

/**
 * What is in each state, having entered it at or before `by` and not before `from`:
 * [{ item, title, body?, link, line?, urgent?, about }]
 */
const STATES = {
  // A call nobody has started on
  'call.waiting': async (from, by) => {
    const Issue = require('../models/Issue');
    const open = await Issue.find({ status: 'open', createdAt: { $gte: from, $lte: by }, deletedAt: null }).select('description line urgent createdAt').lean();
    return Promise.all(open.map(async issue => ({
      item: String(issue._id), title: `${await lineName(issue.line)}: ${issue.description}`, link: '/dashboard',
      line: issue.line, urgent: issue.urgent === true, about: { kind: 'issue', item: issue._id, line: issue.line }
    })));
  },
  // An open action whose day has passed (it is late from the end of that day)
  'action.late': async (from, by) => {
    const tz = require('../config/timezone.config');
    const late = await require('../models/Action').find({ state: 'open', 'due.date': { $ne: null, $lt: tz.plantToday(by) } }).select('what owner due').lean();
    return late
      .filter((action) => { const since = tz.endOfPlantDay(action.due.date); return since >= from && since <= by; })
      .map(action => ({ item: String(action._id), title: `Late: ${action.what}`.slice(0, 300), body: action.owner?.name || '', link: '/actions', about: { kind: 'action', item: action._id } }));
  },
  // Product on hold with nothing decided
  'hold.open': async (from, by) => {
    const holds = await require('../models/Hold').find({
      holdInfoCompleted: true, productOnHold: 'yes', $or: [{ 'disposition.status': { $exists: false } }, { 'disposition.status': 'pending' }],
      'holdDetails.holdPlacedAt': { $gte: from, $lte: by }
    }).select('title affectedProductNames line holdDetails').lean();
    return holds.map(hold => ({
      item: String(hold._id), title: `Still on hold: ${hold.title || (hold.affectedProductNames || []).join(', ') || 'product'}`.slice(0, 300), body: hold.holdDetails?.location || '',
      link: '/quality', line: hold.line, about: { kind: 'hold', item: hold._id }
    }));
  },
  // A temporary fix nobody has made permanent
  'tempfix.in_place': async (from, by) => {
    const Issue = require('../models/Issue');
    const fixes = await Issue.temporaryFixesInPlace({ resolvedAt: { $gte: from, $lte: by } }).select('description line resolvedAt').lean();
    return Promise.all(fixes.map(async issue => ({
      item: String(issue._id), title: `Temporary fix in place: ${await lineName(issue.line)}, ${issue.description}`.slice(0, 300), link: '/dashboard',
      line: issue.line, about: { kind: 'issue', item: issue._id, line: issue.line }
    })));
  },
  // Time off asked for, or asked to be called off, and not answered (services/leaveRequestService.js)
  'leave.unanswered': async (from, by) => require('./leaveRequestService').unanswered(from, by),
  // A step of a problem-solving record past its day (services/problemCaseService.js)
  'problem.step_late': async (from, by) => require('./problemCaseService').lateSteps(from, by),
  // An order still not received the day after it was due
  'purchase.late': async (from, by) => {
    const tz = require('../config/timezone.config');
    const late = await require('../models/PurchaseRequest').find({ state: 'ordered', 'order.due': { $ne: null, $lt: tz.plantToday(by) } }).select('number items service kind order for').lean();
    return late
      .filter((one) => { const since = tz.endOfPlantDay(one.order.due); return since >= from && since <= by; })
      .map(one => ({
        item: String(one._id), title: `Late: ${one.number}, ${one.kind === 'service' ? one.service?.what : (one.items || []).map(item => item.what).join(', ')}`.slice(0, 300),
        body: one.order.vendor || '', link: '/purchase-requests', line: one.for, about: { kind: 'purchase', item: one._id }
      }));
  },
  // A check nobody did in the period before this one (once for that period)
  'check.not_done': async () => {
    const checkService = require('./checkService');
    const plans = await checkService.plans({});
    return Promise.all(plans.filter(plan => plan.missed).map(async plan => ({
      item: `${plan._id}:${plan.missed.key}`, title: `Not done: ${plan.name}${plan.place?.name ? `, ${plan.place.name}` : ''}`, link: '/checks',
      line: plan.place?.item || null, about: { kind: 'check', item: plan._id }
    })));
  }
};

/**
 * Tell of what has been in a state as long as a rule says. Run every minute (the
 * scheduler); each rule tells of a thing once. A thing already in the state when the rule
 * was written is left alone.
 * @returns {Promise<object[]>} the notices kept
 */
async function sweep(now = new Date()) {
  const kept = [];
  try {
    const TellMark = require('../models/TellMark');
    const rules = (await TellRule.find({ event: { $in: Object.keys(STATES) }, switchedOffAt: null }).lean());
    for (const rule of rules) {
      const by = new Date(now.getTime() - (rule.after || 0) * 60000);
      const from = new Date(Math.max(by.getTime() - LOOK_BACK_MS, new Date(rule.createdAt).getTime() - (rule.after || 0) * 60000));
      for (const thing of await STATES[rule.event](from, by)) {
        if (!(await matchingRules([rule], thing)).length) continue;
        // (marked first: two sweeps at once tell of it once)
        const fresh = await TellMark.updateOne({ rule: rule._id, item: thing.item }, { $setOnInsert: { at: now } }, { upsert: true });
        if (!fresh.upsertedCount) continue;
        kept.push(...await deliver(rule.event, [rule], thing));
      }
    }
  } catch (error) {
    logger.warn('The sweep of what has waited could not finish', { error: error.message });
  }
  return kept;
}

/**
 * One person is told of something that is theirs, whatever the rules say (an action passed
 * up to them, a view of their own): a notice in the app, and with `email` one by email
 * too, each unless they said no to it.
 */
async function direct(personId, event, what, { email = false } = {}) {
  try {
    const person = await User.findOne({ _id: personId, deletedAt: null }).select('name email tell').lean();
    if (!person) return null;
    const base = { event, rule: null, title: String(what.title || '').slice(0, 300), body: String(what.body || '').slice(0, 1000), link: what.link || '', about: what.about };
    // In the app, and by email too where that was asked for; each unless they said no to it
    const channels = ['app', ...(email && person.email ? ['email'] : [])].filter(channel => person.tell?.[channel] !== false);
    const notices = [];
    for (const channel of channels) notices.push(await toAPerson(base, person, channel));
    if (!notices.length) return null;
    const kept = await Notice.insertMany(notices);
    return kept[0];
  } catch (error) {
    logger.warn('A person could not be told', { event, error: error.message });
    return null;
  }
}

// ---------- What a person was told, and what went out ----------

/** A person's notices in the app, newest first, with how many are unread */
async function mine(userId, { limit = 30 } = {}) {
  const filter = { 'to.person': new mongoose.Types.ObjectId(String(userId)), channel: 'app' };
  const [notices, unread] = await Promise.all([
    Notice.find(filter).sort({ at: -1 }).limit(Math.min(Number(limit) || 30, 100)).lean(),
    Notice.countDocuments({ ...filter, readAt: null })
  ]);
  return { notices, unread };
}

/** The person has read theirs */
async function seen(userId) {
  await Notice.updateMany({ 'to.person': userId, channel: 'app', readAt: null }, { $set: { readAt: new Date() } });
}

/** What was sent, newest first: to whom, by which channel, and what failed. { failed: true } narrows it. */
async function sent({ failed = false, limit = 100 } = {}) {
  return Notice.find(failed ? { state: 'failed' } : {}).sort({ at: -1 }).limit(Math.min(Number(limit) || 100, 300)).lean();
}

/** A person says how they are told: { app?: boolean, email?: boolean } */
async function myChoice(userId, sentChoice) {
  const user = await User.findById(userId);
  const tell = { app: user.tell?.app !== false, email: user.tell?.email !== false };
  ['app', 'email'].forEach((channel) => { if (typeof sentChoice?.[channel] === 'boolean') tell[channel] = sentChoice[channel]; });
  user.tell = tell;
  await user.save();
  return tell;
}

module.exports = { events, choices, onCall, setOnCall, rules, saveRule, removeRule, reaches, happened, sweep, direct, mine, seen, sent, myChoice };
