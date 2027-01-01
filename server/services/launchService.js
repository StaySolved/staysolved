// services/launchService.js
// Launches, the one writer of models/Launch.js.
//
// A launch is opened of a kind (the plant's list "launch_kinds"), which gives its stages, each
// with readiness lines, and the functions that sign each stage. What it covers is "being
// introduced" from the start (a product at that stage runs only as a trial run). A stage
// is signed by each function, maybe with open points (actions hung on the launch); when all
// have signed, the next stage is current, and when the last is signed the launch is released
// and so is what it covers. A stage can be run again; a launch can be put on hold or cancelled.

const Launch = require('../models/Launch');
const Action = require('../models/Action');
const { APIError } = require('../utils/APIError');
const listService = require('./listService');

const ID = /^[a-f0-9]{24}$/i;
const text = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '');
const me = user => ({ person: user.id, name: user.name || '' });
const ids = list => (Array.isArray(list) ? [...new Set(list.map(String).filter(one => ID.test(one)))] : []);

async function find(id) {
  const launch = ID.test(String(id)) && await Launch.findById(id);
  if (!launch) throw APIError.notFound('Launch not found');
  return launch;
}

async function kindOf(key) {
  const entry = (await listService.byKey('launch_kinds')).get(key);
  if (!entry) throw APIError.validation('That kind of launch is not one of the plant\'s');
  return entry;
}

/** What it covers, checked: each one there */
async function coversFrom(sent) {
  const out = {};
  for (const [field, model] of [['products', 'Product'], ['toolings', 'Tooling'], ['lines', 'Asset']]) {
    if (sent[field] === undefined) continue;
    const wanted = ids(sent[field]);
    const found = await require(`../models/${model}`).countDocuments({ _id: { $in: wanted } });
    if (found !== wanted.length) throw APIError.notFound(`One of the ${field} was not found`);
    out[field] = wanted;
  }
  return out;
}

/** What it covers is at the plant's stage of this kind ("introducing" or "released") */
async function stageAll(launch, kind) {
  const stage = (await require('./whatRuns').stages()).find(one => one.kind === kind);
  if (!stage) return;
  await Promise.all([
    require('../models/Product').updateMany({ _id: { $in: launch.products } }, { $set: { stage: stage._id } }),
    require('../models/Tooling').updateMany({ _id: { $in: launch.toolings } }, { $set: { stage: stage._id } })
  ]);
}

/** A date set or moved: { date, why } — the first is kept, a move says why */
function moveDate(record, sent, user) {
  const date = sent?.date ? new Date(sent.date) : null;
  if (sent?.date && Number.isNaN(date.getTime())) throw APIError.validation('That is not a day');
  const was = record.date ? new Date(record.date).getTime() : null;
  if ((date ? date.getTime() : null) === was) return false;
  if (!record.first) record.first = date;
  else {
    const why = text(sent.why, 300);
    if (!why) throw APIError.validation('Say why the day moves');
    record.moves.push({ from: record.date, to: date, why, by: me(user), at: new Date() });
  }
  record.date = date;
  return true;
}

/** How a readiness line's record stands: { says, ok } */
async function stands(link) {
  if (!link?.kind || !link.item) return null;
  if (link.kind === 'document') {
    const doc = await require('../models/AssetDocument').findById(link.item).select('title version isLatestVersion approval').lean();
    return doc ? { says: `${doc.title} (v${doc.version})`, ok: doc.isLatestVersion === true && !doc.approval?.waiting } : { says: '', ok: false };
  }
  if (link.kind === 'check') {
    const plan = await require('../models/CheckPlan').findById(link.item).select('name').lean();
    const done = plan && await require('../models/Check').findOne({ plan: plan._id, state: 'done' }).sort({ doneAt: -1 }).select('doneAt').lean();
    return plan ? { says: plan.name, ok: Boolean(done), doneAt: done?.doneAt || null } : { says: '', ok: false };
  }
  const training = await require('../models/Training').findById(link.item).select('title').lean();
  return training ? { says: training.title, ok: true } : { says: '', ok: false };
}

