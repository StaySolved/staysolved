// services/purchaseService.js
// Purchase requests, the one writer of models/PurchaseRequest.js.
//
//   asked     waits for approval, where the plant's rules ask for it (by amount, by kind)
//   approved  to order; a request nobody need approve starts here
//   ordered   the buyer typed the order (vendor, number, the day it is due)
//   received  it came, and where it was put
//   refused, cancelled  end it
//
// A request asked for on a wait for parts names the issue and when the wait started: once it
// is ordered, the wait's expected day is the order's due day (the board says it), and the
// person who asked is told when it is refused or has arrived. "Bought, to be approved": for a
// stopped line, what was bought is said at once and approved afterwards.

const PurchaseRequest = require('../models/PurchaseRequest');
const Issue = require('../models/Issue');
const Asset = require('../models/Asset');
const { APIError } = require('../utils/APIError');
const ruleService = require('./ruleService');
const listService = require('./listService');

const PEOPLE = 'name';
const ID = /^[a-f0-9]{24}$/i;
const text = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '');
const amount = (value, what) => {
  if (value === undefined || value === null || value === '') return null;
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0) throw APIError.validation(`${what} is a number`);
  return number;
};
const day = (value, what) => {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) throw APIError.validation(`${what} is a day`);
  return date;
};

/** What a request says it is: its items, or its service */
const says = request => (request.kind === 'service' ? request.service?.what || '' : (request.items || []).map(item => item.what).join(', '));

/** A request as the screens and the AI read it: with its estimate and what waits on it */
function shaped(request) {
  const one = request.toObject ? request.toObject() : request;
  return {
    ...one,
    says: says(one),
    estimate: PurchaseRequest.estimateOf(one),
    // Waiting for someone to approve it: asked, or bought already and not yet approved
    toApprove: one.approval?.needed === true && !one.approval.at && !one.approval.refused && ['asked', 'ordered', 'received'].includes(one.state)
  };
}

const populated = query => query
  .populate('createdBy', PEOPLE).populate('approval.by', PEOPLE).populate('order.by', PEOPLE)
  .populate('received.by', PEOPLE).populate('cancelled.by', PEOPLE)
  .populate('for', 'name names role');

async function find(id) {
  const request = ID.test(String(id)) && await PurchaseRequest.findById(id);
  if (!request) throw APIError.notFound('Purchase request not found');
  return request;
}

/** Whether the plant's rules ask for this request to be approved, and why: { needed, why } */
async function approvalFor(request) {
  if (!(await ruleService.get('purchaseApproval'))) return { needed: false, why: '' };
  if (request.kind === 'service' && await ruleService.get('purchaseApproveServices')) return { needed: true, why: 'service' };
  const above = await ruleService.get('purchaseApproveAbove');
  if (!above) return { needed: true, why: 'every' };
  const estimate = PurchaseRequest.estimateOf(request);
  if (estimate === null) return { needed: true, why: 'no_estimate' };
  return estimate > above ? { needed: true, why: 'amount' } : { needed: false, why: '' };
}

/** The items as sent, checked: each with what, how many and a unit of the plant's list */
async function itemsFrom(sent) {
  if (!Array.isArray(sent) || !sent.length) throw APIError.validation('Say what is needed');
  if (sent.length > 50) throw APIError.validation('A request holds at most 50 items');
  const units = await listService.byKey('units');
  return sent.map((item) => {
    const what = text(item?.what, 200);
    if (!what) throw APIError.validation('Say what each item is');
    const quantity = Number(item.quantity);
    if (!Number.isFinite(quantity) || quantity <= 0) throw APIError.validation('How many is a number above 0');
    const unit = text(item.unit, 60);
    if (unit && !units.has(unit)) throw APIError.validation('That unit is not one of the plant\'s');
    return { what, quantity, unit, price: amount(item.price, 'The price'), partNumber: text(item.partNumber, 100) };
  });
}

/** Tell those whose rules say so that a request is waiting for them */
function tellOfIt(request, event) {
  const what = says(request);
  require('./tellService').happened(event, {
    title: `${request.number}: ${what}`.slice(0, 300),
    body: request.why || '', link: '/purchase-requests', line: request.for || null, about: { kind: 'purchase', item: request._id }
  });
}

/**
 * Ask for something. sent: { kind: 'items'|'service', items?, service?: { what, price, backBy },
 *   why?, urgency?, for?, issue?, bought? }. On a wait (issue), what it is for is the issue's
 *   line unless it says. `bought`: already bought, for a stopped line; approved afterwards.
 */
