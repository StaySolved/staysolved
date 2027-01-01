// services/holdService.js
// Holds: the one place that reads and writes them.
// A hold is its own record. A quality problem reported on a line asks for one; one can also
// be placed with no issue and no line (stock, a supplier's material, a customer complaint).
// Saying product is on hold (or not, with why) is QUALITY_HOLD_RESPONSIBLE; saying what
// happens to it, which releases it, is APPROVE_QUALITY_HOLD. The routes check both.

const Hold = require('../models/Hold');
const { APIError } = require('../utils/APIError');

// The people and the tooling a hold names, for an answer
const HOLD_NAMES = [
  { path: 'affectedTooling', select: 'name names' },
  { path: 'holdInfoCompletedBy', select: 'name' },
  { path: 'holdDetails.holdPlacedBy', select: 'name' },
  { path: 'disposition.dispositionedBy', select: 'name' },
  // (who said what happened to each part, and who checked it again: the record names them)
  { path: 'productDispositions.dispositions.dispositionedBy', select: 'name' },
  { path: 'rechecks.by', select: 'name' }
];
// An issue's answer carries its hold as `qualityHold`: query.populate(holdService.ON_ISSUE)
const ON_ISSUE = { path: 'qualityHold', populate: HOLD_NAMES };

const text = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '');

// ---------- Writing ----------

/**
 * How much is on hold and where, checked: { quantity: { amount, unit }, places: [{ where, lot,
 * amount }] }. A quantity is a number above nothing in one of the plant's units; each place
 * says where, and the places' amounts never add up to more than the quantity. A hold sent
 * with only a location (older screens) is one place.
 */
async function whereFrom(sent) {
  const given = sent?.quantity && (sent.quantity.amount !== undefined && sent.quantity.amount !== null && sent.quantity.amount !== '');
  let quantity = { amount: null, unit: null };
  if (given) {
    const amount = Number(sent.quantity.amount);
    if (!Number.isFinite(amount) || amount <= 0) throw APIError.validation('Say how much is on hold, as a number above 0');
    const units = await require('./listService').entries('units');
    if (!units.some(unit => unit.key === sent.quantity.unit)) throw APIError.validation('Say what the quantity is counted in: one of the plant\'s units');
    quantity = { amount, unit: sent.quantity.unit };
  }
  const sentPlaces = Array.isArray(sent?.places) ? sent.places : (sent?.location ? [{ where: sent.location }] : []);
  const places = sentPlaces.map((place) => {
    const amount = place?.amount === undefined || place?.amount === null || place?.amount === '' ? null : Number(place.amount);
    if (amount !== null && (!Number.isFinite(amount) || amount < 0)) throw APIError.validation('How much is in a place is a number');
    return { where: text(place?.where, 200), lot: text(place?.lot, 100), amount };
  }).filter(place => place.where);
  if (!places.length) throw APIError.validation('Say where the product is');
  const inPlaces = places.reduce((sum, place) => sum + (place.amount || 0), 0);
  if (quantity.amount !== null && inPlaces > quantity.amount) throw APIError.validation(`The places hold ${inPlaces}, more than the ${quantity.amount} on hold`);
  return { quantity, places };
}

/** The quantity in words, as the older screens show it ("1200 pieces") */
const quantityWords = async (quantity) => {
  if (quantity?.amount === null || quantity?.amount === undefined) return '';
  const unit = (await require('./listService').byKey('units')).get(quantity.unit);
  return `${quantity.amount} ${unit?.name || quantity.unit || ''}`.trim();
};

/** A quality problem was reported: a hold is asked for, with what the reporter said is affected */
const askFor = (issue, { tooling = null, productNames = [], productIds = [] } = {}) => Hold.create({
  issue: issue._id, line: issue.line, source: 'issue',
  affectedTooling: tooling || null, affectedProductNames: productNames, affectedProducts: productIds
});

/** The hold of an issue (a document, to change), or null */
const ofIssue = issueId => Hold.findOne({ issue: issueId });

/**
 * Quality answers a hold: what is affected, the clean point, and whether product is on hold
 * (where, how much, the tag) or not (why).
 */
