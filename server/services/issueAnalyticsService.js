// services/issueAnalyticsService.js
// Issue analytics: where problems come from and how fast they get fixed.
// Every number comes from the issue's own timestamps. People enter those, so
// nothing here is called downtime or MTTR.
//
//   Time to respond: reported -> someone starts work (createdAt -> inProgressAt)
//   Time to fix:     work started -> fixed (inProgressAt -> monitoring.appliedAt or resolvedAt);
//                    issues nobody marked "in progress" count from the report instead
//   Waiting for parts: the waits people marked on an issue (partsWait.waits). Time to fix
//                    stays the whole time the line lived with the problem; the waits are
//                    shown beside it, never taken out of it
//
// Times use the median, with the 90th percentile alongside. Issues that went to
// long-term action (ever) or are still being monitored are counted but left out of
// the times, because their clocks include planned waiting.
//
// Used by GET /api/analytics/issues and by Merlin's issue analytics tool, so both
// show the same numbers.

const mongoose = require('mongoose');
const Issue = require('../models/Issue');
const Line = require('../models/Line');
const Asset = require('../models/Asset');
const { ISSUE_STATUS } = require('../constants/statusEnums');
const { ANALYTICS_TOP_N } = require('../constants/pagination');
const { getFacilityTimezone, SHIFT_KEYS, SHIFTS, getShiftKeyForHour, weekStartName } = require('../config/timezone.config');

const DAY_MS = 24 * 60 * 60 * 1000;
const MINUTE_MS = 60 * 1000;
const DEFAULT_RANGE_DAYS = 28;
const MAX_RANGE_DAYS = 366;

// ==================== HELPERS ====================

/** Value at percentile p (0-1) of an ascending array, linear interpolation. null when empty. */
function percentile(sorted, p) {
  if (sorted.length === 0) return null;
  const pos = (sorted.length - 1) * p;
  const low = Math.floor(pos);
  const high = Math.ceil(pos);
  return sorted[low] + (sorted[high] - sorted[low]) * (pos - low);
}

/** { median, p90, count } in minutes, rounded to 0.1. */
function timeStats(values) {
  const sorted = values.filter(v => v !== null).sort((a, b) => a - b);
  const round = v => (v === null ? null : Math.round(v * 10) / 10);
  return { median: round(percentile(sorted, 0.5)), p90: round(percentile(sorted, 0.9)), count: sorted.length };
}

/** Bars sorted by count with the running share of the total, for a Pareto chart. */
function pareto(groups, total) {
  let running = 0;
  return groups
    .sort((a, b) => b.count - a.count || String(a.label ?? '').localeCompare(String(b.label ?? '')))
    .map((g) => {
      running += g.count;
      return { ...g, cumulativePct: total ? Math.round((running / total) * 1000) / 10 : 0 };
    });
}

/** Group rows by key; returns Map key -> rows */
function groupBy(rows, keyFn) {
  const map = new Map();
  rows.forEach((row) => {
    const key = keyFn(row);
    if (key === null || key === undefined) return;
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(row);
  });
  return map;
}

const fixMinutes = rows => timeStats(rows.map(r => r.fixMin));
const respondMinutes = rows => timeStats(rows.map(r => r.respondMin));

/**
 * Resolve the date range. Defaults to the last 28 days; ranges over a year are refused.
 * @returns {{ start: Date, end: Date }}
 */
function resolveRange(startDate, endDate) {
  const end = endDate ? new Date(endDate) : new Date();
  const start = startDate ? new Date(startDate) : new Date(end.getTime() - DEFAULT_RANGE_DAYS * DAY_MS);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    throw new RangeError('Invalid date');
  }
  if (end <= start) throw new RangeError('The end date must be after the start date');
  if (end - start > MAX_RANGE_DAYS * DAY_MS) throw new RangeError(`The date range can be at most ${MAX_RANGE_DAYS} days`);
  return { start, end };
}

// ==================== DATA ====================

