// services/runService.js
// What a line is making: the one writer of runs (models/Run.js). Start one, end it, plan the
// next, note a lot, correct it afterwards. A line needs no run and nothing waits for one.

const Run = require('../models/Run');
const Line = require('../models/Line');
const Product = require('../models/Product');
const Issue = require('../models/Issue');
const Tooling = require('../models/Tooling');
const { RUN_STATE } = require('../constants/statusEnums');
const { APIError } = require('../utils/APIError');
const { toolingsKept: toolingsIn, isReleased } = require('./whatRuns');

const MAX_PRODUCTS = 20;

/** The line, or the refusal. Nothing is made on a retired line. */
async function lineFor(lineId) {
  const line = await Line.findById(lineId).select('name switchedOffAt');
  if (!line) throw APIError.validation('That line was not found');
  if (line.switchedOffAt) throw APIError.conflict(`'${line.name}' is retired: nothing runs on it.`, { reason: 'LINE_RETIRED' });
  return line;
}

/** The products a run names, each with its name and revision as they are now */
async function productsNamed(productIds = []) {
  const ids = [...new Set(productIds.map(String))];
  if (ids.length > MAX_PRODUCTS) throw APIError.validation(`A run names up to ${MAX_PRODUCTS} products`);
  const found = await Product.find({ _id: { $in: ids } }).inUse().select('productName names revision').lean();
  if (found.length !== ids.length) throw APIError.validation('A product was not found, or is retired');
  // In the order they were given
  return ids.map(id => found.find(product => String(product._id) === id))
    .map(product => ({ product: product._id, name: product.productName, names: product.names, revision: product.revision || '' }));
}

/** A product that is still being introduced runs only as a trial run, until it is released */
async function refuseBeingIntroduced(productIds = []) {
  if (!productIds.length) return;
  const products = await Product.find({ _id: { $in: productIds } }).select('productName stage').populate('stage', 'kind').lean();
  const early = products.find(product => !isReleased(product));
  if (early) {
    throw APIError.conflict(`'${early.productName}' is still being introduced: it runs as a trial run until it is released.`, { reason: 'RUN_NEEDS_TRIAL' });
  }
}

/**
 * Two people started a run on one line in the same instant: the index lets one through
 * (one_open_run_per_line), and the other is told so in words, not with the index's id.
 */
const oneAtATime = saving => saving.catch((error) => {
  if (error?.code !== 11000) throw error;
  throw APIError.conflict('Someone started a run on this line just now. Close its window and open it again.', { reason: 'RUN_JUST_STARTED' });
});

/** The toolings in a line that are still being introduced: what runs with one is a trial run */
async function introducingIn(lineId) {
  const inLine = await Tooling.find({ parents: lineId }).inUse().select('name names stage').populate('stage', 'kind').lean();
  return inLine.filter(tooling => !isReleased(tooling));
}

async function refuseIfToolingIntroduced(lineId) {
  const [early] = await introducingIn(lineId);
  if (early) {
    throw APIError.conflict(`'${early.name}' in this line is still being introduced: what runs with it is a trial run.`, { reason: 'RUN_NEEDS_TRIAL' });
  }
}

/**
 * What a run would make, named and checked, without starting anything: for a plan (a
 * changeover says what the line makes next). null when it names neither a product nor a number.
 */
async function whatItWouldMake({ number = '', productIds = [], trial = false } = {}) {
  const products = await productsNamed(productIds);
  const said = String(number || '').trim();
  if (!products.length && !said) return null;
  if (!trial) await refuseBeingIntroduced(productIds);
  return { number: said, products, trial: Boolean(trial) };
}

/** The run that is open on a line, or null */
const openOn = lineId => Run.findOne({ line: lineId, state: RUN_STATE.OPEN });

/** The run a trial put on hold on a line, or null */
const heldOn = lineId => Run.findOne({ line: lineId, state: RUN_STATE.HELD });

/** A run that is open ends */
async function close(run, userId, at) {
  if (run.state !== RUN_STATE.OPEN) throw APIError.conflict('This run is not open', { reason: 'RUN_NOT_OPEN' });
  run.state = RUN_STATE.ENDED;
  run.endedAt = at < run.startedAt ? run.startedAt : at;
  run.endedBy = userId;
  return run.save();
}

/**
 * Make room on a line for a run that starts now. A trial run puts the open run on hold: it
 * carries on when the trial ends. Any other start ends what is open, and a run that a trial
 * had put on hold does not carry on then: it ended when it was put on hold.
 */