async function answer(hold, sent, userId) {
  ['affectedTooling', 'affectedProductNames', 'cleanPointIdentified', 'cleanPointDescription', 'productOnHold', 'notOnHoldReason']
    .forEach((field) => { if (sent[field] !== undefined) hold[field] = sent[field]; });
  if (sent.productOnHold === 'yes' && sent.holdDetails) {
    // The clean point and the tag, where the plant's hold form needs them (Plant Settings > Forms)
    await require('./formService').refuseMissing('hold', { cleanPointDescription: sent.cleanPointDescription, holdTagNumber: sent.holdDetails.holdTagNumber });
    // How much and where: the quantity in a unit, and each place with its lot
    const { quantity, places } = await whereFrom({ ...sent.holdDetails, quantity: sent.holdDetails.quantity ?? sent.quantity, places: sent.holdDetails.places ?? sent.places });
    Object.assign(hold, { quantity, places });
    hold.holdDetails = {
      holdTagNumber: sent.holdDetails.holdTagNumber,
      location: places.map(place => place.where).join('; '),
      estimatedQuantity: (await quantityWords(quantity)) || sent.holdDetails.estimatedQuantity,
      holdPlacedBy: userId,
      holdPlacedAt: new Date()
    };
  }
  Object.assign(hold, { holdInfoCompleted: true, holdInfoCompletedBy: userId, holdInfoCompletedAt: new Date() });
  // Product is on hold from here: whoever the plant's rules name is told
  if (sent.productOnHold === 'yes') {
    require('./tellService').happened('hold.placed', {
      title: `On hold: ${(hold.affectedProductNames || []).join(', ') || 'product'}`, body: sent.holdDetails?.location || '', link: '/quality',
      line: hold.line, about: { kind: 'hold', item: hold._id }
    });
  }
  return hold.save();
}

/**
 * A hold placed with no issue: { title, source, line?, productNames?, location, estimatedQuantity?,
 * holdTagNumber?, cleanPointIdentified?, cleanPointDescription? }. Product is on hold from now.
 */
async function place(sent, user) {
  const title = text(sent.title, 300);
  if (!title) throw APIError.validation('Say what is on hold and why');
  if (!Hold.SOURCES.includes(sent.source) || sent.source === 'issue') throw APIError.validation('Say where it came from: stock, a supplier, a customer or something else');
  // How much and where: the quantity in a unit, and each place with its lot
  const { quantity, places } = await whereFrom(sent);
  const location = places.map(place => place.where).join('; ');
  let line = null;
  if (sent.line) {
    line = await require('../models/Line').findById(sent.line).select('_id').lean().catch(() => null);
    if (!line) throw APIError.validation('That line was not found');
  }
  const productNames = Array.isArray(sent.productNames) ? sent.productNames.map(name => text(name, 200)).filter(Boolean) : [];
  if (productNames.length) {
    const known = await require('../models/Product').find({ productName: { $in: productNames } }).select('productName').lean();
    const missing = productNames.filter(name => !known.some(product => product.productName === name));
    if (missing.length) throw APIError.validation(`Not in the plant's products: ${missing.join(', ')}`);
  }
  const now = new Date();
  const hold = await Hold.create({
    issue: null, line: line?._id || null, source: sent.source, title, affectedProductNames: productNames,
    cleanPointIdentified: sent.cleanPointIdentified || 'not_applicable', cleanPointDescription: text(sent.cleanPointDescription, 500),
    productOnHold: 'yes', quantity, places,
    holdDetails: { holdTagNumber: text(sent.holdTagNumber, 100), location, estimatedQuantity: (await quantityWords(quantity)) || text(sent.estimatedQuantity, 100), holdPlacedBy: user.id, holdPlacedAt: now },
    holdInfoCompleted: true, holdInfoCompletedBy: user.id, holdInfoCompletedAt: now
  });
  require('./tellService').happened('hold.placed', { title: `On hold: ${title}`, body: location, link: '/quality', line: line?._id, about: { kind: 'hold', item: hold._id } });
  return hold;
}

