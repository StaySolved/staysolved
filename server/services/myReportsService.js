// services/myReportsService.js
// What happened to the problems a person reported. Operators stop reporting when nothing
// visibly follows, so the board tells each person how their report ended (who fixed it, in
// how long, the cause and what was done), and "My reports" lists the last week of them.
// A shared tablet account sees that account's reports, which are that line's.

const Issue = require('../models/Issue');
const User = require('../models/User');
const { resolutionLabels } = require('./pastFixesService');
const { ISSUE_STATUS } = require('../constants/statusEnums');

// How far back "My reports" goes
const DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;
const MINUTE_MS = 60 * 1000;
const LIMIT = 100;

const names = people => (people || []).map(p => p?.name).filter(Boolean);
const isOnly = (people, userId) => (people || []).length > 0 && (people || []).every(p => String(p?._id || p) === String(userId));

/**
 * @param {{ id: string }} user - the signed-in person
 * @returns {Promise<{ reports: Object[], unseen: number, days: number }>} newest first. Each
 *   report says where it stands (status), who is on it, how it was fixed or why it was set
 *   aside, and unseen: an outcome by someone else that this person has not been shown yet.
 */
async function myReports(user) {
  const since = new Date(Date.now() - DAYS * DAY_MS);
  const [issues, me] = await Promise.all([
    Issue.find({
      $or: [
        { createdBy: user.id, createdAt: { $gte: since } },
        // Reporting a problem that is already open adds to that issue (a recurrence)
        { recurrences: { $elemMatch: { reportedBy: user.id, reportedAt: { $gte: since } } } }
      ]
    })
      .select('description line station status createdAt createdBy inProgressBy resolvedAt resolvedBy resolution deferral recurrences')
      .populate('line', 'name names')
      .populate('station', 'name names')
      .populate('inProgressBy', 'name')
      .populate('resolvedBy', 'name')
      .populate('deferral.action', 'what due')
      .sort({ createdAt: -1 })
      .limit(LIMIT)
      .lean(),
    User.findById(user.id).select('reportsSeenAt').lean()
  ]);
  const seenAt = me?.reportsSeenAt || null;
  const label = await resolutionLabels(
    issues.map(i => i.resolution?.rootCause),
    issues.flatMap(i => i.resolution?.actionsTaken || [])
  );

  const reports = issues.filter(i => i.line).map((i) => {
    // When this person reported it: the issue itself, or their latest report onto it
    const mine = (i.recurrences || []).filter(r => String(r.reportedBy) === String(user.id)).map(r => r.reportedAt);
    const reportedAt = String(i.createdBy) === String(user.id) ? i.createdAt : new Date(Math.max(...mine.map(d => new Date(d).getTime())));

    const fixed = i.status === ISSUE_STATUS.RESOLVED && i.resolvedAt ? {
      at: i.resolvedAt,
      by: names(i.resolvedBy),
      // From their report to the fix: what the reporter lived with
      minutes: Math.max(0, Math.round((new Date(i.resolvedAt) - new Date(reportedAt)) / MINUTE_MS)),
      rootCause: i.resolution?.rootCause ? label.rootCause(i.resolution.rootCause) : null,
      rootCauseNames: i.resolution?.rootCause ? label.rootCauseNames(i.resolution.rootCause) : undefined,
      actions: (i.resolution?.actionsTaken || []).map(label.action),
      actionNames: (i.resolution?.actionsTaken || []).map(label.actionNames),
      details: i.resolution?.additionalComments || '',
      temporary: Boolean(i.resolution?.temporary?.isTemporary && !i.resolution.temporary.madePermanentAt)
    } : null;
    const setAside = i.status === ISSUE_STATUS.LONG_TERM_ACTION && i.deferral?.deferredAt ? {
      at: i.deferral.deferredAt,
      reason: i.deferral.reasonLabel || null,
      plannedAction: i.deferral.action?.what || '',
      targetDate: i.deferral.action?.due?.date || null
    } : null;
    const outcomeAt = fixed?.at || setAside?.at || null;
    // Someone who fixes or parks their own report doesn't need telling
    const byThemselves = fixed ? isOnly(i.resolvedBy, user.id) : setAside ? String(i.deferral.deferredBy) === String(user.id) : false;

    return {
      _id: i._id,
      line: { _id: i.line._id, name: i.line.name, names: i.line.names },
      station: i.station?.name || null,
      stationNames: i.station?.names,
      problem: i.description,
      reportedAt,
      status: i.status,
      onIt: i.status === ISSUE_STATUS.IN_PROGRESS ? names(i.inProgressBy) : [],
      fixed,
      setAside,
      outcomeAt,
      unseen: Boolean(outcomeAt && !byThemselves && (!seenAt || new Date(outcomeAt) > new Date(seenAt)))
    };
  });

  return { reports, unseen: reports.filter(r => r.unseen).length, days: DAYS };
}

/** The person has been shown their reports' outcomes up to now */
async function markSeen(userId) {
  await User.updateOne({ _id: userId }, { $set: { reportsSeenAt: new Date() } });
}

module.exports = { myReports, markSeen, DAYS };