/** A launch as the screens read it */
async function shaped(launch) {
  const one = launch.toObject ? launch.toObject() : launch;
  const [kinds, functions] = await Promise.all([listService.byKey('launch_kinds'), listService.byKey('launch_functions')]);
  const actions = await require('./actionService').hungOn('launch', one._id);
  const Run = require('../models/Run');
  const trials = await Run.find({
    trial: true, createdAt: { $gte: one.createdAt },
    $or: [{ 'products.product': { $in: one.products || [] } }, { line: { $in: one.lines || [] } }]
  }).select('line products startedAt endedAt state').populate('line', 'name names').sort({ createdAt: -1 }).limit(50).lean();
  const stages = await Promise.all((one.stages || []).map(async (stage, index) => ({
    ...stage,
    current: index === one.at && one.state !== 'released',
    lines: await Promise.all((stage.lines || []).map(async line => ({ ...line, stands: await stands(line.link) }))),
    missing: (one.functions || []).filter(fn => !(stage.signoffs || []).some(signoff => signoff.function === fn))
  })));
  const populated = await Launch.findById(one._id).populate('products', 'productName name names').populate('toolings', 'name names')
    .populate('lines', 'name names').populate('documents', 'title version').lean();
  return {
    ...one,
    products: populated?.products || [],
    toolings: populated?.toolings || [],
    lines: populated?.lines || [],
    documents: populated?.documents || [],
    kindName: kinds.get(one.kind)?.name || one.kind,
    functionNames: Object.fromEntries((one.functions || []).map(fn => [fn, functions.get(fn)?.name || fn])),
    stages,
    actions,
    openPoints: actions.filter(action => ['open', 'parked'].includes(action.state)).length,
    trials: trials.map(run => ({ ...run, learned: (one.learned || []).filter(entry => String(entry.run) === String(run._id)) }))
  };
}

/** Open a launch: { kind, title, products?, toolings?, lines?, plantDate?, customerDate? } */
async function open(sent, user) {
  const kind = await kindOf(sent?.kind);
  const title = text(sent?.title, 200);
  if (!title) throw APIError.validation('Say what is launched');
  const covers = await coversFrom(sent);
  const launch = new Launch({
    kind: kind.key, title, owner: me(user), createdBy: me(user), ...covers,
    functions: kind.extra?.functions || [],
    stages: (kind.extra?.stages || []).map(stage => ({ key: stage.key, name: stage.name, lines: (stage.lines || []).map(says => ({ says })) }))
  });
  if (!launch.stages.length) throw APIError.validation('That kind of launch has no stages');
  moveDate(launch.plantDate, { date: sent.plantDate }, user);
  moveDate(launch.customerDate, { date: sent.customerDate }, user);
  launch.history.push({ by: me(user), says: 'Opened' });
  await launch.save();
  await stageAll(launch, 'introducing');
  return shaped(launch);
}

/**
 * Change it (whoever manages launches): { title?, products?, toolings?, lines?, documents?,
 * plantDate?: { date, why }, customerDate?: { date, why }, state?: 'active'|'on_hold'|'cancelled', why? }
 */