/**
 * One row per issue created in the range, with its facility-time hour, weekday and
 * week, and its response and fix times in minutes (null when they don't apply).
 */
/** What a problem is grouped by: its id, or its name for issues from before ids */
// The problems people reported in their own words count as one row until each is made a problem
const NOT_LISTED = 'Not in the list';
const problemKey = r => (r.problem ? String(r.problem) : `name:${r.unlisted ? NOT_LISTED : r.description}`);

// An issue reported during a trial run (Issue.trial) is counted apart from the line's: every
// number here leaves them out, unless the trial runs are what is asked for (runs: 'trial').
const TRIAL_RUNS = 'trial';
const ofTheLine = { $ne: true };
// A call that is not a problem (waiting for material, need help: Issue.isProblem false) has no
// cause and no fix. Every number here is about problems; the other kinds are counted apart
// (otherCalls).
const problems = { $ne: false };

async function loadRows({ start, end, lineId, stationId, runs }) {
  const match = { createdAt: { $gte: start, $lt: end }, line: { $ne: null }, trial: runs === TRIAL_RUNS ? true : ofTheLine, isProblem: problems };
  if (lineId) match.line = new mongoose.Types.ObjectId(lineId);
  if (stationId) match.station = new mongoose.Types.ObjectId(stationId);

  const tz = getFacilityTimezone();
  const rows = await Issue.aggregate([
    { $match: match },
    {
      $project: {
        problem: 1,
        shiftKey: 1,
        shiftName: 1,
        crew: 1,
        description: 1,
        line: 1,
        station: 1,
        status: 1,
        createdAt: 1,
        inProgressAt: 1,
        resolvedAt: 1,
        // Reported as "something else" and not made a problem yet
        unlisted: { $and: [{ $ifNull: ['$unlisted.at', false] }, { $not: [{ $ifNull: ['$problem', false] }] }] },
        rootCause: '$resolution.rootCause',
        partsWaits: { $ifNull: ['$partsWait.waits', []] },
        fixedAt: { $ifNull: ['$monitoring.appliedAt', '$resolvedAt'] },
        isMonitoring: { $ifNull: ['$monitoring.isMonitoring', false] },
        wasDeferred: {
          $or: [
            { $eq: ['$status', ISSUE_STATUS.LONG_TERM_ACTION] },
            { $gt: [{ $size: { $ifNull: ['$deferral.history', []] } }, 0] },
            { $ne: [{ $ifNull: ['$deferral.reason', null] }, null] }
          ]
        },
        isRepeat: { $gt: [{ $size: { $ifNull: ['$recurrences', []] } }, 0] },
        hour: { $hour: { date: '$createdAt', timezone: tz } },
        weekday: { $isoDayOfWeek: { date: '$createdAt', timezone: tz } },
        week: {
          $dateToString: {
            format: '%Y-%m-%d',
            timezone: tz,
            date: { $dateTrunc: { date: '$createdAt', unit: 'week', startOfWeek: weekStartName(), timezone: tz } }
          }
        }
      }
    }
  ]);

  const now = Date.now();
  return rows.map((r) => {
    // Minutes spent waiting (for parts or another of the plant's kinds of wait); a wait still
    // open counts up to now. By kind too, for the chart's split.
    const minutesOf = w => Math.max(0, ((w.endedAt ? new Date(w.endedAt).getTime() : now) - new Date(w.startedAt).getTime()) / MINUTE_MS);
    const waitMin = r.partsWaits.reduce((sum, w) => sum + minutesOf(w), 0);
    const waitByKind = r.partsWaits.reduce((by, w) => ({ ...by, [w.kind || 'parts']: (by[w.kind || 'parts'] || 0) + minutesOf(w) }), {});
    const timed = !r.wasDeferred && !r.isMonitoring;
    const respondMin = timed && r.inProgressAt ? Math.max(0, (r.inProgressAt - r.createdAt) / MINUTE_MS) : null;
    const resolved = r.status === ISSUE_STATUS.RESOLVED && r.fixedAt;
    const fixStart = r.inProgressAt || r.createdAt;
    const fixMin = timed && resolved ? Math.max(0, (r.fixedAt - fixStart) / MINUTE_MS) : null;
    return {
      ...r,
      waitByKind,
      // Reported in a person's own words and not made a problem yet: one row for all of them
      ...(r.unlisted && { description: NOT_LISTED }),
      line: r.line.toString(),
      station: r.station ? r.station.toString() : null,
      // The shift stored when it was reported; worked out from the hour for older issues
      shift: r.shiftKey || getShiftKeyForHour(r.hour),
      // The crew the patterns said was on, where they named one
      crewId: r.crew?.item ? r.crew.item.toString() : null,
      crewName: r.crew?.name || null,
      respondMin,
      fixMin,
      waitMin,
      fixFromReport: fixMin !== null && !r.inProgressAt
    };
  });
}