/**
 * What happens to held product: product by product ({ productDispositions: [{ productName,
 * dispositions: [{ status, quantity, notes }] }] }), or for the whole hold ({ status,
 * quantityDispositioned, notes }). It releases the hold.
 */
async function disposition(hold, sent, userId) {
  if (!hold.holdInfoCompleted) {
    throw APIError.validationWithGuidance('Quality hold information must be completed before disposition',
      [{ field: 'qualityHold', message: 'Hold info not completed' }], ['Complete the quality hold information first']);
  }
  if (hold.productOnHold !== 'yes') {
    throw APIError.validationWithGuidance('Only product that is on hold can be dispositioned',
      [{ field: 'productOnHold', message: 'Product is not on hold' }], ['This one does not have product on hold']);
  }
  // A plant can ask for a second person: whoever placed a hold does not also release it
  if (!(await require('./ruleService').get('holdPlacerMayRelease')) && String(hold.holdDetails?.holdPlacedBy || '') === String(userId)) {
    throw APIError.forbidden('You placed this hold: your plant asks for another person to say what happens to the product');
  }
  const at = new Date();
  // Where the hold says how much is on hold, its dispositions add up to it, no more, no less
  if (hold.quantity?.amount) {
    const total = sent.productDispositions?.length
      ? sent.productDispositions.reduce((sum, entry) => sum + (entry.dispositions || []).reduce((part, one) => part + (Number(one.quantity) || 0), 0), 0)
      : Number(sent.quantity ?? sent.quantityDispositioned);
    if (total !== hold.quantity.amount) {
      const words = await quantityWords(hold.quantity);
      throw APIError.validation(`The dispositions add up to ${Number.isFinite(total) ? total : 0} of the ${words} on hold: they must add up to all of it`, { reason: 'DISPOSITIONS_DO_NOT_ADD_UP', total, of: hold.quantity.amount });
    }
  }
  // A concession says its limit; product sorted or reworked becomes a step, checked again
  const listService = require('./listService');
  const meaning = new Map([...(await listService.byKey('dispositions')).values()].map(entry => [entry.key, entry.means]));
  const entries = sent.productDispositions?.length
    ? sent.productDispositions.flatMap(entry => (entry.dispositions || []).map(one => ({ ...one, productName: entry.productName })))
    : [{ status: sent.status, quantity: Number(sent.quantity ?? sent.quantityDispositioned) || 0, concession: sent.concession, productName: '' }];
  const concessionOf = (one) => {
    if (meaning.get(one.status) !== 'concession') return undefined;
    const limit = text(one.concession?.limit, 300);
    if (!limit) throw APIError.validation('A concession says its limit: what is allowed, for whom, how much');
    const until = typeof one.concession?.until === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(one.concession.until) ? one.concession.until : undefined;
    return { limit, until };
  };
  entries.forEach(concessionOf);
  hold.rechecks = entries
    .filter(one => ['sorted', 'reworked'].includes(meaning.get(one.status)))
    .map(one => ({ productName: one.productName, status: one.status, quantity: Number(one.quantity) || 0, done: false }));
  if (sent.productDispositions?.length) {
    const named = sent.productDispositions.map(entry => entry.productName);
    const missing = (hold.affectedProductNames || []).filter(name => !named.includes(name));
    if (missing.length) throw APIError.validation(`All affected products must be dispositioned. Missing: ${missing.join(', ')}`);
    hold.productDispositions = sent.productDispositions.map(entry => ({
      productName: entry.productName,
      dispositions: entry.dispositions.map(one => ({ status: one.status, quantity: one.quantity, notes: one.notes || '', concession: concessionOf(one), dispositionedBy: userId, dispositionedAt: at }))
    }));
    const statuses = new Set(sent.productDispositions.flatMap(entry => entry.dispositions.map(one => one.status)));
    hold.disposition = {
      status: statuses.size > 1 ? 'mixed' : [...statuses][0],
      quantityDispositioned: sent.quantityDispositioned || '', notes: sent.notes || '', dispositionedBy: userId, dispositionedAt: at
    };
  } else {
    hold.disposition = { status: sent.status, quantityDispositioned: sent.quantityDispositioned, notes: sent.notes, dispositionedBy: userId, dispositionedAt: at };
  }
  return hold.save();
}