async function change(id, sent, user) {
  const launch = await find(id);
  if (launch.state === 'released' && sent.state === undefined) throw APIError.conflict('It is released', { reason: 'RELEASED' });
  const said = [];
  if (sent.title !== undefined) { const title = text(sent.title, 200); if (!title) throw APIError.validation('Say what is launched'); launch.title = title; }
  const covers = await coversFrom(sent);
  Object.assign(launch, covers);
  if (sent.documents !== undefined) {
    const wanted = ids(sent.documents);
    if ((await require('../models/AssetDocument').countDocuments({ _id: { $in: wanted } })) !== wanted.length) throw APIError.notFound('A document was not found');
    launch.documents = wanted;
  }
  if (sent.plantDate !== undefined && moveDate(launch.plantDate, sent.plantDate, user)) said.push('The plant\'s day moved');
  if (sent.customerDate !== undefined && moveDate(launch.customerDate, sent.customerDate, user)) said.push('The customer\'s day moved');
  if (sent.state !== undefined) {
    if (!['active', 'on_hold', 'cancelled'].includes(sent.state)) throw APIError.validation('A launch is active, on hold or cancelled');
    if (launch.state === 'released') throw APIError.conflict('It is released', { reason: 'RELEASED' });
    const why = text(sent.why, 500);
    if (sent.state !== 'active' && !why) throw APIError.validation('Say why');
    launch.state = sent.state;
    launch.stateWhy = why;
    said.push(`${{ active: 'Active again', on_hold: 'Put on hold', cancelled: 'Cancelled' }[sent.state]}${why ? `: ${why}` : ''}`);
  }
  for (const says of said) launch.history.push({ by: me(user), says });
  launch.markModified('plantDate');
  launch.markModified('customerDate');
  await launch.save();
  if (covers.products || covers.toolings) await stageAll(launch, 'introducing');
  return shaped(launch);
}

const stageOf = (launch, stageId) => {
  const stage = launch.stages.id(stageId);
  if (!stage) throw APIError.notFound('That stage was not found');
  return stage;
};

/** A readiness line: { done?, link?: { kind, item } | null, says? } — add one with no line id */
async function line(id, stageId, lineId, sent, user) {
  const launch = await find(id);
  if (launch.state !== 'active') throw APIError.conflict('It is not active', { reason: 'NOT_ACTIVE' });
  const stage = stageOf(launch, stageId);
  let row = lineId ? stage.lines.id(lineId) : null;
  if (lineId && !row) throw APIError.notFound('That line was not found');
  if (!row) {
    const says = text(sent?.says, 200);
    if (!says) throw APIError.validation('Say what is to be ready');
    stage.lines.push({ says });
    row = stage.lines[stage.lines.length - 1];
  }
  if (sent?.link !== undefined) {
    if (sent.link === null) row.link = { kind: null, item: null };
    else {
      if (!['document', 'check', 'training'].includes(sent.link.kind) || !ID.test(String(sent.link.item || ''))) throw APIError.validation('A line points at a document, a check or a training');
      row.link = { kind: sent.link.kind, item: sent.link.item };
    }
  }
  if (sent?.done !== undefined) Object.assign(row, { done: sent.done === true, by: me(user), at: new Date() });
  await launch.save();
  return shaped(launch);
}

/** Sign the current stage for a function: { function, openPoints?: [what is still to do] } */
async function sign(id, stageId, sent, user) {
  const launch = await find(id);
  if (launch.state !== 'active') throw APIError.conflict('It is not active', { reason: 'NOT_ACTIVE' });
  const stage = stageOf(launch, stageId);
  if (launch.stages.indexOf(stage) !== launch.at) throw APIError.conflict('Only the stage it is at is signed', { reason: 'NOT_CURRENT' });
  const fn = text(sent?.function, 50);
  if (!launch.functions.includes(fn)) throw APIError.validation('That function does not sign this launch');
  if (stage.signoffs.some(signoff => signoff.function === fn)) throw APIError.conflict('That function has signed it', { reason: 'SIGNED' });
  const points = (Array.isArray(sent.openPoints) ? sent.openPoints : []).map(one => text(one, 500)).filter(Boolean).slice(0, 30);
  const actionService = require('./actionService');
  const made = [];
  for (const what of points) made.push((await actionService.create({ what, about: { kind: 'launch', item: launch._id } }, user))._id);
  stage.signoffs.push({ function: fn, by: me(user), at: new Date(), openPoints: made });
  const functions = (await listService.byKey('launch_functions'));
  launch.history.push({ by: me(user), says: `${stage.name} signed for ${functions.get(fn)?.name || fn}${made.length ? `, with ${made.length} open point${made.length === 1 ? '' : 's'}` : ''}` });
  let released = false;
  if (launch.functions.every(one => stage.signoffs.some(signoff => signoff.function === one))) {
    stage.doneAt = new Date();
    launch.at += 1;
    launch.history.push({ says: `${stage.name} done` });
    if (launch.at >= launch.stages.length) {
      launch.state = 'released';
      launch.releasedAt = new Date();
      launch.history.push({ says: 'Released' });
      released = true;
    }
  }
  await launch.save();
  if (released) await stageAll(launch, 'released');
  return shaped(launch);
}