/**
 * Did each fix hold? A fix counts against its root cause when the same problem is back on the
 * same line within the plant's days (the rule cameBackDays) and is fixed with the same root
 * cause again (a return with another cause is another story, not this fix
 * failing). The past fixes on the resolve form count the same way (pastFixesService). A cause
 * can be fixed correctly every time and still come back; the count of fixes alone hides that.
 * A fix is old enough to judge once those days have passed since it: one from this morning has
 * not held yet, it has only not come back yet.
 * @param {Object[]} rows - from loadRows
 * @returns {Promise<{ returned: Set<string>, oldEnough: Set<string> }>} the ids of the fixed
 *   issues whose problem came back, and of those fixed long enough ago to judge
 */
async function howFixesHeld(rows) {
  const CAME_BACK_MS = await require('./pastFixesService').cameBackMs();
  const fixed = rows.filter(r => r.status === ISSUE_STATUS.RESOLVED && r.resolvedAt && r.rootCause);
  if (!fixed.length) return { returned: new Set(), oldEnough: new Set() };
  const times = fixed.map(r => r.resolvedAt.getTime());
  const reports = await Issue.find({
    line: { $in: [...new Set(fixed.map(r => r.line))].map(id => new mongoose.Types.ObjectId(id)) },
    createdAt: { $gt: new Date(Math.min(...times)), $lte: new Date(Math.max(...times) + CAME_BACK_MS) },
    // A problem seen again during a trial run does not count against the fix
    trial: ofTheLine,
    isProblem: problems,
    'resolution.rootCause': { $in: [...new Set(fixed.map(r => r.rootCause))] }
  }).select('line problem description createdAt resolution.rootCause').lean();
  const reportTimes = groupBy(reports, r => `${r.line}|${problemKey(r)}|${r.resolution.rootCause}`);
  const cameBack = (row) => {
    const at = row.resolvedAt.getTime();
    return (reportTimes.get(`${row.line}|${problemKey(row)}|${row.rootCause}`) || [])
      .some(r => r.createdAt.getTime() > at && r.createdAt.getTime() <= at + CAME_BACK_MS);
  };
  const now = Date.now();
  const ids = list => new Set(list.map(r => String(r._id)));
  return { returned: ids(fixed.filter(cameBack)), oldEnough: ids(fixed.filter(r => r.resolvedAt.getTime() + CAME_BACK_MS <= now)) };
}

async function loadNames(rows) {
  const lineIds = [...new Set(rows.map(r => r.line))];
  const stationIds = [...new Set(rows.map(r => r.station).filter(Boolean))];
  const [lines, stations, rootCauses] = await Promise.all([
    Line.find({ _id: { $in: lineIds } }).select('name names').lean(),
    Asset.find({ _id: { $in: stationIds } }).select('name names').lean(),
    require('./listService').options('root_causes', { all: true })
  ]);
  // Names in other languages ride along for the client; grouping stays by the item
  const other = new Map([
    ...lines.map(m => [m._id.toString(), m.names]),
    ...stations.map(s => [s._id.toString(), s.names]),
    ...rootCauses.map(rc => [`rc:${rc.key}`, rc.names])
  ].filter(([, n]) => n && Object.keys(n).length));
  return {
    line: new Map(lines.map(m => [m._id.toString(), m.name])),
    station: new Map(stations.map(s => [s._id.toString(), s.name])),
    rootCause: new Map(rootCauses.map(rc => [rc.key, rc.label])),
    names: id => other.get(id)
  };
}

