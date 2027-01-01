// services/changeoverService.js
// A changeover's life has one writer: scheduled, started, completed
// (models/ChangeoverExecution.js). A changeover names the toolings themselves, each with its
// name as it was, the way a run keeps them (models/Run.js): what it goes to is said when it
// is scheduled, and what it came from is what the plant's tree has in the line.
//
// Its checklist is a check (services/checkService.js): a plan asked for by a changeover
// gives each changeover that starts a check of its own, and a changeover is not completed
// while one of them is open.

const ChangeoverExecution = require('../models/ChangeoverExecution');
const Tooling = require('../models/Tooling');
const treeService = require('./treeService');
const { toolingsKept, isReleased } = require('./whatRuns');
const runService = require('./runService');
const Run = require('../models/Run');
const ChangeoverKind = require('../models/ChangeoverKind');
const { CHANGEOVER_STATUS, CHANGEOVER_KIND } = require('../constants/statusEnums');
const { APIError } = require('../utils/APIError');
const { logger } = require('../utils/errorHandler');
const { emitRealTimeUpdate } = require('../utils/realTimeUpdates');

/** Tell the changeover pages that one changed */
const tell = (io, changeover, action, userId) => emitRealTimeUpdate(io, 'CHANGEOVER_CHANGED', {
  changeoverId: changeover.changeoverId, action, userId
}, 'smed_dashboard');

/**
 * The toolings a changeover goes to, as it keeps them: each with its name as it is now.
 * @param {string[]} ids - in the order they were given
 */
async function toolingsNamed(ids = []) {
  const unique = [...new Set(ids.map(String))];
  const found = await Tooling.find({ _id: { $in: unique } }).inUse().select('name names stage').populate('stage', 'kind').lean();
  if (found.length !== unique.length) throw APIError.validation('A tooling was not found, or is retired');
  const kept = unique.map(id => found.find(tooling => String(tooling._id) === id))
    .map(tooling => ({ tooling: tooling._id, name: tooling.name, names: tooling.names }));
  // The first of them that is still being introduced, if any: what runs with it is a trial run
  kept.introducing = found.find(tooling => !isReleased(tooling))?.name || null;
  return kept;
}

/** The plant's kinds of changeover; the two it starts with are written the first time they are asked for */
async function kinds(userId) {
  if (!(await ChangeoverKind.countDocuments({}).setOptions({ includeDeleted: true }))) {
    await ChangeoverKind.insertMany(ChangeoverKind.STARTERS.map((starter, order) => ({ ...starter, order, addedBy: userId || null })));
  }
  return ChangeoverKind.find({}).select('name names kind targetMinutes order').sort({ order: 1, name: 1 }).lean();
}

/**
 * A kind as a changeover keeps it: its name and meaning as they are now. With no kind said,
 * the plant's first kind that is between two runs.
 */
async function kindKept(kindId, userId) {
  const all = await kinds(userId);
  const kind = kindId ? all.find(one => String(one._id) === String(kindId)) : all.find(one => one.kind === CHANGEOVER_KIND.BETWEEN) || all[0];
  if (kindId && !kind) throw APIError.validation('That kind of changeover was not found');
  if (!kind) return { kept: undefined, targetMinutes: null };
  return {
    kept: { item: kind._id, name: kind.name, names: kind.names, inside: kind.kind === CHANGEOVER_KIND.INSIDE },
    targetMinutes: kind.targetMinutes || null
  };
}

/**
 * Schedule a changeover on a line.
 * @param {object} what
 * @param {object} what.line - the line's document
 * @param {string} what.changeoverId - its readable id (utils/changeoverId.js)
 * @param {string[]} [what.toToolingIds] - the toolings it goes to; none: the toolings stay
 * @param {string} [what.kindId] - its kind (default: the plant's first kind between two runs)
 * @param {number} [what.targetMinutes] - for this one (default: its kind's)
 * @param {object} [what.next] - what the line makes after it: { number, productIds, trial }.
 *   Only for a changeover to the next run; left out, nothing is started when it is completed.
 * @param {Date|string} what.scheduledStart
 * @param {string} [what.notes]
 * @param {string} what.userId
 */
async function schedule({ line, changeoverId, toToolingIds = [], kindId, targetMinutes, next, scheduledStart, notes, userId }) {
  const kind = await kindKept(kindId, userId);
  const toToolings = await toolingsNamed(toToolingIds);
  const nextRun = await runService.whatItWouldMake(next);
  if (nextRun && kind.kept?.inside) {
    throw APIError.validation('A changeover inside a run does not change what the line makes: say what is next on one to the next run');
  }
  if (toToolings.introducing && nextRun && !nextRun.trial) {
    throw APIError.conflict(`'${toToolings.introducing}' is still being introduced: what runs with it is a trial run.`, { reason: 'RUN_NEEDS_TRIAL' });
  }
  const changeover = new ChangeoverExecution({
    changeoverId,
    lineId: line._id,
    // What is in the line now; read again when the changeover starts
    fromToolings: await toolingsKept(line._id),
    toToolings: [...toToolings],
    kind: kind.kept,
    nextRun: nextRun || undefined,
    targetMinutes: targetMinutes || kind.targetMinutes,
    scheduledStart,
    notes,
    scheduledBy: userId
  });
  await changeover.save();
  return changeover;
}