async function ask(sent, user) {
  const kind = sent?.kind === 'service' ? 'service' : 'items';
  const request = new PurchaseRequest({ kind, why: text(sent?.why, 1000), createdBy: user.id });
  if (kind === 'service') {
    const what = text(sent.service?.what, 300);
    if (!what) throw APIError.validation('Say what the service is');
    request.service = { what, price: amount(sent.service.price, 'The price'), backBy: day(sent.service.backBy, 'The day it is back') };
  } else {
    request.items = await itemsFrom(sent?.items);
  }
  if (sent?.urgency) {
    if (!(await listService.byKey('purchase_urgency')).has(sent.urgency)) throw APIError.validation('That urgency is not one of the plant\'s');
    request.urgency = sent.urgency;
  }
  let issue = null;
  if (sent?.issue) {
    issue = ID.test(String(sent.issue)) && await Issue.findById(sent.issue).select('line partsWait lineState status').lean();
    if (!issue) throw APIError.notFound('Issue not found');
    const open = issue.partsWait?.isWaiting ? (issue.partsWait.waits || []).filter(wait => !wait.endedAt).pop() : null;
    if (!open) throw APIError.conflict('That issue is not waiting for anything', { reason: 'NOT_WAITING' });
    request.issue = issue._id;
    request.waitStartedAt = open.startedAt;
    request.for = issue.line;
  }
  if (sent?.for) {
    if (!ID.test(String(sent.for)) || !(await Asset.exists({ _id: sent.for }))) throw APIError.notFound('That is not in the plant');
    request.for = sent.for;
  }

  const approval = await approvalFor(request);
  request.approval = { needed: approval.needed, why: approval.why };
  if (sent?.bought === true) {
    // Bought already: for a stopped line, or by whoever buys
    const stopped = issue?.lineState === 'stopped';
    if (!stopped && !user.hasPermission('MANAGE_PURCHASE_REQUESTS')) {
      throw APIError.forbidden('Only for a stopped line is something bought before it is approved');
    }
    request.state = 'ordered';
    request.approval.afterBuying = approval.needed;
    request.order = { by: user.id, at: new Date() };
  } else {
    request.state = approval.needed ? 'asked' : 'approved';
  }
  await request.save();
  if (request.state === 'asked' || request.approval.afterBuying) tellOfIt(request, 'purchase.asked');
  else if (request.state === 'approved') tellOfIt(request, 'purchase.approved');
  return shaped(await populated(PurchaseRequest.findById(request._id)).lean());
}

/** The person who asked is told of what happened to their request */
function tellTheAsker(request, event, title, body) {
  if (!request.createdBy) return;
  require('./tellService').direct(request.createdBy, event, {
    title: title.slice(0, 300), body, link: '/purchase-requests', about: { kind: 'purchase', item: request._id }
  });
}

/** Approve one that waits (never one's own) */
async function approve(id, user) {
  const request = await find(id);
  if (!shaped(request.toObject()).toApprove) throw APIError.conflict('It is not waiting for approval', { reason: 'NOT_WAITING' });
  if (String(request.createdBy) === String(user.id)) throw APIError.forbidden('Someone else approves a request you asked for');
  request.approval.by = user.id;
  request.approval.at = new Date();
  if (request.state === 'asked') request.state = 'approved';
  await request.save();
  if (request.state === 'approved') tellOfIt(request, 'purchase.approved');
  return shaped(await populated(PurchaseRequest.findById(request._id)).lean());
}

/** Refuse one that waits, saying why: the person who asked is told, and a wait on it stays open */
async function refuse(id, why, user) {
  const request = await find(id);
  if (!shaped(request.toObject()).toApprove) throw APIError.conflict('It is not waiting for approval', { reason: 'NOT_WAITING' });
  const reason = text(why, 500);
  if (!reason) throw APIError.validation('Say why it is refused');
  request.approval.by = user.id;
  request.approval.at = new Date();
  request.approval.refused = reason;
  if (request.state === 'asked') request.state = 'refused';
  await request.save();
  tellTheAsker(request, 'purchase.refused', `Refused: ${request.number}, ${says(request)}`, reason);
  return shaped(await populated(PurchaseRequest.findById(request._id)).lean());
}

/** The order is placed: { vendor?, number?, due? }. A wait on it expects it on that day. */
async function order(id, sent, user) {
  const request = await find(id);
  if (request.state !== 'approved') throw APIError.conflict('Only an approved request is ordered', { reason: 'NOT_APPROVED' });
  const due = day(sent?.due, 'The day it is due') || (request.kind === 'service' ? request.service?.backBy : null);
  request.order = { vendor: text(sent?.vendor, 200), number: text(sent?.number, 100), due, by: user.id, at: new Date() };
  request.state = 'ordered';
  await request.save();
  if (request.issue && due) {
    // The wait it was asked on (still open) expects it then; the board's card says so
    await Issue.updateOne(
      { _id: request.issue, 'partsWait.isWaiting': true },
      { $set: { 'partsWait.waits.$[open].expectedAt': due } },
      { arrayFilters: [{ 'open.startedAt': request.waitStartedAt, 'open.endedAt': null }] }
    );
  }
  return shaped(await populated(PurchaseRequest.findById(request._id)).lean());
}