// ==================== SUMMARY ====================

/**
 * Issue analytics for a date range and optional filters.
 * @param {Object} filters
 * @param {string|Date} [filters.startDate] - default 28 days before endDate
 * @param {string|Date} [filters.endDate]   - default now
 * @param {string} [filters.lineId]
 * @param {string} [filters.stationId]
 * @param {string} [filters.shift] - a shift's key (one the plant has, or had)
 * @throws {RangeError} for a bad date range
 */
/**
 * The calls of the period that are not problems, by kind: how many, how many are still
 * open, and the middle time from sent to closed. A kind is taken by its id, named as its
 * newest call names it.
 */
async function otherCallsByKind({ start, end, lineId, stationId, shift }) {
  const match = { createdAt: { $gte: start, $lt: end }, line: { $ne: null }, isProblem: false, trial: ofTheLine };
  if (lineId) match.line = new mongoose.Types.ObjectId(lineId);
  if (stationId) match.station = new mongoose.Types.ObjectId(stationId);
  if (shift) match.shiftKey = shift;
  const calls = await Issue.find(match).select('kind status createdAt resolvedAt').sort({ createdAt: 1 }).lean();
  const byKind = groupBy(calls, call => String(call.kind?.id || ''));
  return [...byKind.values()].map((list) => {
    const newest = list[list.length - 1].kind || {};
    const minutes = list.filter(call => call.resolvedAt && !newest.countedOnly).map(call => (call.resolvedAt - call.createdAt) / 60000).sort((a, b) => a - b);
    const middle = minutes.length ? minutes[Math.floor((minutes.length - 1) / 2)] : null;
    return {
      kind: newest.id || null,
      name: newest.name || '',
      names: newest.names,
      icon: newest.icon,
      countedOnly: newest.countedOnly === true,
      count: list.length,
      open: list.filter(call => call.status !== ISSUE_STATUS.RESOLVED).length,
      medianMinutesToClose: middle === null ? null : Math.round(middle * 10) / 10
    };
  }).sort((a, b) => b.count - a.count);
}