/**
 * A scheduled changeover starts (and asks for its checks: the model's save does). What it came from is what is in the line at that moment.
 */
async function start(changeover, userId, io) {
  if (changeover.status !== CHANGEOVER_STATUS.SCHEDULED) {
    throw APIError.invalidOperation(`Cannot start changeover with status: ${changeover.status}`);
  }
  changeover.fromToolings = await toolingsKept(changeover.lineId);
  await changeover.startExecution(userId);
  // A changeover to the next run ends what the line was making; one inside a run leaves it
  if (!changeover.kind?.inside) {
    const was = await runService.stop(changeover.lineId, userId, changeover.actualStart);
    if (was) {
      changeover.fromRun = was._id;
      await changeover.save();
    }
  }
  tell(io, changeover, 'started', userId);
  logger.info('Changeover started', { userId, changeoverId: changeover.changeoverId });
  return changeover;
}

/**
 * A changeover is completed: by Complete, or by its last task. The toolings it goes to are
 * put in the line (they sit under it in the plant's tree from then on), and what was in the
 * line and is not among them comes out.
 * @param {object} [options]
 * @param {boolean} [options.allowFromScheduled] - an administrator completes one that was never started
 */
async function complete(changeover, userId, io, { allowFromScheduled = false } = {}) {
  const Line = require('../models/Line');
  try {
    await changeover.completeExecution(userId, { allowFromScheduled });
  } catch (error) {
    throw APIError.invalidOperation(error.message);
  }

  // A changeover that names no tooling (a wash-down, a coil change) leaves the toolings as they are
  const line = changeover.toToolings.length ? await Line.findById(changeover.lineId) : null;
  if (line) {
    const goesIn = changeover.toToolings.map(kept => String(kept.tooling));
    const wasIn = await Tooling.find({ parents: line._id });
    // Out, with nothing said yet about where it went
    for (const tooling of wasIn) if (!goesIn.includes(String(tooling._id))) await treeService.setAway(tooling, {}, userId);
    const going = await Tooling.find({ _id: { $in: goesIn } });
    for (const tooling of going) await treeService.installTooling(tooling, line._id, userId);
  }

  // What it said the line makes next starts as it is completed (the toolings are in by now,
  // so the run copies them). Nothing said: nothing starts, and a line needs no run.
  if (!changeover.kind?.inside && ChangeoverExecution.saysWhatIsNext(changeover)) {
    try {
      const { number, products, trial } = changeover.nextRun;
      const run = await runService.start({
        lineId: changeover.lineId, number, products: products.map(product => (product.toObject ? product.toObject() : product)), trial, userId, at: changeover.actualCompletion, byChangeover: true
      });
      changeover.toRun = run._id;
      await changeover.save();
    } catch (error) {
      // The changeover is done whether or not its run could be started: it is started by hand
      logger.warn('The run after a changeover could not be started', { changeoverId: changeover.changeoverId, error: error.message });
    }
  }

  logger.info('Changeover completed', { userId, changeoverId: changeover.changeoverId, duration: changeover.actualDuration });
  tell(io, changeover, 'completed', userId);
  return changeover;
}

/**
 * A changeover that was started is given up, with a reason. Nothing changes on the line:
 * the toolings that were in it are still in it.
 */
async function abandon(changeover, reason, userId, io) {
  if (changeover.status !== CHANGEOVER_STATUS.IN_PROGRESS) {
    throw APIError.conflict('Only a changeover that is in progress can be abandoned. One that has not started is cancelled.', { reason: 'CHANGEOVER_NOT_IN_PROGRESS' });
  }
  changeover.status = CHANGEOVER_STATUS.ABANDONED;
  changeover.abandonedAt = new Date();
  changeover.abandonedBy = userId;
  changeover.abandonReason = reason;
  await changeover.save();
  // Its checks that are still open are not done, and say why
  await require('./checkService').giveUp({ changeover: changeover._id }, `The changeover was abandoned: ${reason}`, userId);
  // The run it ended when it started carries on, where nothing else has run since
  if (changeover.fromRun) await runService.carryOn(await Run.findById(changeover.fromRun));
  tell(io, changeover, 'abandoned', userId);
  logger.info('Changeover abandoned', { userId, changeoverId: changeover.changeoverId });
  return changeover;
}

/** Changeovers as plain records, each with where its checks stand: `checks: [{ _id, name, state, asks, answered }]` */
async function withChecks(changeovers) {
  const checks = await require('./checkService').ofChangeovers(changeovers.map(one => one._id));
  return changeovers.map(one => ({ ...(one.toObject ? one.toObject() : one), checks: checks.get(String(one._id)) || [] }));
}

module.exports = { toolingsNamed, kinds, withChecks, schedule, start, complete, abandon, tell };
