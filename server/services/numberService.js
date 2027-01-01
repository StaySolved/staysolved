// services/numberService.js
// One page of the plant's numbers, each with a target the plant sets
// (PlantSettings.targets). Every number is asked of the service that already counts it, so
// it reads the same here as on that service's own page. Nothing here names a person.

const declared = require('../config/numbers');
const PlantSettings = require('../models/PlantSettings');
const plantSettingsService = require('./plantSettingsService');
const { APIError } = require('../utils/APIError');

const DAY_MS = 24 * 3600 * 1000;
const PERIODS = [7, 28, 90];
const round = value => (value === null || value === undefined || Number.isNaN(value) ? null : Math.round(value * 10) / 10);

/** The numbers over a period that come from the issues: for it, and for the period before */
async function fromIssues(start, end) {
  const { getIssueAnalytics } = require('./issueAnalyticsService');
  const { summary } = await getIssueAnalytics({ startDate: start, endDate: end });
  return {
    callsPerDay: round(summary.issues / ((end - start) / DAY_MS)),
    respondMedian: summary.respond.median,
    fixMedian: summary.fix.median,
    repeatPct: summary.issues ? summary.repeatPct : null,
    // (only the fixes old enough to judge: nothing to show while there is none)
    heldPct: summary.held.pct
  };
}

/** What stands at this moment */
async function standingNow(isOn) {
  const Issue = require('../models/Issue');
  const tz = require('../config/timezone.config');
  const [openCalls, tempFixes, actionsLate, holdsOpen] = await Promise.all([
    Issue.countDocuments({ status: { $in: ['open', 'in_progress'] }, isProblem: { $ne: false }, trial: { $ne: true }, deletedAt: null }),
    Issue.temporaryFixesInPlace().countDocuments(),
    require('../models/Action').countDocuments({ state: 'open', 'due.date': { $ne: null, $lt: tz.plantToday() } }),
    isOn.quality ? require('./holdService').summary().then(summary => summary.pendingDisposition) : null
  ]);
  return { openCalls, tempFixes, actionsLate, holdsOpen };
}

/** The numbers of the other modules over a period */
async function fromModules(days, isOn) {
  const checkService = require('./checkService');
  const [pm, changeovers, audits] = await Promise.all([
    isOn.pm ? checkService.trends({ kind: 'pm', weeks: Math.max(1, Math.ceil(days / 7)) }) : null,
    isOn.changeovers ? require('./changeoverTimesService').medianMinutes({ days }) : null,
    isOn.sixs ? checkService.scores({ kind: 'audit' }) : null
  ]);
  const latest = (audits?.plans || []).map(plan => plan.checks[plan.checks.length - 1]?.score).filter(score => score !== undefined && score !== null);
  return {
    pmOnTime: pm && (pm.onTime + pm.late + pm.missed) ? pm.rate : null,
    changeoverMedian: changeovers ? changeovers.medianMin : null,
    auditScore: latest.length ? round(latest.reduce((sum, score) => sum + score, 0) / latest.length) : null
  };
}

/**
 * The plant's numbers over the last so-many days (7, 28 or 90), each with what it was in
 * the period before, the plant's target, and whether it meets it.
 * @returns {Promise<{ days, numbers: [{ key, says, unit, better, now, value, before, target, meets }] }>}
 */
async function numbers({ days = 28 } = {}) {
  const span = PERIODS.includes(Number(days)) ? Number(days) : 28;
  const settings = await plantSettingsService.getSettings();
  const isOn = Object.fromEntries(await Promise.all(['quality', 'pm', 'changeovers', 'sixs'].map(async key => [key, await plantSettingsService.isModuleOn(key)])));
  const end = new Date();
  const start = new Date(end.getTime() - span * DAY_MS);
  const [period, earlier, standing, modules] = await Promise.all([
    fromIssues(start, end), fromIssues(new Date(start.getTime() - span * DAY_MS), start), standingNow(isOn), fromModules(span, isOn)
  ]);
  const value = { ...period, ...standing, ...modules };
  const targets = settings?.targets || {};
  return {
    days: span,
    numbers: Object.entries(declared).filter(([, number]) => !number.module || isOn[number.module]).map(([key, number]) => {
      const target = typeof targets[key] === 'number' ? targets[key] : null;
      const now = value[key] ?? null;
      return {
        key, says: number.says, unit: number.unit, better: number.better, now: number.now === true,
        value: now, before: key in earlier ? earlier[key] : null, target,
        meets: target === null || now === null ? null : (number.better === 'lower' ? now <= target : now >= target)
      };
    })
  };
}

/** Set the targets given: { [key]: a number, or null for none } */
async function setTargets(sent, userId) {
  const $set = { lastModifiedBy: userId };
  const $unset = {};
  for (const [key, value] of Object.entries(sent || {})) {
    const number = declared[key];
    if (!number) throw APIError.validation(`There is no number "${key}"`);
    if (value === null || value === '') { $unset[`targets.${key}`] = ''; continue; }
    const target = Number(value);
    if (!Number.isFinite(target) || target < 0 || target > (number.unit === 'percent' ? 100 : 100000)) {
      throw APIError.validation(`${number.says}: a target is ${number.unit === 'percent' ? 'from 0 to 100' : 'a number from 0'}`);
    }
    $set[`targets.${key}`] = target;
  }
  await PlantSettings.findOneAndUpdate({ _singleton: true }, { $set, ...(Object.keys($unset).length && { $unset }) }, { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true });
  plantSettingsService.clearCache();
}

module.exports = { PERIODS, numbers, setTargets };
