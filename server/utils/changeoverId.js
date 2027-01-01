// server/utils/changeoverId.js
// Changeover IDs people can read and that are safe in a web address:
// CHG-<date in plant time>-<line name>, e.g. CHG-20261115-LINE-2.
// A second changeover on the same line and day gets -2, then -3 and so on.
// An ID is only ever looked up whole: nothing reads the date or the line back out of it.

const moment = require('moment-timezone');
const { getFacilityTimezone } = require('../config/timezone.config');

/** The line name in capitals, with anything other than letters and digits as single dashes. */
const idPart = name => String(name || '').toUpperCase().replace(/[^A-Z0-9]+/g, '-').replace(/^-|-$/g, '') || 'LINE';

/**
 * The first free ID for a changeover. isTaken(id) says whether an ID is used already;
 * it can be async (a database lookup) or not (a Set while building many at once).
 */
async function nextChangeoverId(scheduledStart, lineName, isTaken) {
  const base = `CHG-${moment.tz(scheduledStart, getFacilityTimezone()).format('YYYYMMDD')}-${idPart(lineName)}`;
  let id = base;
  for (let n = 2; await isTaken(id); n++) id = `${base}-${n}`;
  return id;
}

module.exports = { nextChangeoverId };
