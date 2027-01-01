// services/lineYearService.js
// Twelve months of one line on one page. Month
// by month, in the plant's own months: problems reported and how many were repeats, the
// time to fix added up and its median, the time to respond, and, while their module is on,
// holds opened, changeovers and checks. Each number is asked of the service that owns it.
// The times are entered by people as they work an issue: nothing here is a measured stop.

const moment = require('moment-timezone');
const Line = require('../models/Line');
const { APIError } = require('../utils/APIError');
const { getFacilityTimezone } = require('../config/timezone.config');
const { isModuleOn } = require('./plantSettingsService');

const MONTHS = 12;

/**
 * @param {string} lineId
 * @returns {Promise<{ line: { _id, name, names }, months: object[], total: object }>} months oldest
 *   first: { month: "2026-11", issues, repeats, fixHours, fixMedian, respondMedian, holds?,
 *   changeovers?, changeoverMedian?, checksOnTime?, checksLate?, checksMissed? }
 */
async function year(lineId) {
  const line = /^[a-f0-9]{24}$/i.test(String(lineId || '')) && await Line.findById(lineId).select('name names').lean();
  if (!line) throw APIError.notFound('That line was not found');
  const [quality, changeovers] = await Promise.all([isModuleOn('quality'), isModuleOn('changeovers')]);
  const { getIssueAnalytics } = require('./issueAnalyticsService');
  const first = moment.tz(getFacilityTimezone()).startOf('month').subtract(MONTHS - 1, 'months');
  const now = new Date();

  const months = [];
  for (let n = 0; n < MONTHS; n++) {
    const from = first.clone().add(n, 'months');
    const start = from.toDate();
    // (this month ends now)
    const end = new Date(Math.min(from.clone().add(1, 'month').valueOf(), now.getTime()));
    const [{ summary }, holds, changes, checks] = await Promise.all([
      getIssueAnalytics({ startDate: start, endDate: end, lineId: String(line._id) }),
      quality ? require('../models/Hold').countDocuments({ line: line._id, createdAt: { $gte: start, $lt: end }, productOnHold: 'yes' }) : null,
      changeovers ? require('./changeoverTimesService').medianMinutes({ from: start, to: end, lineId: line._id }) : null,
      require('./checkService').countsAt(line._id, start, end)
    ]);
    months.push({
      month: from.format('YYYY-MM'),
      issues: summary.issues,
      repeats: Math.round((summary.repeatPct / 100) * summary.issues),
      fixHours: Math.round((summary.fixTotalMin / 60) * 10) / 10,
      fixMedian: summary.fix.median,
      respondMedian: summary.respond.median,
      ...(quality && { holds }),
      ...(changeovers && { changeovers: changes.count, changeoverMedian: changes.medianMin }),
      checksOnTime: checks.onTime, checksLate: checks.late, checksMissed: checks.missed
    });
  }
  const sum = key => months.reduce((all, month) => all + (month[key] || 0), 0);
  const total = {
    issues: sum('issues'), repeats: sum('repeats'), fixHours: Math.round(sum('fixHours') * 10) / 10,
    ...(quality && { holds: sum('holds') }), ...(changeovers && { changeovers: sum('changeovers') }),
    checksOnTime: sum('checksOnTime'), checksLate: sum('checksLate'), checksMissed: sum('checksMissed')
  };
  return { line: { _id: line._id, name: line.name, names: line.names }, months, total };
}

module.exports = { year };
