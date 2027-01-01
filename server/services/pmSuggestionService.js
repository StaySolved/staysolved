// services/pmSuggestionService.js
// PM suggestions from repeat root causes. Plants complete about half of their scheduled PM,
// and the PM list rarely reflects what actually breaks. When a root cause is fixed several
// times on one line within four weeks, whatever the problem it was behind, the app suggests a
// PM task for it (a worn infeed guide fixed 9 times on Line 3 in 4 weeks). A rule, no AI.
//
// The person adds it to a PM area (the area form opens with the task filled in) or dismisses
// it, which is remembered for that cause and line (models/PMSuggestion.js). Four weeks after
// a task was added, its row says whether the cause came back less.

const mongoose = require('mongoose');
const Issue = require('../models/Issue');
const Line = require('../models/Line');
const PMSuggestion = require('../models/PMSuggestion');
const { ISSUE_STATUS } = require('../constants/statusEnums');

// A cause fixed so often on a line within so many days (by default 3 times in 4
// weeks) is suggested. Both numbers are the plant's rules (config/rules.js).
const ruleService = require('./ruleService');
const theRule = async () => ({ MIN_TIMES: await ruleService.get('pmSuggestionTimes'), WINDOW_DAYS: await ruleService.get('pmSuggestionDays') });
const DAY_MS = 24 * 60 * 60 * 1000;
// Failures a week apart or less suggest a weekly check; otherwise one every two weeks. (Three
// failures in four weeks are never more than two weeks apart, so a monthly check is never the
// answer to this rule.)
const WEEKLY_UP_TO_DAYS = 7;

const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};

/** How often a cause was fixed on each line between two times: Map "line|cause" -> { times, dates, problems } */
async function timesFixed(from, to, match = {}) {
  const rows = await Issue.aggregate([
    // Not the issues of trial runs: they are counted apart from the line's (Issue.trial)
    // (the caller's match beside these, never merged into them: a line or a cause it asks for
    // would be overwritten by the same key here, and every line's suggestions came back)
    { $match: { $and: [match, { status: ISSUE_STATUS.RESOLVED, line: { $ne: null }, trial: { $ne: true }, 'resolution.rootCause': { $nin: [null, '', require('./listService').NOT_KNOWN_CAUSE] }, createdAt: { $gte: from, $lt: to } }] } },
    { $sort: { createdAt: 1 } },
    { $group: { _id: { line: '$line', cause: '$resolution.rootCause' }, times: { $sum: 1 }, dates: { $push: '$createdAt' }, problems: { $push: '$description' } } }
  ]);
  return new Map(rows.map(r => [`${r._id.line}|${r._id.cause}`, { line: String(r._id.line), cause: r._id.cause, times: r.times, dates: r.dates, problems: r.problems }]));
}

/** The problem reported most often among these */
const mostCommon = (list) => {
  const counts = new Map();
  list.forEach(item => counts.set(item, (counts.get(item) || 0) + 1));
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || null;
};

/**
 * The suggestions open now, and what became of the ones that were added.
 * @returns {Promise<{ minTimes, days, open: Object[], added: Object[], dismissed: number }>}
 */
