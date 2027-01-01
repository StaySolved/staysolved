// server/services/pastFixesService.js
// What fixed a problem before, from resolved issues: shared by Merlin (its pastFixes,
// services/merlinToolHandlers.js) and "Seen before" on an open issue and in the resolve
// form. One query for both, so they always agree.

const Issue = require('../models/Issue');
const listService = require('./listService');

// "Seen before" shows from this many past fixes of the problem on the line
const DAY_MS = 24 * 60 * 60 * 1000;
// How long after a fix the same problem counts as "it came back", and how many past fixes
// make "seen before", are the plant's rules (config/rules.js)
const ruleService = require('./ruleService');
// A fix is named "the fix that held" once it has been settled this many times
const PROVEN_AFTER = 2;
const cameBackMs = async () => (await ruleService.get('cameBackDays')) * DAY_MS;

/**
 * Names for root cause and action keys (they are stored as keys), and their names in
 * other languages for screens that show them.
 */
async function resolutionLabels(_rootCauseKeys, _actionKeys) {
  const [causes, actions] = await Promise.all([
    // (the plant's lists; an option that was switched off since still names what used it)
    listService.options('root_causes', { all: true }),
    listService.options('actions_taken', { all: true })
  ]);
  const toMap = list => new Map(list.map(x => [x.key, x]));
  const causeMap = toMap(causes);
  const actionMap = toMap(actions);
  return {
    rootCause: key => causeMap.get(key)?.label || key,
    action: key => actionMap.get(key)?.label || key,
    rootCauseNames: key => causeMap.get(key)?.names,
    actionNames: key => actionMap.get(key)?.names
  };
}

/**
 * What fixed the resolved issues matching a query, across all of them: each problem, root
 * cause and set of actions with how often, most common first.
 * @param {Object} match - a MongoDB filter on issues
 * @param {{ top?: number, rankByWords?: string[] }} [options] - with rankByWords,
 *   problems sharing more of those words come first
 * @returns {Promise<Array<{ problem, rootCauseKey, rootCause, actionKeys, actions, times, lastFixed, latestNote? }>>}
 */
async function pastFixes(match, { top = 8, rankByWords = [] } = {}) {
  const wordHits = rankByWords.length
    ? { $add: rankByWords.map(w => ({ $cond: [{ $regexMatch: { input: '$description', regex: w, options: 'i' } }, 1, 0] })) }
    : 0;
  const rows = await Issue.aggregate([
    { $match: { ...match, status: 'resolved', 'resolution.rootCause': { $nin: [null, ''] } } },
    { $addFields: { wordHits } },
    // Oldest first, so the last note pushed in each group is the latest
    { $sort: { resolvedAt: 1 } },
    {
      $group: {
        _id: { problem: '$description', rootCause: '$resolution.rootCause', actions: '$resolution.actionsTaken' },
        times: { $sum: 1 },
        wordHits: { $max: '$wordHits' },
        lastFixed: { $max: '$resolvedAt' },
        notes: { $push: '$resolution.additionalComments' },
        fixedAt: { $push: { line: '$line', at: '$resolvedAt' } }
      }
    },
    { $sort: { wordHits: -1, times: -1, lastFixed: -1 } },
    { $limit: top }
  ]);
  const label = await resolutionLabels(rows.map(r => r._id.rootCause), rows.flatMap(r => r._id.actions || []));

  // Did the fix hold? The same problem reported again on the same line within a week of
  // a fix counts against it. The most common fix of a repeat problem is often the one that
  // didn't hold, so the count alone would point the wrong way.
  const reports = rows.length ? await Issue.find({
    description: { $in: [...new Set(rows.map(r => r._id.problem))] },
    line: { $in: [...new Set(rows.flatMap(r => r.fixedAt.map(f => String(f.line))))] }
  }).select('line description createdAt resolution.rootCause').lean() : [];
  // A fix did not hold when the same problem came back on the line and was fixed with the
  // same root cause again (as "Did it hold?" in Issue Analytics counts it)
  const reportTimes = new Map();
  reports.forEach((r) => {
    if (!r.resolution?.rootCause) return;
    const key = `${r.line}|${r.description}|${r.resolution.rootCause}`;
    if (!reportTimes.has(key)) reportTimes.set(key, []);
    reportTimes.get(key).push(new Date(r.createdAt).getTime());
  });
  const within = await cameBackMs();
  const now = Date.now();
  // A fix is settled once it came back, or once the plant's days have passed without that:
  // a fix from yesterday has not held yet, it has only not come back yet
  const settled = (problem, rootCause, fix) => fix.at && (new Date(fix.at).getTime() + within <= now || cameBack(problem, rootCause, fix));
  const cameBack = (problem, rootCause, fix) => {
    const at = new Date(fix.at).getTime();
    return (reportTimes.get(`${fix.line}|${problem}|${rootCause}`) || []).some(t => t > at && t <= at + within);
  };

  return rows.map((r) => {
    // What the technician wrote with the latest of these fixes, often what they found
    const note = [...r.notes].reverse().find(n => typeof n === 'string' && n.trim());
    const actionKeys = r._id.actions || [];
    return {
      problem: r._id.problem,
      rootCauseKey: r._id.rootCause,
      rootCause: label.rootCause(r._id.rootCause),
      actionKeys,
      actions: actionKeys.map(label.action),
      times: r.times,
      cameBackWithinWeek: r.fixedAt.filter(f => f.at && cameBack(r._id.problem, r._id.rootCause, f)).length,
      settled: r.fixedAt.filter(f => settled(r._id.problem, r._id.rootCause, f)).length,
      lastFixed: r.lastFixed,
      ...(note && { latestNote: note.trim().slice(0, 300) })
    };
  });
}