async function makeRoom(lineId, trial, userId, at) {
  const before = await openOn(lineId);
  if (before && trial && !before.trial) {
    before.state = RUN_STATE.HELD;
    before.heldAt = at;
    await before.save();
    return;
  }
  if (before) await close(before, userId, at);
  if (!trial) await endHeld(lineId, userId, at);
}

/** A run that a trial had put on hold does not carry on: it ended when it was put on hold */
async function endHeld(lineId, userId, at) {
  const held = await heldOn(lineId);
  if (!held) return;
  held.state = RUN_STATE.ENDED;
  held.endedAt = held.heldAt || at;
  held.endedBy = userId;
  held.heldAt = null;
  await held.save();
}

/**
 * Everything a line was making stops: a changeover to the next run starts. The open run
 * ends (and a run a trial had put on hold with it). Returns the run that was open, or null.
 */
async function stop(lineId, userId, at = new Date()) {
  const open = await openOn(lineId);
  if (open) await close(open, userId, at);
  await endHeld(lineId, userId, at);
  return open;
}

/**
 * A run that a changeover ended carries on as if it had not ended: the changeover was
 * abandoned. Only while nothing else has run on the line since. The issues reported
 * meanwhile were reported in it after all.
 * @returns {Promise<object|null>} the run, or null when it does not carry on
 */
async function carryOn(run) {
  if (!run || run.state !== RUN_STATE.ENDED) return null;
  const since = await Run.exists({
    _id: { $ne: run._id }, line: run.line, state: { $in: [RUN_STATE.OPEN, RUN_STATE.HELD, RUN_STATE.ENDED] }, startedAt: { $gte: run.endedAt }
  });
  if (since) return null;
  run.state = RUN_STATE.OPEN;
  run.endedAt = null;
  run.endedBy = null;
  await oneAtATime(run.save());
  await restamp(run);
  return run;
}

/**
 * Start a run on a line. The run that is open there ends at the same instant.
 * @param {object} run
 * @param {string} run.lineId
 * @param {string} [run.number] - the job, batch, lot or work order
 * @param {string[]} [run.productIds] - none, one or several
 * @param {object[]} [run.products] - in their place: products already named (a plan that was
 *   checked when it was made: a changeover's)
 * @param {boolean} [run.trial] - a trial run: the open run goes on hold and carries on after it
 * @param {string} run.userId
 * @param {Date} [run.at] - when it started (default: now)
 */
async function start({ lineId, number = '', productIds = [], products: named, trial = false, userId, at = new Date(), firstPieceReason, byChangeover = false }) {
  await lineFor(lineId);
  const products = named || await productsNamed(productIds);
  if (!products.length && !String(number).trim()) throw APIError.validation('A run names a product, a number, or both');
  if (!trial) {
    await refuseBeingIntroduced(products.map(product => product.product));
    await refuseIfToolingIntroduced(lineId);
  }
  // (a changeover is completed only once its own first piece passed)
  const beforeFirstPiece = byChangeover ? undefined : await whyBeforeFirstPiece(lineId, firstPieceReason);
  await makeRoom(lineId, trial, userId, at);
  // What was planned as next stays planned
  return oneAtATime(Run.create({
    line: lineId,
    state: RUN_STATE.OPEN,
    number: String(number).trim(),
    products,
    trial: Boolean(trial),
    toolings: await toolingsIn(lineId),
    startedAt: at,
    startedBy: userId,
    ...(beforeFirstPiece && { beforeFirstPiece })
  }));
}

/**
 * The first piece that waits to be accepted on a line (a first-piece check still open at the
 * line or at anything on it), while the plant's rule asks why a run starts before it is: its
 * { _id, name }, or null where the rule is off or none waits.
 */
async function firstPieceWaiting(lineId) {
  if (!(await require('./ruleService').get('firstPieceReason'))) return null;
  const Check = require('../models/Check');
  const { lineOf } = require('./checkService');
  const open = await Check.find({ state: 'open', firstPiece: true }).select('name place').sort({ createdAt: 1 }).lean();
  for (const check of open) {
    if (String(await lineOf(check.place?.item)) === String(lineId)) return { _id: check._id, name: check.name };
  }
  return null;
}