/**
 * Product that was sorted or reworked, checked again: how much was good (it is released) and
 * how much was still bad, with what happens to that (one of the plant's dispositions that is
 * not another sort or rework). The step is done; the hold is done when every step is.
 * @param {{ good: number, bad: number, badStatus?: string }} sent
 */
async function recheck(hold, stepId, sent, userId) {
  const step = (hold.rechecks || []).find(one => String(one._id) === String(stepId));
  if (!step) throw APIError.notFound('That step was not found');
  if (step.done) throw APIError.conflict('This product was checked again already', { reason: 'ALREADY_CHECKED' });
  const good = Number(sent?.good);
  const bad = Number(sent?.bad);
  if (![good, bad].every(value => Number.isFinite(value) && value >= 0)) throw APIError.validation('Say how much was good and how much was still bad');
  if (good + bad !== step.quantity) throw APIError.validation(`Good and bad add up to ${good + bad} of the ${step.quantity} checked again: they must add up to all of it`);
  let badStatus;
  if (bad > 0) {
    const entry = (await require('./listService').byKey('dispositions')).get(sent.badStatus);
    if (!entry || entry.switchedOffAt || ['sorted', 'reworked'].includes(entry.means)) throw APIError.validation('Say what happens to what was still bad: one of the plant\'s dispositions');
    badStatus = entry.key;
  }
  Object.assign(step, { good, bad, badStatus, by: userId, at: new Date(), done: true });
  return hold.save();
}

// ---------- Reading ----------

const NEEDS_ANSWER = { holdInfoCompleted: { $ne: true } };
const NOT_ON_HOLD = { holdInfoCompleted: true, productOnHold: 'no' };
const PENDING = { holdInfoCompleted: true, productOnHold: 'yes', $or: [{ 'disposition.status': { $exists: false } }, { 'disposition.status': 'pending' }] };

/**
 * Holds as the rows the quality screens list: an issue with its hold at `qualityHold`, or,
 * for a hold with no issue, a row that stands in for one ({ standalone: true, description:
 * the hold's title }). Every row carries `hold`, the hold's id.
 * @param {object} filter - on the hold
 * @param {object} [more] - lineId; openIssuesOnly leaves out holds whose issue is resolved
 */
async function rows(filter, { lineId, openIssuesOnly = false, sort = { createdAt: -1 } } = {}) {
  const holds = await Hold.find({ ...filter, ...(lineId && { line: lineId }) }).populate(HOLD_NAMES).populate('line', 'name').sort(sort).lean();
  const Issue = require('../models/Issue');
  const issues = await Issue.find({ _id: { $in: holds.map(hold => hold.issue).filter(Boolean) } })
    .select('description line createdBy createdAt status resolution deferral isQualityRelated problem station')
    .populate('line', 'name').populate('createdBy', 'name').lean();
  const byId = new Map(issues.map(issue => [String(issue._id), issue]));
  return holds.map((hold) => {
    const { line, ...said } = hold;
    if (!hold.issue) {
      return {
        _id: hold._id, hold: hold._id, standalone: true, description: hold.title, line: line || null, isQualityRelated: true,
        createdBy: hold.holdDetails?.holdPlacedBy || null, createdAt: hold.createdAt, status: null, qualityHold: { ...said, line: line?._id || null }
      };
    }
    const issue = byId.get(String(hold.issue));
    if (!issue || (openIssuesOnly && issue.status === 'resolved')) return null;
    return { ...issue, hold: hold._id, qualityHold: { ...said, line: line?._id || null } };
  }).filter(Boolean);
}

const needingFollowUp = options => rows(NEEDS_ANSWER, { ...options, openIssuesOnly: true });
const notOnHold = options => rows(NOT_ON_HOLD, { ...options, openIssuesOnly: true });
const pendingDisposition = options => rows(PENDING, { ...options, sort: { 'holdDetails.holdPlacedAt': -1 } });
// Product sorted or reworked, waiting to be checked again
const TO_CHECK_AGAIN = { rechecks: { $elemMatch: { done: false } } };
const toCheckAgain = options => rows(TO_CHECK_AGAIN, { ...options, sort: { 'disposition.dispositionedAt': 1 } });

