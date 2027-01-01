// services/waitingService.js
// "Waiting for me": what is this person's to do, from whatever modules are
// on and whatever their role may do. It only asks the services that own each thing; nothing
// is counted here in a way of its own.
//   - calls that ask for them or for one of their trades and nobody has started, and the
//     calls they are on;
//   - their open actions (late first) and the ones passed up to them they have not opened;
//   - checks that are due for their role, at one of their lines where they have any, and
//     the open checks they started;
//   - quality problems still waiting for hold information, where they answer those;
//   - documents their role must read whose version in use they have not said they read;
//   - purchase requests waiting for them to approve, and approved ones for them to order;
//   - what they were told and have not read.

const Issue = require('../models/Issue');
const User = require('../models/User');
const { isModuleOn } = require('./plantSettingsService');

const same = (a, b) => String(a || '') === String(b || '');
const brief = issue => ({
  _id: issue._id, description: issue.description, line: issue.line ? { _id: issue.line._id, name: issue.line.name, names: issue.line.names } : null,
  urgent: issue.urgent === true, status: issue.status, createdAt: issue.createdAt,
  asksFor: issue.asksFor?.person?.name || issue.asksFor?.trade?.name || ''
});

/**
 * @param {object} user - the signed-in person (req.user)
 * @returns {Promise<{ total: number, calls?, actions?, checks?, holds?, notices? }>} each
 *   part is there only where the person may see it; `total` is what the menu counts
 */
async function waitingFor(user) {
  const me = await User.findById(user.id).select('trades lines areas dynamicRole additionalRoles').lean();
  const out = {};

  if (user.hasPermission('VIEW_LINES')) {
    const [asked, mine] = await Promise.all([
      // Asked for by name, or for a trade of theirs, and nobody has started
      Issue.find({ status: 'open', deletedAt: null, $or: [{ 'asksFor.person.item': user.id }, ...(me?.trades?.length ? [{ 'asksFor.trade.item': { $in: me.trades } }] : [])] })
        .select('description line urgent status createdAt asksFor').populate('line', 'name names').sort({ urgent: -1, createdAt: 1 }).limit(50).lean(),
      // The calls they are on
      Issue.find({ status: 'in_progress', inProgressBy: user.id, deletedAt: null })
        .select('description line urgent status createdAt asksFor').populate('line', 'name names').sort({ urgent: -1, createdAt: 1 }).limit(50).lean()
    ]);
    out.calls = { asked: asked.map(brief), mine: mine.map(brief) };
  }

  // Actions are everyone's (the core): theirs that are open, late first, and what was passed up to them
  {
    const actionService = require('./actionService');
    const [mine, passedUp] = await Promise.all([actionService.list('mine', user), actionService.list('passed_up', user)]);
    const short = action => ({ _id: action._id, what: action.what, due: action.due, overdue: action.overdue === true, about: action.about?.name || '' });
    out.actions = {
      mine: mine.filter(action => action.state === 'open').sort((a, b) => Number(b.overdue === true) - Number(a.overdue === true)).map(short),
      passedUp: passedUp.filter(action => same(action.passedUp?.to?.person, user.id) && !action.passedUp?.openedAt).map(short)
    };
  }

  if (user.hasPermission('DO_CHECKS')) {
    const checkService = require('./checkService');
    const roles = [me?.dynamicRole, ...(me?.additionalRoles || [])].filter(Boolean).map(String);
    const places = [...(me?.lines || []), ...(me?.areas || [])].map(String);
    const [plans, open] = await Promise.all([checkService.plans({}), checkService.list({ state: 'open' })]);
    out.checks = {
      // Due now (or not done last period), for their role, at one of their places where they have any
      due: plans
        .filter(plan => (plan.due || plan.missed) && (!(plan.roles || []).length || plan.roles.some(role => roles.includes(String(role)))))
        .filter(plan => !places.length || !plan.place?.item || places.includes(String(plan.place.item)))
        .map(plan => ({ _id: plan._id, name: plan.name, kind: plan.kind, place: plan.place?.name || '', due: plan.due || null, missed: plan.missed || null })),
      open: (open.checks || open).filter(check => same(check.startedBy?.person, user.id))
        .map(check => ({ _id: check._id, name: check.name, kind: check.kind, place: check.place?.name || '', startedAt: check.startedAt }))
    };
  }

  if (await isModuleOn('quality') && user.hasPermission('QUALITY_HOLD_RESPONSIBLE')) {
    const holdService = require('./holdService');
    const waiting = await holdService.needingFollowUp();
    out.holds = { needAnswer: waiting.map(row => ({ _id: row._id, description: row.description, line: row.line ? { _id: row.line._id, name: row.line.name, names: row.line.names } : null, createdAt: row.createdAt })) };
  }

  if (await isModuleOn('documents') && user.hasPermission('VIEW_DOCUMENTS')) {
    const documents = await require('./documentReadService').toRead(user);
    out.documents = { toRead: documents.map(one => ({ _id: one._id, title: one.title, version: one.version })) };
  }

  if (await isModuleOn('purchasing') && (user.hasPermission('APPROVE_PURCHASE_REQUESTS') || user.hasPermission('MANAGE_PURCHASE_REQUESTS'))) {
    // Purchase requests to approve (never one's own), and approved ones to order
    out.purchases = await require('./purchaseService').waitingFor(user);
  }

  if (await isModuleOn('hr')) {
    // Time off waiting for this person to answer (they are in the line its person reports to)
    const { toAnswer } = await require('./leaveRequestService').mine(user);
    out.leave = { toAnswer: toAnswer.map(one => ({ _id: one._id, name: one.person?.name || '', from: one.from, to: one.to, state: one.state })) };
  }

  out.notices = { unread: (await require('./tellService').mine(user.id, { limit: 1 })).unread };

  out.total = (out.calls ? out.calls.asked.length + out.calls.mine.length : 0)
    + out.actions.mine.length + out.actions.passedUp.length
    + (out.checks ? out.checks.due.length + out.checks.open.length : 0)
    + (out.holds ? out.holds.needAnswer.length : 0)
    + (out.documents ? out.documents.toRead.length : 0)
    + (out.purchases ? (out.purchases.toApprove || []).length + (out.purchases.toOrder || []).length : 0)
    + (out.leave ? out.leave.toAnswer.length : 0);
  return out;
}

module.exports = { waitingFor };