async function getSuggestions() {
  const { MIN_TIMES, WINDOW_DAYS } = await theRule();
  const now = new Date();
  const since = new Date(now.getTime() - WINDOW_DAYS * DAY_MS);
  const [recent, records] = await Promise.all([
    timesFixed(since, now),
    PMSuggestion.find({}).populate('plan', 'name').populate('by', 'name').lean()
  ]);
  const answered = new Map(records.map(r => [`${r.line}|${r.rootCause}`, r]));

  const keys = new Set([...recent.keys(), ...records.filter(r => r.status === 'added').map(r => `${r.line}|${r.rootCause}`)]);
  const lineIds = [...new Set([...keys].map(k => k.split('|')[0]))].filter(id => mongoose.isValidObjectId(id));
  const [lines, causes] = await Promise.all([
    Line.find({ _id: { $in: lineIds } }).select('name names').lean(),
    require('./listService').options('root_causes', { all: true })
  ]);
  const lineOf = new Map(lines.map(m => [String(m._id), m]));
  const causeOf = new Map(causes.map(c => [c.key, c]));
  const named = (lineId, causeKey) => ({
    line: { _id: lineId, name: lineOf.get(lineId)?.name || 'Unknown', names: lineOf.get(lineId)?.names },
    rootCause: { key: causeKey, label: causeOf.get(causeKey)?.label || causeKey, names: causeOf.get(causeKey)?.names }
  });

  const open = [...recent.values()]
    .filter(r => r.times >= MIN_TIMES && !answered.has(`${r.line}|${r.cause}`) && lineOf.has(r.line))
    .map((r) => {
      const gaps = r.dates.slice(1).map((date, i) => (new Date(date) - new Date(r.dates[i])) / DAY_MS);
      return {
        ...named(r.line, r.cause),
        times: r.times,
        problem: mostCommon(r.problems),
        // From the usual gap between the failures
        frequency: gaps.length && median(gaps) <= WEEKLY_UP_TO_DAYS ? 'weekly' : 'biweekly'
      };
    })
    .sort((a, b) => b.times - a.times || a.line.name.localeCompare(b.line.name));

  const added = records.filter(r => r.status === 'added' && lineOf.has(String(r.line))).map((r) => {
    const key = `${r.line}|${r.rootCause}`;
    const settled = now.getTime() - new Date(r.at).getTime() >= WINDOW_DAYS * DAY_MS;
    return {
      ...named(String(r.line), r.rootCause),
      plan: r.plan ? { _id: r.plan._id, name: r.plan.name } : null,
      addedAt: r.at,
      addedBy: r.by?.name || null,
      timesBefore: r.timesBefore,
      // Only once the task has had four weeks: how often the cause was fixed in the last four
      settled,
      timesNow: settled ? (recent.get(key)?.times || 0) : null
    };
  }).sort((a, b) => new Date(b.addedAt) - new Date(a.addedAt));

  return { minTimes: MIN_TIMES, days: WINDOW_DAYS, open, added, dismissed: records.filter(r => r.status === 'dismissed').length };
}

/** How often the cause was fixed on the line in the last four weeks (kept with an added task) */
async function timesNow(lineId, rootCause) {
  const { WINDOW_DAYS } = await theRule();
  const now = new Date();
  const counts = await timesFixed(new Date(now.getTime() - WINDOW_DAYS * DAY_MS), now, { line: new mongoose.Types.ObjectId(lineId), 'resolution.rootCause': rootCause });
  return counts.get(`${lineId}|${rootCause}`)?.times || 0;
}

/** Remember the answer for a cause and line: 'dismissed', or 'added' to a PM check */
async function answer({ lineId, rootCause, status, planId = null, userId }) {
  const timesBefore = status === 'added' ? await timesNow(lineId, rootCause) : null;
  return PMSuggestion.findOneAndUpdate(
    { line: lineId, rootCause },
    { $set: { status, by: userId, at: new Date(), plan: planId, timesBefore } },
    { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true }
  );
}

/**
 * The suggestions waiting for an answer on one line, for these causes: what "Seen before"
 * says is open against a repeating problem. [{ rootCause, times }]
 */
async function openFor(lineId, causes) {
  const keys = (causes || []).filter(Boolean);
  if (!keys.length || !mongoose.isValidObjectId(lineId)) return [];
  const { MIN_TIMES, WINDOW_DAYS } = await theRule();
  const now = new Date();
  const line = new mongoose.Types.ObjectId(String(lineId));
  const [recent, answered] = await Promise.all([
    timesFixed(new Date(now.getTime() - WINDOW_DAYS * DAY_MS), now, { line, 'resolution.rootCause': { $in: keys } }),
    PMSuggestion.distinct('rootCause', { line, rootCause: { $in: keys } })
  ]);
  return [...recent.values()].filter(r => r.times >= MIN_TIMES && !answered.includes(r.cause)).map(r => ({ rootCause: r.cause, times: r.times }));
}

module.exports = { getSuggestions, answer, openFor };