/**
 * "Seen before" for an issue: how often its problem was fixed on the same line, the
 * most common root cause, the fix that held best (a root cause and actions together) and
 * the most frequent fix where it kept coming back,
 * and the root causes and actions seen for it, most common first (the resolve form lists
 * those first). null under the plant's "seen before after" past fixes.
 * @param {{ _id, line, description }} issue
 */
/**
 * A filter for issues with the same problem as this one: by id (renames keep one history),
 * and by name for issues saved before ids
 */
const sameProblemAs = issue => (issue.problem
  ? { $or: [{ problem: issue.problem }, { problem: { $exists: false }, description: issue.description }] }
  : { description: issue.description });

async function seenBefore(issue) {
  const fixes = await pastFixes({ line: issue.line, ...sameProblemAs(issue), _id: { $ne: issue._id } }, { top: 100 });
  const total = fixes.reduce((sum, f) => sum + f.times, 0);
  if (total < await ruleService.get('seenBeforeAfter')) return null;

  const tally = (pairs) => {
    const counts = new Map();
    pairs.forEach(([key, labelText, times]) => {
      const entry = counts.get(key) || { key, label: labelText, times: 0 };
      entry.times += times;
      counts.set(key, entry);
    });
    return [...counts.values()].sort((a, b) => b.times - a.times);
  };
  const rootCauses = tally(fixes.map(f => [f.rootCauseKey, f.rootCause, f.times]));
  const actions = tally(fixes.flatMap(f => f.actionKeys.map((key, i) => [key, f.actions[i], f.times])));
  // The fix to suggest is the one that held best, not the most frequent: the most frequent
  // fix of a repeat problem is often the one that kept failing (the film break changed
  // 14 times until the splice table was realigned). Only settled fixes count (their days
  // have passed, or the problem came back); held = settled and not fixed again with the same
  // cause within the plant's days; (held + 1) / (settled + 2), so one fix that held doesn't
  // outrank thirty that held nearly every time. Ties go to the latest. It is named "the fix
  // that held" (proven) only once it was settled PROVEN_AFTER times and held more often than
  // not: one fix that held once may have been luck, and one that came
  // back 2 times of 3 is not a fix that held.
  const held = fix => fix.settled - fix.cameBackWithinWeek;
  const score = fix => (held(fix) + 1) / (fix.settled + 2);
  const proven = fix => fix.settled >= PROVEN_AFTER && held(fix) * 2 > fix.settled;
  const byScore = (a, b) => score(b) - score(a) || new Date(b.lastFixed) - new Date(a.lastFixed);
  const best = fixes.filter(proven).sort(byScore)[0]
    // (none proven: the one that held where one did, too early to call; else the most tried)
    || fixes.filter(fix => held(fix) > 0).sort(byScore)[0] || fixes[0];
  // The most frequent fix, named when it is not the best one and came back more often than not
  const common = fixes[0];
  const failing = common !== best && common.cameBackWithinWeek * 2 > common.settled ? common : null;
  const labels = await resolutionLabels([rootCauses[0].key, best.rootCauseKey, failing?.rootCauseKey].filter(Boolean), [...best.actionKeys, ...(failing?.actionKeys || [])]);
  // Names in other languages, where the plant gave them
  const describe = fix => ({
    rootCause: fix.rootCauseKey, rootCauseLabel: fix.rootCause, actions: fix.actionKeys, actionLabels: fix.actions,
    times: fix.times, held: held(fix), proven: proven(fix), lastFixed: fix.lastFixed,
    rootCauseNames: labels.rootCauseNames(fix.rootCauseKey),
    actionNames: fix.actionKeys.map(key => labels.actionNames(key))
  });

  return {
    total,
    topCause: { ...rootCauses[0], names: labels.rootCauseNames(rootCauses[0].key) },
    bestFix: describe(best),
    didNotHold: failing ? { ...describe(failing), cameBack: failing.cameBackWithinWeek } : null,
    rootCauses: rootCauses.map(c => c.key),
    actions: actions.map(a => a.key)
  };
}

