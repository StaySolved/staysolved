// services/calendarService.js
// What the plant's calendar says (models/CalendarEntry.js): which holidays and shutdowns
// close a day, and for whom. One place answers it; the crews' patterns ask here before
// they say a crew is on (services/crewService.js).

const CalendarEntry = require('../models/CalendarEntry');
const Crew = require('../models/Crew');
const Asset = require('../models/Asset');
const { APIError } = require('../utils/APIError');
const { ASSET_ROLE, CALENDAR_KIND } = require('../constants/statusEnums');
const { daysBetween } = require('../config/timezone.config');

const DAY = /^\d{4}-\d{2}-\d{2}$/;
/** A real calendar day as YYYY-MM-DD (Feb 31 is none: JavaScript would read it as March 3) */
function isDay(value) {
  if (typeof value !== 'string' || !DAY.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}
const ids = list => (list || []).map(String);

/** Whether an entry closes a calendar day (whoever it is for) */
function covers(entry, day) {
  if (entry.everyYear) return day >= entry.from && day.slice(5) === entry.from.slice(5);
  return entry.from <= day && day <= entry.to;
}

/**
 * Whether an entry is for someone: an entry that names no crews and no areas is for the
 * whole plant; else it is for the crews and the areas it names.
 * @param {object} entry
 * @param {{ crew?: string|object, areas?: Array<string|object> }} [who]
 */
function isFor(entry, { crew = null, areas = [] } = {}) {
  if (!entry.crews?.length && !entry.areas?.length) return true;
  return (Boolean(crew) && ids(entry.crews).includes(String(crew))) || ids(areas).some(area => ids(entry.areas).includes(area));
}

/** Every entry that closes a day, for anyone */
async function entriesOn(day) {
  const entries = await CalendarEntry.find({ $or: [{ from: { $lte: day }, to: { $gte: day } }, { everyYear: true, from: { $lte: day } }] })
    .select('name names kind from to everyYear crews areas').lean();
  return entries.filter(entry => covers(entry, day));
}

/**
 * The entries that close a day for someone: a crew, some areas, or (with nobody said)
 * the whole plant only.
 * @returns {Promise<object[]>} none: the day is open for them
 */
async function closedFor(day, who = {}) {
  return (await entriesOn(day)).filter(entry => isFor(entry, who));
}

/**
 * The calendar between two days, in date order: each entry with the days of it that fall
 * in the range (an entry that comes back every year, once for each year).
 * @param {string} from - YYYY-MM-DD
 * @param {string} to - YYYY-MM-DD
 */
async function between(from, to) {
  const entries = await CalendarEntry.find({ $or: [{ from: { $lte: to }, to: { $gte: from } }, { everyYear: true, from: { $lte: to } }] })
    .populate('crews', 'name names').populate('areas', 'name names').lean();
  const rows = [];
  for (const entry of entries) {
    if (!entry.everyYear) {
      rows.push({ ...entry, starts: entry.from, ends: entry.to });
      continue;
    }
    for (let year = Number(from.slice(0, 4)); year <= Number(to.slice(0, 4)); year += 1) {
      const day = `${year}${entry.from.slice(4)}`;
      // (Feb 29 in a year that has none is no day)
      if (day >= entry.from && day >= from && day <= to && isDay(day)) {
        rows.push({ ...entry, starts: day, ends: day });
      }
    }
  }
  return rows.sort((a, b) => a.starts.localeCompare(b.starts) || a.name.localeCompare(b.name));
}

/**
 * An entry's fields from a request, checked. Throws in words.
 * @returns {Promise<object>} what to save
 */
async function fieldsFrom(body = {}) {
  const from = body.from;
  const to = body.to || body.from;
  if (!isDay(from) || !isDay(to)) throw APIError.validation('Give the day it starts, and the day it ends when it is more than one day');
  if (to < from) throw APIError.validation('It cannot end before it starts');
  if (daysBetween(from, to) + 1 > CalendarEntry.MAX_DAYS) throw APIError.validation(`An entry can be up to ${CalendarEntry.MAX_DAYS} days long`);
  const everyYear = body.everyYear === true;
  if (everyYear && from !== to) throw APIError.validation('Only a single day can come back every year');
  const kind = body.kind || CALENDAR_KIND.HOLIDAY;
  if (!CALENDAR_KIND.values.includes(kind)) throw APIError.validation('It is a holiday or a shutdown');

  const crews = [...new Set(ids(body.crews))];
  const areas = [...new Set(ids(body.areas))];
  const isId = id => /^[a-f0-9]{24}$/i.test(id);
  if (![...crews, ...areas].every(isId)) throw APIError.validation('Pick the crews and the areas from the plant\'s lists');
  if (crews.length && (await Crew.countDocuments({ _id: { $in: crews } })) !== crews.length) throw APIError.validation('One of those crews is not one of the plant\'s crews');
  if (areas.length && (await Asset.countDocuments({ _id: { $in: areas }, role: ASSET_ROLE.AREA })) !== areas.length) throw APIError.validation('One of those is not one of the plant\'s areas');

  return { kind, from, to, everyYear, crews, areas, note: typeof body.note === 'string' ? body.note.trim() : '' };
}

module.exports = { covers, isFor, entriesOn, closedFor, between, fieldsFrom, isDay };