/** One row, by the id of its issue or of the hold itself; null when there is none */
async function row(id) {
  const hold = await Hold.findOne({ $or: [{ issue: id }, { _id: id }] }).select('_id').lean();
  return hold ? (await rows({ _id: hold._id }))[0] || null : null;
}
/** The hold itself (a document, to change), by the id of its issue or its own */
const found = id => Hold.findOne({ $or: [{ issue: id }, { _id: id }] });

/** The counts at the top of the quality page */
/**
 * The holds open on each line (product on hold and not yet dispositioned, or a step still to
 * check again), for the board: Map of line id to [{ what, since }] (what is on hold, and the
 * clean point the person gave). The app records a hold; it stops nothing.
 */
async function openOnLines(lineIds) {
  const holds = await Hold.find({ line: { $in: lineIds }, $or: [PENDING, TO_CHECK_AGAIN] })
    .select('line title affectedProductNames cleanPointDescription issue').populate('issue', 'description').lean();
  const byLine = new Map();
  holds.forEach((hold) => {
    const key = String(hold.line);
    const what = (hold.affectedProductNames || []).join(', ') || hold.title || hold.issue?.description || '';
    byLine.set(key, [...(byLine.get(key) || []), { what, since: hold.cleanPointDescription || '' }]);
  });
  return byLine;
}

async function summary() {
  const [followUp, notHeld, pending, dispositioned, checkAgain] = await Promise.all([
    needingFollowUp(), notOnHold(), Hold.countDocuments(PENDING),
    Hold.aggregate([{ $match: { 'disposition.status': { $exists: true, $ne: 'pending' } } }, { $group: { _id: '$disposition.status', count: { $sum: 1 } } }]),
    Hold.countDocuments(TO_CHECK_AGAIN)
  ]);
  return {
    needsFollowUp: followUp.length, notOnHold: notHeld.length, pendingDisposition: pending, toCheckAgain: checkAgain,
    dispositioned: Object.fromEntries(dispositioned.map(item => [item._id, item.count]))
  };
}

/**
 * Plain issues from an aggregate (one or a list): each quality issue gets its hold at
 * `qualityHold` (only `fields` of it, when given). Queries populate ON_ISSUE instead.
 */
async function onIssues(issues, fields = null) {
  const all = (Array.isArray(issues) ? issues : [issues]).filter(Boolean);
  if (!all.length) return issues;
  const holds = await Hold.find({ issue: { $in: all.map(issue => issue._id) } }).select(fields ? `issue ${fields}` : undefined).lean();
  const byIssue = new Map(holds.map(hold => [String(hold.issue), hold]));
  all.forEach((issue) => { issue.qualityHold = byIssue.get(String(issue._id)) || null; });
  return issues;
}

/**
 * The start of a pipeline on holds that hands on documents shaped as an issue with its hold
 * at `qualityHold` (a hold with no issue stands in for one: its line, its day, its title).
 * The quality analytics were written over issues.
 */
const asIssues = () => [
  { $lookup: { from: require('../models/Issue').collection.name, localField: 'issue', foreignField: '_id', as: 'issueDoc' } },
  { $match: { $or: [{ issue: null }, { 'issueDoc.0': { $exists: true } }] } },
  { $replaceRoot: { newRoot: { $mergeObjects: [
    { _id: '$_id', line: '$line', createdAt: '$createdAt', description: '$title', isQualityRelated: true },
    { $arrayElemAt: ['$issueDoc', 0] },
    { qualityHold: { $mergeObjects: [{ $unsetField: { field: 'issueDoc', input: '$$ROOT' } }, { isQualityRelated: true }] } }
  ] } } }
];

module.exports = {
  ON_ISSUE, HOLD_NAMES, askFor, ofIssue, found, answer, place, disposition,
  rows, row, needingFollowUp, notOnHold, pendingDisposition, toCheckAgain, recheck, openOnLines, summary, onIssues, asIssues
};