async function getIssueAnalytics({ startDate, endDate, lineId, stationId, shift, runs } = {}) {
  const { start, end } = resolveRange(startDate, endDate);
  const allRows = await loadRows({ start, end, lineId, stationId, runs });
  const rows = shift ? allRows.filter(r => r.shift === shift) : allRows;
  // How many issues the trial runs of the period had: the ones these numbers leave out
  const trialRows = runs === TRIAL_RUNS ? allRows : await loadRows({ start, end, lineId, stationId, runs: TRIAL_RUNS });
  const trialIssues = (shift ? trialRows.filter(r => r.shift === shift) : trialRows).length;
  const otherCalls = await otherCallsByKind({ start, end, lineId, stationId, shift });
  const names = await loadNames(rows);
  const total = rows.length;

  const respond = respondMinutes(rows);
  const fix = fixMinutes(rows);

  // By the problem's id: a renamed problem stays one bar, and a deleted
  // name used again is a separate one. Issues from before ids group by their name.
  const byProblem = pareto(
    [...groupBy(rows, problemKey)].map(([key, group]) => ({ key, label: group[0].description, count: group.length, fix: fixMinutes(group) })),
    total
  );

  // A fix whose cause is "not known yet" is counted apart: it is not a cause, and charting
  // it as one would put the plant's biggest blind spot at the top of its causes
  const { NOT_KNOWN_CAUSE } = require('./listService');
  const notKnownRows = rows.filter(r => r.rootCause === NOT_KNOWN_CAUSE);
  const notKnownYet = { count: notKnownRows.length, fix: fixMinutes(notKnownRows) };
  const resolvedRows = rows.filter(r => r.rootCause && r.rootCause !== NOT_KNOWN_CAUSE);
  const { returned, oldEnough } = await howFixesHeld(resolvedRows);
  const cameBack = r => returned.has(String(r._id));
  // The share that held, of the fixes old enough to judge; null while none is. The newer ones
  // are left out whole, even those already back: what is known of them so early is only which
  // ones failed.
  const judged = resolvedRows.filter(r => oldEnough.has(String(r._id)));
  const held = {
    pct: judged.length ? Math.round((judged.filter(r => !cameBack(r)).length / judged.length) * 1000) / 10 : null,
    judged: judged.length,
    newer: resolvedRows.length - judged.length
  };
  const byRootCause = pareto(
    [...groupBy(resolvedRows, r => r.rootCause)].map(([key, group]) => ({
      key, label: names.rootCause.get(key) || key, names: names.names(`rc:${key}`), count: group.length, fix: fixMinutes(group),
      // Did it hold? Of these fixes, how many had the same problem back on the same line within a week
      cameBackWithinWeek: group.filter(cameBack).length,
      // Not back, and too new to say it held
      tooNewToJudge: group.filter(r => !cameBack(r) && !oldEnough.has(String(r._id))).length
    })),
    resolvedRows.length
  );

  const byLine = pareto(
    [...groupBy(rows, r => r.line)].map(([id, group]) => ({
      id,
      label: names.line.get(id) || 'Unknown',
      names: names.names(id),
      count: group.length,
      fix: fixMinutes(group),
      stations: pareto(
        [...groupBy(group, r => r.station || 'none')].map(([stationKey, stationGroup]) => ({
          id: stationKey === 'none' ? null : stationKey,
          label: stationKey === 'none' ? null : (names.station.get(stationKey) || 'Unknown'),
          names: stationKey === 'none' ? undefined : names.names(stationKey),
          count: stationGroup.length,
          fix: fixMinutes(stationGroup)
        })),
        group.length
      )
    })),
    total
  );

  // Waiting for parts: how many issues waited and for how long, by line and by problem
  const waited = rows.filter(r => r.waitMin > 0);
  const waitTotals = group => ({ issues: group.length, minutes: Math.round(group.reduce((sum, r) => sum + r.waitMin, 0)) });
  const byWait = (a, b) => b.minutes - a.minutes || b.issues - a.issues;
  const partsWait = {
    ...waitTotals(waited),
    byLine: [...groupBy(waited, r => r.line)].map(([id, group]) => ({
      id, label: names.line.get(id) || 'Unknown', names: names.names(id), ...waitTotals(group)
    })).sort(byWait),
    byProblem: [...groupBy(waited, problemKey)].map(([key, group]) => ({ key, label: group[0].description, ...waitTotals(group) })).sort(byWait),
    // By the plant's kind of wait: { key, issues, minutes } (the client names each from the list)
    byKind: [...new Set(waited.flatMap(r => Object.keys(r.waitByKind || {})))].map(key => {
      const group = waited.filter(r => (r.waitByKind[key] || 0) > 0);
      return { key, issues: group.length, minutes: Math.round(group.reduce((sum, r) => sum + r.waitByKind[key], 0)) };
    }).sort(byWait)
  };

  const shiftGroups = groupBy(rows, r => r.shift);
  const shiftTotals = group => ({ count: group.length, respond: respondMinutes(group), fix: fixMinutes(group) });
  const byShift = [
    ...SHIFT_KEYS.map(key => ({ key, label: SHIFTS[key].name, hours: SHIFTS[key].hours, ...shiftTotals(shiftGroups.get(key) || []) })),
    // A shift the plant has since removed keeps its issues, under the name it had then
    ...[...shiftGroups].filter(([key]) => key && !SHIFTS[key])
      .map(([key, group]) => ({ key, label: group.find(r => r.shiftName)?.shiftName || key, hours: '', removed: true, ...shiftTotals(group) }))
  ];

  // By crew, for a plant that has crews: each crew under its name today (a crew since removed,
  // under the name it had). An issue with no crew stamped is in none of them.
  const crewNow = new Map((await require('./crewService').list()).map(crew => [String(crew._id), crew]));
  const crewGroups = groupBy(rows.filter(r => r.crewId), r => r.crewId);
  const byCrew = [
    ...[...crewNow].map(([key, crew]) => ({ key, label: crew.name, names: crew.names, ...shiftTotals(crewGroups.get(key) || []) })),
    ...[...crewGroups].filter(([key]) => !crewNow.has(key)).map(([key, group]) => ({ key, label: group[0].crewName || key, removed: true, ...shiftTotals(group) }))
  ];

  // Weekday (1 = Monday) x hour (0-23), facility time
  const heatmap = [...groupBy(rows, r => `${r.weekday}-${r.hour}`)].map(([key, group]) => {
    const [weekday, hour] = key.split('-').map(Number);
    return { weekday, hour, count: group.length };
  });

  const trend = [...groupBy(rows, r => r.week)]
    .map(([week, group]) => ({ week, count: group.length, fix: fixMinutes(group) }))
    .sort((a, b) => a.week.localeCompare(b.week));

  const top = [...groupBy(rows, r => `${r.line}|${problemKey(r)}`)]
    .map(([, group]) => ({
      problem: group[0].description,
      lineId: group[0].line,
      line: names.line.get(group[0].line) || 'Unknown',
      lineNames: names.names(group[0].line),
      count: group.length,
      fix: fixMinutes(group),
      lastSeen: group.reduce((latest, r) => (r.createdAt > latest ? r.createdAt : latest), group[0].createdAt)
    }))
    .sort((a, b) => b.count - a.count || b.lastSeen - a.lastSeen)
    .slice(0, ANALYTICS_TOP_N);

  return {
    range: { start, end, timezone: getFacilityTimezone() },
    filters: { lineId: lineId || null, stationId: stationId || null, shift: shift || null, runs: runs === TRIAL_RUNS ? TRIAL_RUNS : null },
    summary: {
      issues: total,
      open: rows.filter(r => r.status !== ISSUE_STATUS.RESOLVED).length,
      resolved: rows.filter(r => r.status === ISSUE_STATUS.RESOLVED).length,
      // Reported again by someone while it was still open (a report added to it): not a problem
      // coming back after its fix, which is "Did it hold?" (howFixesHeld)
      repeatPct: total ? Math.round((rows.filter(r => r.isRepeat).length / total) * 1000) / 10 : 0,
      // The plant's days within which a return counts against a fix (the rule cameBackDays)
      cameBackDays: await require('./ruleService').get('cameBackDays'),
      // The fixes that held, of those old enough to judge: { pct, judged, newer }. The plant's
      // numbers show the same share
      held,
      respond,
      fix,
      // The time to fix of the period added up, in minutes (entered by people: not measured stops)
      fixTotalMin: Math.round(rows.reduce((sum, r) => sum + (r.fixMin || 0), 0)),
      fixFromReportCount: rows.filter(r => r.fixFromReport).length,
      untimedCount: rows.filter(r => r.wasDeferred || r.isMonitoring).length,
      // Reported during trial runs in the period: counted apart (not in `issues` unless asked for)
      trialIssues,
      // The calls that are not problems, by kind: counted apart
      otherCalls
    },
    byProblem,
    byRootCause,
    notKnownYet,
    byLine,
    partsWait,
    byShift,
    byCrew,
    heatmap,
    trend,
    top
  };
}

