// services/peopleService.js
// What a person has beside their role and their crew or shift: trades, the
// areas and lines they work in, who they report to and who stands in for them. One place
// checks what a request says about them, so the form that adds a person, the form that
// changes one and the file of people agree; and one place answers "who does this person
// report to" and "who reports to this person".
//
// A person reports to a person. Where nobody is set (or that person has left), they report
// to the people in the role above theirs (Role.reportsTo) who share their crew or one of
// their areas. Roles alone never decide it: four supervisors who share a role do not each
// manage every operator.

const Trade = require('../models/Trade');
const Asset = require('../models/Asset');
const User = require('../models/User');
const Role = require('../models/Role');
const { APIError } = require('../utils/APIError');
const { ASSET_ROLE } = require('../constants/statusEnums');
const { plantToday } = require('../config/timezone.config');

const MAX_EACH = 50;
const isId = id => /^[a-f0-9]{24}$/i.test(id);

/** The plant's trades, in its order */
const trades = () => Trade.find({}).select('name names order').sort({ order: 1, name: 1 }).lean();

/** A list of ids from a request: unique, each a real id, not too many. undefined when it is not sent. */
function idList(value, what) {
  if (value === undefined) return undefined;
  if (!Array.isArray(value)) throw APIError.validation(`${what} must be a list`);
  const ids = [...new Set(value.map(String))];
  if (ids.length > MAX_EACH || !ids.every(isId)) throw APIError.validation(`Pick the ${what.toLowerCase()} from the plant's list`);
  return ids;
}

/**
 * A person's trades, areas and lines from a request, checked against the plant's own.
 * Only what the request sends is returned, so a form that changes a name leaves them alone.
 * @param {{ trades?: string[], areas?: string[], lines?: string[] }} body
 * @returns {Promise<{ trades?: string[], areas?: string[], lines?: string[] }>}
 */
async function placeFrom(body = {}) {
  const sent = { trades: idList(body.trades, 'Trades'), areas: idList(body.areas, 'Areas'), lines: idList(body.lines, 'Lines') };
  if (sent.trades?.length && (await Trade.countDocuments({ _id: { $in: sent.trades } })) !== sent.trades.length) {
    throw APIError.validation('One of those trades is not one of the plant\'s trades');
  }
  if (sent.areas?.length && (await Asset.countDocuments({ _id: { $in: sent.areas }, role: ASSET_ROLE.AREA })) !== sent.areas.length) {
    throw APIError.validation('One of those is not one of the plant\'s areas');
  }
  if (sent.lines?.length && (await Asset.countDocuments({ _id: { $in: sent.lines }, role: ASSET_ROLE.LINE })) !== sent.lines.length) {
    throw APIError.validation('One of those is not one of the plant\'s lines');
  }
  return Object.fromEntries(Object.entries(sent).filter(([, ids]) => ids !== undefined));
}

/** How to read a person with the names of their trades, areas, lines and crew */
const PLACE_POPULATE = [
  { path: 'crew', select: 'name names' },
  { path: 'reportsTo', select: 'name' },
  { path: 'standIn', select: 'name' },
  { path: 'trades', select: 'name names' },
  { path: 'areas', select: 'name names' },
  { path: 'lines', select: 'name names' }
];

/** A person's trades, areas and lines as a screen takes them ([{ id, name, names }] each), with who they report to */
function placeOf(person) {
  const named = list => (list || []).filter(one => one && one.name !== undefined).map(one => ({ id: one._id, name: one.name, names: one.names }));
  const person_ = one => (one && one.name !== undefined ? { id: one._id, name: one.name } : null);
  return {
    trades: named(person.trades),
    areas: named(person.areas),
    lines: named(person.lines),
    // Who they report to, and who stands in for them (null: nobody set)
    reportsTo: person_(person.reportsTo),
    standIn: person_(person.standIn)
  };
}

/**
 * What the form for a person offers: the plant's trades, its areas (each with the names
 * above it) and lines, and its people to report to or stand in.
 */