/** Run a stage again (the one it is at, or the last one done): its sign-offs and ticks start over */
async function runAgain(id, stageId, user) {
  const launch = await find(id);
  if (launch.state === 'cancelled') throw APIError.conflict('It is cancelled', { reason: 'CANCELLED' });
  const stage = stageOf(launch, stageId);
  const index = launch.stages.indexOf(stage);
  if (index !== launch.at && index !== launch.at - 1) throw APIError.conflict('Only the stage it is at, or the last one done, is run again', { reason: 'NOT_LATEST' });
  stage.before.push({ at: new Date(), by: me(user), signoffs: stage.signoffs.map(one => ({ function: one.function, by: one.by, at: one.at })) });
  stage.signoffs = [];
  stage.lines.forEach((row) => { row.done = false; });
  stage.runs += 1;
  stage.doneAt = null;
  const wasReleased = launch.state === 'released';
  launch.at = index;
  launch.state = 'active';
  launch.releasedAt = null;
  launch.history.push({ by: me(user), says: `${stage.name} run again` });
  await launch.save();
  if (wasReleased) await stageAll(launch, 'introducing');
  return shaped(launch);
}

/** Everyone's comments sit in one place */
async function comment(id, says, user) {
  const launch = await find(id);
  const words = text(says, 2000);
  if (!words) throw APIError.validation('Say something');
  launch.comments.push({ by: me(user), says: words });
  await launch.save();
  return shaped(launch);
}

/** What a trial run taught, from the crew that ran it */
async function learned(id, runId, says, user) {
  const launch = await find(id);
  const words = text(says, 1000);
  if (!words) throw APIError.validation('Say what was learned');
  if (!ID.test(String(runId || '')) || !(await require('../models/Run').exists({ _id: runId, trial: true }))) throw APIError.notFound('That trial run was not found');
  launch.learned.push({ run: runId, says: words, by: me(user) });
  await launch.save();
  return shaped(launch);
}

/** Every launch, with its stage, its dates, its open points and its owner */
async function list({ state } = {}) {
  const filter = state && Launch.STATES.includes(state) ? { state } : {};
  const launches = await Launch.find(filter).sort({ createdAt: -1 }).limit(300).lean();
  const kinds = await listService.byKey('launch_kinds');
  const open = await Action.aggregate([
    { $match: { 'about.kind': 'launch', 'about.item': { $in: launches.map(one => one._id) }, state: { $in: ['open', 'parked'] } } },
    { $group: { _id: '$about.item', count: { $sum: 1 } } }
  ]);
  const openOf = new Map(open.map(row => [String(row._id), row.count]));
  return launches.map(one => ({
    _id: one._id, number: one.number, title: one.title, state: one.state, kind: one.kind, kindName: kinds.get(one.kind)?.name || one.kind,
    stage: one.stages[one.at]?.name || null, stages: one.stages.length, at: one.at, owner: one.owner,
    plantDate: one.plantDate?.date || null, customerDate: one.customerDate?.date || null,
    moves: (one.plantDate?.moves || []).length + (one.customerDate?.moves || []).length, openPoints: openOf.get(String(one._id)) || 0
  }));
}

async function one(id) {
  return shaped(await find(id));
}

module.exports = { open, change, line, sign, runAgain, comment, learned, list, one };