/** Where the rule asks: why this run starts before the first piece is accepted, or the refusal */
async function whyBeforeFirstPiece(lineId, reason) {
  const waiting = await firstPieceWaiting(lineId);
  if (!waiting) return undefined;
  const said = typeof reason === 'string' ? reason.trim().slice(0, 300) : '';
  if (!said) throw APIError.conflict(`The first piece (${waiting.name}) is not accepted yet: say why the line runs before it is`, { reason: 'FIRST_PIECE_OPEN' });
  return { check: waiting._id, name: waiting.name, reason: said };
}

/** Start the run that was planned as next on its line */
async function startPlanned(run, userId, at = new Date(), firstPieceReason) {
  if (run.state !== RUN_STATE.NEXT) throw APIError.conflict('Only a run that is planned can be started', { reason: 'RUN_NOT_PLANNED' });
  await lineFor(run.line);
  if (!run.trial) await refuseIfToolingIntroduced(run.line);
  const beforeFirstPiece = await whyBeforeFirstPiece(run.line, firstPieceReason);
  await makeRoom(run.line, run.trial, userId, at);
  if (beforeFirstPiece) run.beforeFirstPiece = beforeFirstPiece;
  run.state = RUN_STATE.OPEN;
  run.toolings = await toolingsIn(run.line);
  run.startedAt = at;
  run.startedBy = userId;
  return oneAtATime(run.save());
}

/** Plan what a line makes next. A line has one "next": planning another replaces it. */
async function planNext({ lineId, number = '', productIds = [], trial = false, userId }) {
  await lineFor(lineId);
  const products = await productsNamed(productIds);
  if (!products.length && !String(number).trim()) throw APIError.validation('A run names a product, a number, or both');
  if (!trial) await refuseBeingIntroduced(productIds);
  await Run.deleteMany({ line: lineId, state: RUN_STATE.NEXT });
  return Run.create({ line: lineId, state: RUN_STATE.NEXT, number: String(number).trim(), products, trial: Boolean(trial), plannedBy: userId });
}

/** End a run that is open. When a trial run ends, the run it had put on hold carries on. */
async function end(run, userId, at = new Date()) {
  await close(run, userId, at);
  if (run.trial) {
    const held = await heldOn(run.line);
    if (held) {
      held.state = RUN_STATE.OPEN;
      held.heldAt = null;
      await oneAtATime(held.save());
    }
  }
  return run;
}

/** Note a new coil or material lot on the run that is open */
async function noteLot(run, note, userId) {
  if (run.state !== RUN_STATE.OPEN) throw APIError.conflict('A lot is noted on the run that is open', { reason: 'RUN_NOT_OPEN' });
  run.lots.push({ at: new Date(), note, by: userId });
  return run.save();
}

/**
 * The toolings in a line changed: the run that is open there copies them again. Called by
 * the tree when a tooling goes into or out of a line (services/treeService.js).
 */
async function toolingsChanged(lineId) {
  const run = await openOn(lineId);
  if (!run) return;
  run.toolings = await toolingsIn(lineId);
  await run.save();
}

/**
 * Stamp the issues of a run's line that were reported inside its span with it, and take the
 * stamp off the ones that no longer are. A run whose times are corrected takes its issues
 * with it, and so does one corrected to be a trial run or not to be one (Issue.trial).
 * The stamp says what the line was making: it is not a change to the issue, so the issue's
 * own "last changed" stays as it is.
 */
async function restamp(run) {
  if (!run.startedAt) return;
  const quietly = { timestamps: false };
  const trial = Boolean(run.trial);
  const inside = { line: run.line, createdAt: { $gte: run.startedAt, ...(run.endedAt && { $lt: run.endedAt }) } };
  await Issue.updateMany({ run: run._id, $nor: [inside] }, { $set: { run: null, trial: false } }, quietly);
  await Issue.updateMany({ ...inside, $or: [{ run: null }, { run: { $exists: false } }] }, { $set: { run: run._id, trial } }, quietly);
  await Issue.updateMany({ run: run._id, trial: { $ne: trial } }, { $set: { trial } }, quietly);
}

/**
 * Correct a run afterwards: its number, its products, when it started or ended, and for a
 * run that has ended whether it was a trial run. What it said before is kept with who
 * corrected it and why.
 */