/** It has come: { where?, note? }. The person who asked is told, with where it was put. */
async function receive(id, sent, user) {
  const request = await find(id);
  if (request.state !== 'ordered') throw APIError.conflict('Only what was ordered is received', { reason: 'NOT_ORDERED' });
  request.received = { where: text(sent?.where, 200), note: text(sent?.note, 500), by: user.id, at: new Date() };
  request.state = 'received';
  await request.save();
  if (String(request.createdBy) !== String(user.id)) {
    tellTheAsker(request, 'purchase.arrived', `Arrived: ${request.number}, ${says(request)}`, request.received.where ? `Put at ${request.received.where}` : '');
  }
  return shaped(await populated(PurchaseRequest.findById(request._id)).lean());
}

/** Called off, saying why: by the person who asked before it is ordered, or by whoever buys */
async function cancel(id, why, user) {
  const request = await find(id);
  if (!['asked', 'approved'].includes(request.state)) throw APIError.conflict('What is ordered or done is not called off', { reason: 'TOO_LATE' });
  const own = String(request.createdBy) === String(user.id);
  if (!own && !user.hasPermission('MANAGE_PURCHASE_REQUESTS')) throw APIError.forbidden('Only the person who asked, or whoever buys, calls it off');
  request.cancelled = { why: text(why, 500), by: user.id, at: new Date() };
  request.state = 'cancelled';
  await request.save();
  return shaped(await populated(PurchaseRequest.findById(request._id)).lean());
}

/**
 * The requests a person may see, by list:
 *   mine       those they asked for
 *   toApprove  those waiting for approval (whoever approves)
 *   toOrder    approved, to order (whoever buys)
 *   ordered    ordered, not yet here (whoever buys)
 *   all        every one (whoever buys or approves)
 * and those asked on one issue (anyone who sees the lines), with `issue`.
 */
async function list({ view = 'mine', issue = null, limit = 100 } = {}, user) {
  const buys = user.hasPermission('MANAGE_PURCHASE_REQUESTS');
  const approves = user.hasPermission('APPROVE_PURCHASE_REQUESTS');
  let filter;
  if (issue) {
    if (!ID.test(String(issue))) throw APIError.validation('That is not an issue');
    filter = { issue };
  } else if (view === 'toApprove') {
    if (!approves) throw APIError.forbidden('Only whoever approves sees what waits for approval');
    filter = { 'approval.needed': true, 'approval.at': null, state: { $in: ['asked', 'ordered', 'received'] } };
  } else if (view === 'toOrder' || view === 'ordered') {
    if (!buys) throw APIError.forbidden('Only whoever buys sees what is to order');
    filter = { state: view === 'toOrder' ? 'approved' : 'ordered' };
  } else if (view === 'all') {
    if (!buys && !approves) throw APIError.forbidden('Only whoever buys or approves sees every request');
    filter = {};
  } else {
    filter = { createdBy: user.id };
  }
  const found = await populated(PurchaseRequest.find(filter).sort({ createdAt: -1 }).limit(Math.min(Number(limit) || 100, 500))).lean();
  return found.map(shaped);
}

/** One request: the person who asked, whoever buys or approves, or anyone who sees the lines where it is on an issue */
async function one(id, user) {
  const request = await populated(PurchaseRequest.findById(ID.test(String(id)) ? id : null)).lean();
  if (!request) throw APIError.notFound('Purchase request not found');
  const own = String(request.createdBy?._id || request.createdBy) === String(user.id);
  const mayAll = user.hasPermission('MANAGE_PURCHASE_REQUESTS') || user.hasPermission('APPROVE_PURCHASE_REQUESTS');
  if (!own && !mayAll && !(request.issue && user.hasPermission('VIEW_LINES'))) throw APIError.forbidden('That request is not yours');
  return shaped(request);
}

/** How many wait on each person who approves or buys ("Waiting for me") */
async function waitingFor(user) {
  const out = {};
  if (user.hasPermission('APPROVE_PURCHASE_REQUESTS')) {
    out.toApprove = (await list({ view: 'toApprove' }, user)).filter(one => String(one.createdBy?._id) !== String(user.id))
      .map(one => ({ _id: one._id, number: one.number, says: one.says, estimate: one.estimate }));
  }
  if (user.hasPermission('MANAGE_PURCHASE_REQUESTS')) {
    out.toOrder = (await list({ view: 'toOrder' }, user)).map(one => ({ _id: one._id, number: one.number, says: one.says }));
  }
  return out;
}

/** What was bought for a line (or anything under it) in a period, for its timeline */
async function boughtFor(ids, from, to) {
  return populated(PurchaseRequest.find({ for: { $in: ids }, 'received.at': { $gte: from, $lte: to } })).lean();
}

module.exports = { ask, approve, refuse, order, receive, cancel, list, one, waitingFor, boughtFor, approvalFor, says, shaped };
