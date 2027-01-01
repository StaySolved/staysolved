// config/numbers.js
// The plant's numbers, declared once (services/numberService.js works each one out from the
// service that owns it; Operations > The plant's numbers shows them, each with the target the
// plant sets). `better` says which way is good. `now` is a count of what stands at this
// moment; the others are over the period looked at. `module`: only while that module is on.
// Issue times are entered by people: nothing here is called downtime.

module.exports = {
  callsPerDay: { says: 'Problems reported a day', unit: 'count', better: 'lower' },
  respondMedian: { says: 'Median time to respond', unit: 'minutes', better: 'lower' },
  fixMedian: { says: 'Median time to fix', unit: 'minutes', better: 'lower' },
  repeatPct: { says: 'Problems reported again while open', unit: 'percent', better: 'lower' },
  // (the fixes made so lately that they could still come back are left out: services/issueAnalyticsService.js)
  heldPct: { says: 'Fixes that held, of those old enough to judge', unit: 'percent', better: 'higher' },
  openCalls: { says: 'Problems open now', unit: 'count', better: 'lower', now: true },
  tempFixes: { says: 'Temporary fixes in place', unit: 'count', better: 'lower', now: true },
  actionsLate: { says: 'Actions past their day', unit: 'count', better: 'lower', now: true },
  holdsOpen: { says: 'Holds waiting for a decision', unit: 'count', better: 'lower', now: true, module: 'quality' },
  pmOnTime: { says: 'PM checks done in their period', unit: 'percent', better: 'higher', module: 'pm' },
  changeoverMedian: { says: 'Median changeover', unit: 'minutes', better: 'lower', module: 'changeovers' },
  auditScore: { says: 'Audit score, the latest of each area', unit: 'percent', better: 'higher', module: 'sixs' }
};