// ==================== THE ISSUES BEHIND A BAR ====================

// The issues behind one Pareto bar, newest first, at most this many
const LIST_LIMIT = 100;

/**
 * The issues behind one bar of the Pareto chart: the same filters
 * and rows as getIssueAnalytics, then one problem or one root cause, with when, where, who
 * fixed it, the root cause, the actions and the details.
 * @param {Object} filters - as getIssueAnalytics, plus problem or rootCause (a key)
 * @returns {Promise<{ total: number, issues: Object[] }>} total counts every match; issues
 *   lists the newest LIST_LIMIT
 */
async function getIssueList({ startDate, endDate, lineId, stationId, shift, runs, problem, problemId, rootCause } = {}) {
  const { start, end } = resolveRange(startDate, endDate);
  const rows = (await loadRows({ start, end, lineId, stationId, runs }))
    .filter(r => (!shift || r.shift === shift)
      && (problemId === undefined || problemKey(r) === problemId)
      && (problem === undefined || r.description === problem)
      && (rootCause === undefined || r.rootCause === rootCause));
  const ids = rows.sort((a, b) => b.createdAt - a.createdAt).slice(0, LIST_LIMIT).map(r => r._id);

  const issues = await Issue.find({ _id: { $in: ids } })
    .select('description status createdAt resolvedAt line station resolvedBy resolution')
    .populate('line', 'name names')
    .populate('station', 'name names')
    .populate('resolvedBy', 'name')
    .sort({ createdAt: -1 })
    .lean();
  const { resolutionLabels } = require('./pastFixesService');
  const label = await resolutionLabels(
    issues.map(i => i.resolution?.rootCause),
    issues.flatMap(i => i.resolution?.actionsTaken || [])
  );

  return {
    total: rows.length,
    issues: issues.map(i => ({
      _id: i._id,
      description: i.description,
      status: i.status,
      createdAt: i.createdAt,
      resolvedAt: i.resolvedAt || null,
      line: i.line ? { _id: i.line._id, name: i.line.name, names: i.line.names } : null,
      station: i.station?.name || null,
      stationNames: i.station?.names,
      fixedBy: (i.resolvedBy || []).map(u => u.name),
      rootCause: i.resolution?.rootCause ? label.rootCause(i.resolution.rootCause) : null,
      rootCauseNames: i.resolution?.rootCause ? label.rootCauseNames(i.resolution.rootCause) : undefined,
      actions: (i.resolution?.actionsTaken || []).map(label.action),
      actionNames: (i.resolution?.actionsTaken || []).map(label.actionNames),
      details: i.resolution?.additionalComments || ''
    }))
  };
}