async function choices() {
  const treeService = require('./treeService');
  const Line = require('../models/Line');
  const [tradeList, places, lines, people] = await Promise.all([
    trades(),
    treeService.placesForLines(),
    Line.find().inUse().select('name names').sort({ name: 1 }).lean(),
    User.find({ isDisplayAccount: { $ne: true }, anonymisedAt: null }).select('name').sort({ name: 1 }).lean()
  ]);
  return {
    trades: tradeList,
    areas: places.filter(place => place.role === ASSET_ROLE.AREA),
    lines,
    people: people.map(one => ({ _id: one._id, name: one.name }))
  };
}

// ---------- Who reports to whom ----------

const same = (a, b) => Boolean(a) && Boolean(b) && String(a) === String(b);
/** Whether two people share a crew or an area */
const shares = (a, b) => same(a.crew, b.crew) || (a.areas || []).some(area => (b.areas || []).some(other => same(area, other)));
const REPORT_FIELDS = '_id name email dynamicRole crew areas reportsTo standIn';

/**
 * Who a person reports to: the person set for them, or that person's stand-in while they
 * are away; with nobody set, the people in the role above who share their crew or an area.
 * @param {string} personId
 * @param {object} [options]
 * @param {(personId: object) => Promise<boolean>} [options.away] - whether someone is away
 *   now; by default, whether they are ticked absent for the shift that is running
 *   (services/absenceService.js)
 * @returns {Promise<object[]>} people ({ _id, name }); none: they report to nobody
 */
async function whoTheyReportTo(personId, { away = id => require('./absenceService').isAway(id) } = {}) {
  const person = await User.findById(personId).select(REPORT_FIELDS).lean();
  if (!person) return [];
  const set = person.reportsTo && await User.findById(person.reportsTo).select('_id name standIn').lean();
  if (set) {
    const standIn = away && set.standIn && (await away(set._id)) && await User.findById(set.standIn).select('_id name').lean();
    return [standIn || { _id: set._id, name: set.name }];
  }
  const role = person.dynamicRole && await Role.findById(person.dynamicRole).select('reportsTo').lean();
  if (!role?.reportsTo) return [];
  const above = await User.find({ dynamicRole: role.reportsTo, _id: { $ne: person._id } }).select('_id name crew areas').sort({ name: 1 }).lean();
  return above.filter(one => shares(person, one)).map(one => ({ _id: one._id, name: one.name }));
}

/**
 * The people who report to a person: the ones set to, and the ones with nobody set whose
 * role is under this person's and who share this person's crew or an area. By name.
 * @returns {Promise<object[]>} people with their role's name
 */