async function correct(run, { number, productIds, startedAt, endedAt, trial }, reason, userId) {
  if (run.state === RUN_STATE.NEXT) throw APIError.conflict('A run that is planned is changed by planning it again', { reason: 'RUN_NOT_STARTED' });
  const before = {
    number: run.number,
    products: run.products.map(p => ({ name: p.name, revision: p.revision })),
    trial: run.trial,
    startedAt: run.startedAt,
    endedAt: run.endedAt
  };
  if (number !== undefined) run.number = String(number).trim();
  if (productIds !== undefined) run.products = await productsNamed(productIds);
  if (!run.products.length && !run.number) throw APIError.validation('A run names a product, a number, or both');
  const trialChanged = trial !== undefined && Boolean(trial) !== run.trial;
  if (trialChanged) {
    // While it is open, a run on hold may depend on it
    if (run.state !== RUN_STATE.ENDED) throw APIError.conflict('Whether it was a trial run is corrected once the run has ended', { reason: 'RUN_STILL_OPEN' });
    run.trial = Boolean(trial);
  }
  if (!run.trial && (trialChanged || productIds !== undefined)) await refuseBeingIntroduced(run.products.map(p => p.product));
  const timesChanged = startedAt !== undefined || endedAt !== undefined;
  if (startedAt !== undefined) run.startedAt = new Date(startedAt);
  if (endedAt !== undefined) {
    if (run.state !== RUN_STATE.ENDED) throw APIError.validation('A run that is still open has no end to correct');
    run.endedAt = new Date(endedAt);
  }
  if (run.endedAt && run.endedAt < run.startedAt) throw APIError.validation('A run ends after it starts');
  if (run.startedAt > new Date()) throw APIError.validation('A run cannot start in the future');
  // It cannot reach into another run of its line. A trial run sits inside the run it put on
  // hold, so a run is held against the others of its own kind.
  if (timesChanged || trialChanged) {
    const overlapping = await Run.findOne({
      _id: { $ne: run._id },
      line: run.line,
      trial: run.trial ? true : { $ne: true },
      state: { $in: [RUN_STATE.OPEN, RUN_STATE.HELD, RUN_STATE.ENDED] },
      startedAt: { $lt: run.endedAt || new Date() },
      $or: [{ endedAt: null }, { endedAt: { $gt: run.startedAt } }]
    }).select('_id').lean();
    if (overlapping) throw APIError.conflict('Those times reach into another run of this line', { reason: 'RUN_OVERLAPS' });
  }
  run.corrections.push({ at: new Date(), by: userId, reason, before });
  await run.save();
  if (timesChanged || trialChanged) {
    await restamp(run);
    // What a trial run let go of belongs again to the run it sat inside
    const from = before.startedAt < run.startedAt ? before.startedAt : run.startedAt;
    const around = await Run.find({
      _id: { $ne: run._id },
      line: run.line,
      state: { $in: [RUN_STATE.OPEN, RUN_STATE.HELD, RUN_STATE.ENDED] },
      startedAt: { $lt: new Date() },
      $or: [{ endedAt: null }, { endedAt: { $gt: from } }]
    });
    for (const other of around) await restamp(other);
  }
  return run;
}

const brief = run => (run ? {
  _id: run._id,
  number: run.number,
  // names: read plain (lean) they are an object already; on a document they are a Map
  products: run.products.map(({ product, name, names, revision }) => ({
    _id: product, name, names: names instanceof Map ? Object.fromEntries(names) : names, revision
  })),
  trial: run.trial,
  startedAt: run.startedAt
} : null);

/**
 * What each of these lines is making now and what is next, as a Map of line id to
 * { run, next } (each null when there is none). One query for all the lines.
 */
async function nowOn(lineIds) {
  const ids = lineIds.map(String);
  const byLine = new Map(ids.map(id => [id, { run: null, next: null }]));
  if (!ids.length) return byLine;
  const runs = await Run.find({ line: { $in: ids }, state: { $in: [RUN_STATE.OPEN, RUN_STATE.NEXT] } })
    .select('line state number products trial startedAt').lean();
  for (const run of runs) byLine.get(String(run.line))[run.state === RUN_STATE.OPEN ? 'run' : 'next'] = brief(run);
  return byLine;
}

/**
 * What an issue reported on this line now is stamped with: { run, trial }. The run that is
 * open (null when there is none), and whether that is a trial run.
 */
const stampFor = async (lineId) => {
  const open = await Run.findOne({ line: lineId, state: RUN_STATE.OPEN }).select('trial').lean();
  return { run: open?._id || null, trial: Boolean(open?.trial) };
};

module.exports = {
  start, startPlanned, planNext, end, noteLot, correct, toolingsChanged, restamp, openOn, nowOn, stampFor, brief,
  whatItWouldMake, stop, carryOn, introducingIn, firstPieceWaiting
};
