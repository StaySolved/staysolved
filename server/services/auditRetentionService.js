// services/auditRetentionService.js
// The audit log keeps an entry as long as the plant says (the rule auditLogYears; 0, the
// default, keeps every entry). Run once a day by the scheduler. What it removed is itself
// an entry in the log, so a gap in the log always says why it is there.

const AuditLog = require('../models/AuditLog');
const ruleService = require('./ruleService');
const { auditLogSystem } = require('../utils/auditLogger');
const { logger } = require('../utils/errorHandler');

/** The day before which entries go, for a number of years before `now`; null for "forever" */
function cutoffFor(years, now = new Date()) {
  if (!years) return null;
  const cutoff = new Date(now);
  cutoff.setFullYear(cutoff.getFullYear() - years);
  return cutoff;
}

/** Remove the entries older than the plant keeps: { years, cutoff, removed } */
async function sweep(now = new Date()) {
  const years = await ruleService.get('auditLogYears');
  const cutoff = cutoffFor(years, now);
  if (!cutoff) return { years, cutoff: null, removed: 0 };
  const removed = await AuditLog.dropOlderThan(cutoff);
  if (removed) {
    logger.info('Audit log entries past the plant\'s years removed', { years, cutoff, removed });
    auditLogSystem({
      action: 'DELETE', category: 'system', entityType: 'AuditLog', entityName: 'Audit log',
      after: { removed, before: cutoff.toISOString(), years },
      reason: `Kept for ${years} year${years === 1 ? '' : 's'} (Plant Settings > Rules)`
    });
  }
  return { years, cutoff, removed };
}

module.exports = { sweep, cutoffFor };