async function reportsOf(managerId) {
  const manager = await User.findById(managerId).select(REPORT_FIELDS).lean();
  if (!manager) return [];
  const read = filter => User.find(filter).select(REPORT_FIELDS).populate('dynamicRole', 'name key').lean();
  const direct = await read({ reportsTo: manager._id });
  const below = manager.dynamicRole ? await Role.find({ reportsTo: manager.dynamicRole }).select('_id').lean() : [];
  const unset = below.length
    ? (await read({ dynamicRole: { $in: below.map(role => role._id) }, reportsTo: null, _id: { $ne: manager._id } })).filter(one => shares(one, manager))
    : [];
  return [...direct, ...unset].sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Everyone who reports to nobody: no person set for them (or one who has left), and nobody
 * in the role above who shares their crew or an area. A plant's top person is one of them
 * by right; the rest are for whoever sets the plant up to look at. Wall displays are left out.
 * @returns {Promise<Array<{ _id: object, name: string, role: string|null }>>}
 */
async function reportToNobody() {
  const people = await User.find({ isDisplayAccount: { $ne: true }, anonymisedAt: null })
    .select(REPORT_FIELDS).populate('dynamicRole', 'name reportsTo').sort({ name: 1 }).lean();
  const here = new Set(people.map(person => String(person._id)));
  const inRole = new Map();
  people.forEach((person) => {
    const role = person.dynamicRole && String(person.dynamicRole._id);
    if (role) inRole.set(role, [...(inRole.get(role) || []), person]);
  });
  return people.filter((person) => {
    if (person.reportsTo && here.has(String(person.reportsTo))) return false;
    const above = person.dynamicRole?.reportsTo ? inRole.get(String(person.dynamicRole.reportsTo)) || [] : [];
    return !above.some(one => !same(one._id, person._id) && shares(person, one));
  }).map(person => ({ _id: person._id, name: person.name, role: person.dynamicRole?.name || null }));
}

/**
 * Who a person reports to and who stands in for them, from a request, checked: each is one
 * of the plant's people and not the person themselves, and reporting lines make no circle.
 * Only what the request sends is returned; an empty value clears it.
 * @param {{ reportsTo?: string, standIn?: string }} body
 * @param {string|null} personId - null for a person being added
 */
async function reportingFrom(body = {}, personId = null) {
  const out = {};
  for (const field of ['reportsTo', 'standIn']) {
    const value = body[field];
    if (value === undefined) continue;
    if (!value) { out[field] = undefined; continue; }
    if (!isId(String(value))) throw APIError.validation('Pick a person from the plant\'s people');
    if (personId && same(value, personId)) throw APIError.validation(field === 'reportsTo' ? 'A person cannot report to themselves' : 'A person cannot stand in for themselves');
    const other = await User.findById(value).select('_id name reportsTo').lean();
    if (!other) throw APIError.validation('That person is not one of the plant\'s people');
    out[field] = other._id;
    if (field !== 'reportsTo' || !personId) continue;
    // Walk up from the person named: meeting this person on the way would close a circle
    const seen = new Set();
    for (let up = other; up?.reportsTo && !seen.has(String(up._id)); up = await User.findById(up.reportsTo).select('_id reportsTo').lean()) {
      seen.add(String(up._id));
      if (same(up.reportsTo, personId)) throw APIError.validation(`${other.name} already reports to this person, directly or through others`);
    }
  }
  return out;
}

/**
 * The people who can be named on something beside the person doing it: the plant's people,
 * the ones on record with no sign-in among them, less wall displays and the asker.
 * @returns {Promise<Array<{ _id: object, name: string, noSignIn: boolean }>>} by name
 */
async function canBeNamed(exceptId = null) {
  const people = await User.find({ isDisplayAccount: { $ne: true }, anonymisedAt: null, ...(exceptId && { _id: { $ne: exceptId } }) })
    .select('name noSignIn').sort({ name: 1 }).lean();
  return people.map(one => ({ _id: one._id, name: one.name, noSignIn: one.noSignIn === true }));
}

/**
 * People named in a request (the others who fixed an issue): the plant's own people, by id.
 * Takes a list, or a list as JSON text (a form with files sends text).
 * @returns {Promise<string[]>} their ids; none when nothing is sent
 */
async function peopleFrom(value) {
  let list = value;
  if (typeof list === 'string') {
    try { list = JSON.parse(list); } catch { throw APIError.validation('Pick the people from the plant\'s people'); }
  }
  const ids = idList(list, 'People') || [];
  if (ids.length && (await User.countDocuments({ _id: { $in: ids } })) !== ids.length) {
    throw APIError.validation('One of those is not one of the plant\'s people');
  }
  return ids;
}

// ---------- A person who leaves ----------

const openIssuesOf = (personId) => {
  const Issue = require('../models/Issue');
  const { ISSUE_STATUS } = require('../constants/statusEnums');
  return Issue.find({ status: ISSUE_STATUS.IN_PROGRESS, inProgressBy: personId });
};

/**
 * What a person holds that someone else will have to pick up if they leave: the people set
 * to report to them, the people they stand in for, and the issues in progress they are on.
 * @returns {Promise<{ reports: number, standIns: number, issues: number }>}
 */
async function openWorkOf(personId) {
  const [reports, standIns, issues] = await Promise.all([
    User.countDocuments({ reportsTo: personId }),
    User.countDocuments({ standIn: personId }),
    openIssuesOf(personId).countDocuments()
  ]);
  return { reports, standIns, issues };
}

/**
 * Hand a leaver's open work on, in one go, as they are removed. To the person named: the
 * people who reported to the leaver report to them, they stand in where the leaver did, and
 * they are on the issues the leaver was working on. With nobody named, the people who
 * reported to the leaver have nobody set (so the role above applies), the stand-ins are
 * cleared, and the leaver's issues are left with whoever else is on them. Each issue gets a
 * note of the app's own. Nothing is left pointing at someone who is gone.
 * @param {{ _id: object, name: string, reportsTo?: object }} leaver
 * @param {string|null} toId - the person who takes it, if any
 * @param {string} byUserId - who removed the leaver
 * @returns {Promise<{ to: { _id: object, name: string }|null, reports: number, standIns: number, issues: number }>}
 */
async function handOn(leaver, toId, byUserId) {
  let to = null;
  if (toId) {
    if (!isId(String(toId)) || same(toId, leaver._id)) throw APIError.validation('Pick another of the plant\'s people to hand their work to');
    to = await User.findById(toId).select('_id name').lean();
    if (!to) throw APIError.validation('That person is not one of the plant\'s people');
  }
  const pass = async (field) => {
    const holders = { [field]: leaver._id };
    if (!to) return (await User.updateMany(holders, { $unset: { [field]: '' } })).modifiedCount;
    // The person who takes it does not report to, or stand in for, themselves: they take
    // the leaver's own place in the line instead (who the leaver reported to), or none
    await User.updateOne({ _id: to._id, ...holders }, field === 'reportsTo' && leaver.reportsTo ? { $set: { reportsTo: leaver.reportsTo } } : { $unset: { [field]: '' } });
    return (await User.updateMany({ ...holders, _id: { $ne: to._id } }, { $set: { [field]: to._id } })).modifiedCount;
  };
  const reports = await pass('reportsTo');
  const standIns = await pass('standIn');

  const issues = await openIssuesOf(leaver._id);
  for (const issue of issues) {
    issue.inProgressBy = issue.inProgressBy.filter(person => !same(person, leaver._id));
    if (to && !issue.inProgressBy.some(person => same(person, to._id))) issue.inProgressBy.push(to._id);
    issue.addWorkNote(
      to ? `Handed on: ${leaver.name} has left, ${to.name} has it now` : `${leaver.name} has left`,
      byUserId,
      { isSystemGenerated: true, eventType: 'handed_on', messageKey: to ? 'handedOn' : 'leftWithNobody', params: { leaver: leaver.name, person: to?.name } }
    );
    await issue.save();
  }
  return { to, reports, standIns, issues: issues.length };
}

// ---------- Which lines a person is on today ----------

/**
 * The lines a person is on today: what they said today, or else their usual lines.
 * A line retired since is left out.
 * @returns {Promise<{ said: boolean, lines: Array<{ id: object, name: string, names: object }> }>}
 */
async function linesToday(personId) {
  const person = await User.findById(personId).select('lines onToday').lean();
  if (!person) return { said: false, lines: [] };
  const said = person.onToday?.day === plantToday();
  const ids = said ? person.onToday.lines : person.lines;
  const lines = ids?.length
    ? await Asset.find({ _id: { $in: ids }, role: ASSET_ROLE.LINE }).inUse().select('name names').sort({ name: 1 }).lean()
    : [];
  return { said, lines: lines.map(line => ({ id: line._id, name: line.name, names: line.names })) };
}

/**
 * A person says which lines they are on today. It holds for the plant's day and is
 * forgotten after it. An empty list is an answer too ("none today").
 * @param {string} personId
 * @param {string[]} lineIds
 */
async function sayLinesToday(personId, lineIds) {
  const ids = idList(lineIds, 'Lines') || [];
  if (ids.length && (await Asset.countDocuments({ _id: { $in: ids }, role: ASSET_ROLE.LINE }).inUse()) !== ids.length) {
    throw APIError.validation('One of those is not one of the plant\'s lines');
  }
  await User.updateOne({ _id: personId }, { $set: { onToday: { day: plantToday(), lines: ids } } });
  return linesToday(personId);
}

/** Back to their usual lines */
async function forgetLinesToday(personId) {
  await User.updateOne({ _id: personId }, { $unset: { onToday: 1 } });
  return linesToday(personId);
}

module.exports = { linesToday, sayLinesToday, forgetLinesToday, trades, choices, placeFrom, placeOf, PLACE_POPULATE, whoTheyReportTo, reportsOf, reportToNobody, reportingFrom, canBeNamed, peopleFrom, openWorkOf, handOn };
