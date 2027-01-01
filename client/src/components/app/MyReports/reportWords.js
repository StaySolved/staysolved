// client/src/components/app/MyReports/reportWords.js
// The sentences that tell a person what happened to their report, shared by the strip on
// the board and the "My reports" page.

import i18n from '../../../i18n';
import { localLabel } from '../../../i18n/names';

const MINUTES_IN_HOUR = 60;
const MINUTES_IN_DAY = 1440;

/** "25 minutes", "2 h 5 min", "3 d 4 h" */
export function durationWords(minutes) {
  const total = Math.max(1, Math.round(minutes));
  if (total < MINUTES_IN_HOUR) return i18n.t('issues:myReports.minutes', { count: total });
  if (total < MINUTES_IN_DAY) return i18n.t('issues:myReports.hoursMinutes', { hours: Math.floor(total / MINUTES_IN_HOUR), minutes: total % MINUTES_IN_HOUR });
  return i18n.t('issues:myReports.daysHours', { days: Math.floor(total / MINUTES_IN_DAY), hours: Math.floor((total % MINUTES_IN_DAY) / MINUTES_IN_HOUR) });
}

/**
 * What happened, in one or two sentences.
 * @param {Object} report - one of GET /api/lines/my-reports
 * @param {Function} problemName - useProblemName()
 * @param {string} language - the person's language, for the plant's names
 * @returns {string|null} null while nothing has happened yet
 */
export function outcomeWords(report, problemName, language) {
  const where = { line: localLabel(report.line.name, report.line.names, language), problem: problemName(report.problem) };
  if (report.fixed) {
    const { fixed } = report;
    const cause = fixed.rootCause ? localLabel(fixed.rootCause, fixed.rootCauseNames, language) : null;
    const actions = fixed.actions.map((action, index) => localLabel(action, fixed.actionNames?.[index], language)).join(', ');
    return [
      i18n.t(fixed.by.length ? 'issues:myReports.fixedBy' : 'issues:myReports.fixed', { ...where, names: fixed.by.join(', '), duration: durationWords(fixed.minutes) }),
      cause && i18n.t('issues:myReports.cause', { cause }),
      actions && i18n.t('issues:myReports.done', { actions }),
      fixed.temporary && i18n.t('issues:myReports.temporary')
    ].filter(Boolean).join(' ');
  }
  if (report.setAside) {
    return [
      i18n.t('issues:myReports.setAside', where),
      report.setAside.reason && i18n.t('issues:myReports.reason', { reason: report.setAside.reason }),
      report.setAside.plannedAction && i18n.t('issues:myReports.plan', { plan: report.setAside.plannedAction })
    ].filter(Boolean).join(' ');
  }
  return null;
}
