// server/services/changeoverTimesService.js
// Changeover time per week, by tooling change. One place for the Changeover Dashboard
// chart (GET /api/changeovers/analytics/times) and Merlin's changeover statistics.
// Groups completed changeovers by "from -> to" tooling (e.g. "PB Die -> Choc Chip Die")
// and plant-time week, with the median and count, most frequent types first.

const ChangeoverExecution = require('../models/ChangeoverExecution');
const { CHANGEOVER_STATUS } = require('../constants/statusEnums');
const { getFacilityTimezone, weekStartName } = require('../config/timezone.config');
const { percentile } = require('./issueAnalyticsService');

const joinToolings = field => ({
  $reduce: { input: field, initialValue: '', in: { $concat: ['$$value', { $cond: [{ $eq: ['$$value', ''] }, '', ' + '] }, '$$this'] } }
});

/**
 * @param {Object} options
 * @param {number} [options.days=90] - how far back
 * @param {Array} [options.lineIds] - only these lines (ObjectIds)
 * @param {number} [options.top=5] - how many changeover types
 */
async function getChangeoverTimes({ days = 90, lineIds, top = 5 } = {}) {
  const fromDate = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
  const timezone = getFacilityTimezone();
  const match = {
    status: CHANGEOVER_STATUS.COMPLETED,
    actualStart: { $exists: true },
    actualCompletion: { $gte: fromDate }
  };
  if (lineIds?.length) match.lineId = { $in: lineIds };

  const rows = await ChangeoverExecution.aggregate([
    { $match: match },
    {
      $project: {
        // A changeover that names no tooling (a wash-down) is known by its kind
        type: { $cond: [{ $eq: [{ $size: { $ifNull: ['$toToolings', []] } }, 0] }, { $ifNull: ['$kind.name', 'Changeover'] }, {
          $concat: [
            // A changeover keeps its toolings with their names as they were ({ tooling, name })
            { $cond: [{ $gt: [{ $size: { $ifNull: ['$fromToolings', []] } }, 0] }, joinToolings('$fromToolings.name'), 'New Setup'] },
            ' → ',
            joinToolings('$toToolings.name')
          ]
        }] },
        minutes: { $divide: [{ $subtract: ['$actualCompletion', '$actualStart'] }, 60000] },
        week: {
          $dateToString: {
            format: '%Y-%m-%d',
            timezone,
            date: { $dateTrunc: { date: '$actualStart', unit: 'week', startOfWeek: weekStartName(), timezone } }
          }
        }
      }
    }
  ]);

  // type -> week -> minutes[]
  const byType = new Map();
  rows.forEach((r) => {
    if (!byType.has(r.type)) byType.set(r.type, new Map());
    const weeks = byType.get(r.type);
    if (!weeks.has(r.week)) weeks.set(r.week, []);
    weeks.get(r.week).push(r.minutes);
  });

  const round = v => (v === null ? null : Math.round(v));
  const types = [...byType]
    .map(([type, weeks]) => {
      const all = [...weeks.values()].flat().sort((a, b) => a - b);
      return {
        type,
        count: all.length,
        medianMin: round(percentile(all, 0.5)),
        weeks: [...weeks]
          .map(([week, mins]) => ({ week, count: mins.length, medianMin: round(percentile([...mins].sort((a, b) => a - b), 0.5)) }))
          .sort((a, b) => a.week.localeCompare(b.week))
      };
    })
    .sort((a, b) => b.count - a.count)
    .slice(0, top);

  return { types, period: { days, fromDate } };
}

/**
 * The median time of every changeover completed in the last so-many days, in minutes, and
 * how many there were: { medianMin, count } (medianMin null when there were none).
 */
async function medianMinutes({ days = 28, from, to, lineId } = {}) {
  // (the last so-many days, or between two moments; every line, or one)
  const within = from && to ? { $gte: from, $lt: to } : { $gte: new Date(Date.now() - days * 24 * 60 * 60 * 1000) };
  const done = await ChangeoverExecution.find({
    status: CHANGEOVER_STATUS.COMPLETED, actualStart: { $exists: true }, actualCompletion: within, ...(lineId && { lineId })
  }).select('actualStart actualCompletion').lean();
  const minutes = done.map(one => (one.actualCompletion - one.actualStart) / 60000).sort((a, b) => a - b);
  const median = percentile(minutes, 0.5);
  return { medianMin: median === null ? null : Math.round(median), count: minutes.length };
}

module.exports = { getChangeoverTimes, medianMinutes };