// ==================== WHO CAN FIX WHAT ====================

// A line and problem shows once it was fixed this often in the period...
const KNOWLEDGE_MIN_FIXES = 3;
// ...and is marked when one person did at least this share of those fixes
const KNOWLEDGE_ONE_PERSON_SHARE = 0.8;
// A trade's time to fix is shown only where the trade has at least this many people, so a
// trade's hours never stand for one or two people's
const TRADE_MIN_PEOPLE = 3;

/**
 * Where the team's time went, by trade: for each of the plant's trades with at least
 * TRADE_MIN_PEOPLE people, the fixes in the period that someone of that trade made (or helped
 * with) and their time to fix added up, with the median. Never by person. A fix by people of
 * two trades counts in each; a fix by nobody with a trade, or whose time is not counted
 * (deferred, monitored), counts in none, and the fixes left out of every trade are said.
 * @param {Object[]} rows - from loadRows, the resolved ones
 * @param {Map<string, Object[]>} fixersOf - each issue's fixers, with their trades
 */
async function timeByTrade(rows, fixersOf) {
  const Trade = require('../models/Trade');
  const User = require('../models/User');
  const [trades, people] = await Promise.all([
    Trade.find({ deletedAt: null }).select('name names order').sort({ order: 1, name: 1 }).lean(),
    User.aggregate([{ $match: { trades: { $exists: true, $ne: [] }, deletedAt: null } }, { $unwind: '$trades' }, { $group: { _id: '$trades', count: { $sum: 1 } } }])
  ]);
  const peopleIn = new Map(people.map(entry => [String(entry._id), entry.count]));
  const shown = trades.filter(trade => (peopleIn.get(String(trade._id)) || 0) >= TRADE_MIN_PEOPLE);
  const minutes = new Map(shown.map(trade => [String(trade._id), []]));
  let leftOut = 0;
  rows.forEach((r) => {
    if (r.fixMin === null) return;
    const ofTrades = new Set((fixersOf.get(String(r._id)) || []).flatMap(person => (person.trades || []).map(String)).filter(id => minutes.has(id)));
    if (!ofTrades.size) leftOut += 1;
    ofTrades.forEach(id => minutes.get(id).push(r.fixMin));
  });
  return {
    minPeople: TRADE_MIN_PEOPLE,
    leftOut,
    rows: shown.map((trade) => {
      const times = minutes.get(String(trade._id));
      return {
        tradeId: trade._id,
        trade: trade.name,
        names: trade.names,
        people: peopleIn.get(String(trade._id)),
        fixes: times.length,
        hours: Math.round((times.reduce((sum, value) => sum + value, 0) / 60) * 10) / 10,
        medianMinutes: timeStats(times).median
      };
    })
  };
}