/**
 * What is open against an issue's problem on its line: a
 * temporary fix still in place, an open or parked action on an issue of that problem, a PM
 * suggestion for one of its causes waiting for an answer; each with its owner, or null for
 * nobody. An empty list where nothing is.
 * @returns {Promise<Array<{ kind: 'temporary'|'action'|'pm', what, owner, since?, due?, by?, times?, names? }>>}
 */
async function openAgainst(issue) {
  const same = { line: issue.line, ...sameProblemAs(issue) };
  const [temporary, ids, causes] = await Promise.all([
    Issue.temporaryFixesInPlace({ ...same, _id: { $ne: issue._id } }).sort({ resolvedAt: -1 })
      .select('resolvedAt resolvedBy resolution.temporary').populate('resolvedBy', 'name').lean(),
    Issue.distinct('_id', same),
    Issue.distinct('resolution.rootCause', { ...same, status: 'resolved' })
  ]);
  const [actions, suggestions, labels] = await Promise.all([
    require('../models/Action').find({ 'about.kind': 'issue', 'about.item': { $in: ids }, state: { $in: ['open', 'parked'] } })
      .select('what owner due state createdAt').sort({ createdAt: 1 }).lean(),
    require('./pmSuggestionService').openFor(issue.line, causes.filter(cause => cause && cause !== listService.NOT_KNOWN_CAUSE)),
    resolutionLabels(causes, [])
  ]);
  return [
    ...temporary.map(fix => ({
      kind: 'temporary', what: fix.resolution?.temporary?.needs || '', since: fix.resolvedAt,
      by: (fix.resolvedBy || []).map(person => person.name), owner: null
    })),
    ...actions.map(action => ({
      kind: 'action', what: action.what, owner: action.owner?.name || null,
      due: action.due?.date || action.due?.occasion || null, parked: action.state === 'parked'
    })),
    ...suggestions.map(one => ({
      kind: 'pm', what: labels.rootCause(one.rootCause), names: labels.rootCauseNames(one.rootCause), times: one.times, owner: null
    })),
    ...(await problemSolvingFor(issue))
  ];
}

/**
 * Problem solving, where it is on: the record open against the problem (on its line or the
 * whole plant), or, where none is, an offer to open one once the problem came back as often
 * as the plant's rule says (services/problemCaseService.js)
 */
async function problemSolvingFor(issue) {
  if (!issue.problem || !(await require('./plantSettingsService').isModuleOn('problem_solving'))) return [];
  const offer = await require('./problemCaseService').offer(issue.problem, issue.line);
  if (offer.open) {
    const record = await require('../models/ProblemCase').findById(offer.open._id).select('number title owner').lean();
    return [{ kind: 'problem_solving', what: `${record.number}: ${record.title}`, item: record._id, owner: record.owner?.name || null }];
  }
  return offer.offered ? [{ kind: 'problem_solving_offer', times: offer.count, days: offer.days, problem: issue.problem, line: issue.line, owner: null }] : [];
}

module.exports = { resolutionLabels, pastFixes, seenBefore, openAgainst, sameProblemAs, cameBackMs };
