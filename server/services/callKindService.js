// services/callKindService.js
// The plant's kinds of call (models/CallKind.js): the list, the kind a report names, and
// what an issue keeps of its kind. Everything that needs to know a call's kind asks here.

const CallKind = require('../models/CallKind');
const { APIError } = require('../utils/APIError');

/** The plant's kinds, in order; the ones it starts with are written the first time they are asked for */
async function kinds(userId) {
  if (!(await CallKind.countDocuments({}).setOptions({ includeDeleted: true }))) {
    await CallKind.insertMany(CallKind.STARTERS.map((starter, order) => ({ ...starter, order, addedBy: userId || null })));
  }
  return CallKind.find({}).select('name names icon asksFix countedOnly forQuality builtIn order switchedOffAt').sort({ order: 1, name: 1 }).lean();
}

/** The kind a report is of: the one it names, or the plant's "problem" kind when it names none */
async function kindFor(kindId, userId) {
  const all = await kinds(userId);
  if (!kindId) return all.find(kind => kind.builtIn === 'problem');
  const kind = all.find(one => String(one._id) === String(kindId));
  if (!kind) throw APIError.validation('Pick a kind of call from the plant\'s list');
  if (kind.switchedOffAt) throw APIError.validation('That kind of call is no longer offered. Pick another.');
  return kind;
}

/**
 * What an issue keeps of its kind, as it was when the call was sent: its name in each
 * language, its icon and its rules. A plant that renames or changes a kind later does not
 * change the calls already sent.
 */
const stamp = kind => ({
  kind: { id: kind._id, name: kind.name, names: kind.names, icon: kind.icon, asksFix: kind.asksFix === true, countedOnly: kind.countedOnly === true, forQuality: kind.forQuality === true },
  isProblem: kind.builtIn === 'problem'
});

/**
 * The calls for quality that wait now: open or being worked on, of a kind the plant says
 * quality answers (forQuality), oldest first. Read by the kind as it is now, so a kind marked
 * for quality later lists the calls already open. [{ _id, kind, line: { _id, name }, status,
 * createdAt, createdBy }]
 */
async function openForQuality() {
  const ids = (await CallKind.find({ forQuality: true }).select('_id').lean()).map(kind => kind._id);
  if (!ids.length) return [];
  const Issue = require('../models/Issue');
  const calls = await Issue.find({ 'kind.id': { $in: ids }, status: { $in: ['open', 'in_progress'] } })
    .select('kind line status createdAt createdBy description')
    .populate('line', 'name names').populate('createdBy', 'name')
    .sort({ createdAt: 1 }).lean();
  return calls.map(call => ({
    _id: call._id, kind: { name: call.kind?.name, names: call.kind?.names, icon: call.kind?.icon }, status: call.status, createdAt: call.createdAt,
    line: call.line ? { _id: call.line._id, name: call.line.name, names: call.line.names } : null,
    createdBy: call.createdBy?.name || null
  }));
}

module.exports = { kinds, kindFor, stamp, openForQuality };