/**
 * "Who can fix what": each line and problem fixed at least KNOWLEDGE_MIN_FIXES times in the
 * period, with the people who fixed it. Where one person did most of the fixes, the row is
 * marked: when they are off, that fix takes hours. It is a list of gaps in cover, not a
 * ranking of people: a person's fixes are counted per row only, never added up. With it, the
 * time to fix by trade (timeByTrade), never by person.
 * @param {Object} filters - as getIssueAnalytics
 * @returns {Promise<{ range, minFixes, share, rows: Object[], trades }>} marked rows first, then by fixes
 */
async function getKnowledgeReport({ startDate, endDate, lineId, stationId, shift, runs } = {}) {
  const { start, end } = resolveRange(startDate, endDate);
  const rows = (await loadRows({ start, end, lineId, stationId, runs }))
    .filter(r => (!shift || r.shift === shift) && r.status === ISSUE_STATUS.RESOLVED);
  const [fixed, names] = await Promise.all([
    Issue.find({ _id: { $in: rows.map(r => r._id) } }).select('resolvedBy').populate('resolvedBy', 'name trades').lean(),
    loadNames(rows)
  ]);
  const fixersOf = new Map(fixed.map(i => [String(i._id), (i.resolvedBy || []).filter(Boolean)]));

  const groups = [...groupBy(rows, r => `${r.line}|${problemKey(r)}`)].map(([, group]) => {
    const people = new Map();
    group.forEach(r => (fixersOf.get(String(r._id)) || []).forEach((person) => {
      const entry = people.get(String(person._id)) || { name: person.name, fixes: 0 };
      entry.fixes += 1;
      people.set(String(person._id), entry);
    }));
    const list = [...people.values()].sort((a, b) => b.fixes - a.fixes || a.name.localeCompare(b.name));
    return {
      lineId: group[0].line,
      line: names.line.get(group[0].line) || 'Unknown',
      lineNames: names.names(group[0].line),
      problem: group[0].description,
      problemKey: problemKey(group[0]),
      fixes: group.length,
      people: list,
      onePerson: Boolean(list[0] && list[0].fixes / group.length >= KNOWLEDGE_ONE_PERSON_SHARE),
      lastFixed: group.reduce((latest, r) => (r.resolvedAt > latest ? r.resolvedAt : latest), group[0].resolvedAt)
    };
  }).filter(g => g.fixes >= KNOWLEDGE_MIN_FIXES && g.people.length > 0);

  return {
    range: { start, end, timezone: getFacilityTimezone() },
    minFixes: KNOWLEDGE_MIN_FIXES,
    share: KNOWLEDGE_ONE_PERSON_SHARE,
    rows: groups.sort((a, b) => Number(b.onePerson) - Number(a.onePerson) || b.fixes - a.fixes || a.problem.localeCompare(b.problem)),
    trades: await timeByTrade(rows, fixersOf)
  };
}

module.exports = {
  getIssueAnalytics,
  getIssueList,
  getKnowledgeReport,
  resolveRange,
  // Exported for tests
  percentile,
  pareto,
  DEFAULT_RANGE_DAYS,
  MAX_RANGE_DAYS
};
