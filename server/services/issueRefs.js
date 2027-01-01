// services/issueRefs.js
// Issues point at their problem and products by id. The id is the
// truth; the name kept on the issue (description, qualityHold.affectedProductNames,
// productDispositions[].productName) is a copy for display and text search, which a
// rename updates. So renaming a problem never splits its history, a translated name
// applies to old issues, and a deleted name used again starts a new history.

const mongoose = require('mongoose');
const Issue = require('../models/Issue');
const Problem = require('../models/Problem');
const Product = require('../models/Product');
const { APIError } = require('../utils/APIError');
const { logger } = require('../utils/errorHandler');

const isId = value => typeof value === 'string' && mongoose.Types.ObjectId.isValid(value) && /^[a-f\d]{24}$/i.test(value);

/**
 * The plant's problem an issue is reported against: by id, or by its exact current name.
 * Refuses anything else, so an issue can't carry a made-up problem, and refuses a problem
 * that was deactivated.
 * @param {{ problemId?: string, description?: string }} input
 */
async function resolveProblem({ problemId, description }) {
  let problem = null;
  if (problemId && isId(String(problemId))) problem = await Problem.findById(problemId).lean();
  if (!problem && description) {
    problem = await Problem.findOne({ problemName: String(description).trim() }).lean();
  }
  if (!problem) {
    throw APIError.validation('Pick a problem from the plant\'s list', [{ field: 'description', message: 'Unknown problem' }]);
  }
  // A deactivated problem keeps its history and takes no new reports
  if (problem.switchedOffAt) {
    throw APIError.validation('This problem is no longer offered. Pick another from the plant\'s list', [{ field: 'description', message: 'Deactivated problem' }]);
  }
  return problem;
}

/** Product ids for names, in the same order (null where a name has no product) */
async function productIdsFor(names = []) {
  if (!names.length) return [];
  const products = await Product.find({ productName: { $in: names } }).select('productName').lean();
  const byName = new Map(products.map(p => [p.productName, p._id]));
  return names.map(n => byName.get(n) || null);
}

/** A problem was renamed: its issues show the new name */
async function problemRenamed(problemId, newName) {
  const { modifiedCount } = await Issue.updateMany({ problem: problemId }, { $set: { description: newName } });
  return modifiedCount;
}

/** A product was renamed: its quality holds and dispositions show the new name */
async function productRenamed(productId, oldName, newName) {
  const id = new mongoose.Types.ObjectId(String(productId));
  const Hold = require('../models/Hold');
  await Hold.updateMany({ affectedProducts: id }, { $set: { 'affectedProductNames.$[name]': newName } }, { arrayFilters: [{ name: oldName }] });
  await Hold.updateMany({ 'productDispositions.product': id }, { $set: { 'productDispositions.$[d].productName': newName } }, { arrayFilters: [{ 'd.product': id }] });
}

/**
 * Fills in the ids on issues saved before they were stored, by the names they carry.
 * Safe to run on every start: it only touches issues still missing them.
 */
async function backfillIssueRefs() {
  let problems = 0;
  let products = 0;
  const missingProblem = await Issue.find({ problem: { $exists: false } }).select('description').setOptions({ includeDeleted: true }).lean();
  if (missingProblem.length) {
    const names = [...new Set(missingProblem.map(i => i.description))];
    // A live problem first; else a deleted one with that name
    const all = await Problem.find({ problemName: { $in: names } }).setOptions({ includeDeleted: true }).select('problemName deletedAt').lean();
    const byName = new Map();
    all.sort((a, b) => Number(Boolean(a.deletedAt)) - Number(Boolean(b.deletedAt)))
      .forEach(p => { if (!byName.has(p.problemName)) byName.set(p.problemName, p._id); });
    const ops = missingProblem.filter(i => byName.has(i.description))
      .map(i => ({ updateOne: { filter: { _id: i._id }, update: { $set: { problem: byName.get(i.description) } } } }));
    if (ops.length) problems = (await Issue.bulkWrite(ops)).modifiedCount;
  }
  if (problems || products) logger.info('Issue references filled in', { problems, products });
  return { problems, products };
}

/** Stamps issues that have no shift yet with the shift and shift date of their report time */
async function backfillIssueShifts() {
  const { shiftAt } = require('../config/timezone.config');
  const missing = await Issue.collection.find({ shiftDate: { $exists: false } }, { projection: { createdAt: 1 } }).toArray();
  const ops = missing.filter(i => i.createdAt).map((i) => {
    const { key, name, date } = shiftAt(new Date(i.createdAt));
    return { updateOne: { filter: { _id: i._id }, update: { $set: { shiftDate: date, ...(key && { shiftKey: key, shiftName: name }) } } } };
  });
  for (let i = 0; i < ops.length; i += 1000) await Issue.collection.bulkWrite(ops.slice(i, i + 1000));
  return ops.length;
}

module.exports = { backfillIssueShifts, resolveProblem, productIdsFor, problemRenamed, productRenamed, backfillIssueRefs };
