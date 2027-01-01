// services/viewService.js
// Views: a page remembers how a person left it, a person keeps views of
// their own by name, and a role can open a page on a view. A view is a page and its
// filters as the page's own address query, so any page that keeps its filters in its
// address has all three with nothing of its own to build (the client's useViews()).

const SavedView = require('../models/SavedView');
const { APIError } = require('../utils/APIError');

const MAX_NAMED = 20;
const isId = value => /^[a-f0-9]{24}$/i.test(String(value || ''));

/** A page a module declares, with nothing to fill in: the path, or a refusal */
function pageFrom(sent) {
  const page = require('../modules').PAGES.find(one => one.path === sent && !/[:*]/.test(one.path));
  if (!page) throw APIError.validation('That page is not one of the app\'s');
  return page.path;
}

/** A query as a view keeps it: what a page's address can hold, in a steady order, with no "?" */
function queryFrom(sent) {
  if (sent === undefined || sent === null) return '';
  if (typeof sent !== 'string' || sent.length > 1000) throw APIError.validation('That view is too long to keep');
  const params = new URLSearchParams(sent.replace(/^\?/, ''));
  params.sort();
  return params.toString();
}

/**
 * What a person has for a page: { named: [{ _id, name, query }], last: query|null,
 * roleDefault: query|null } (the default of their primary role).
 */
async function forPage(user, sentPage) {
  const page = pageFrom(sentPage);
  const roleId = user.dynamicRole?._id || user.dynamicRole || null;
  const [named, last, role] = await Promise.all([
    SavedView.find({ kind: 'named', owner: user.id, page }).select('name query send').sort({ name: 1 }).lean(),
    SavedView.findOne({ kind: 'last', owner: user.id, page }).select('query').lean(),
    roleId ? SavedView.findOne({ kind: 'role', role: roleId, page }).select('query').lean() : null
  ]);
  return { named, last: last ? last.query : null, roleDefault: role ? role.query : null };
}

/** Keep a view of the person's own by name: { page, name, query }. The same name again replaces it. */
async function saveNamed(user, sent) {
  const page = pageFrom(sent?.page);
  const name = typeof sent?.name === 'string' ? sent.name.trim() : '';
  if (!name || name.length > 60) throw APIError.validation('A view needs a name of up to 60 characters');
  const query = queryFrom(sent.query);
  const there = await SavedView.findOne({ kind: 'named', owner: user.id, page, name });
  if (!there && await SavedView.countDocuments({ kind: 'named', owner: user.id, page }) >= MAX_NAMED) {
    throw APIError.validation(`A page holds up to ${MAX_NAMED} views of your own. Remove one first.`);
  }
  return SavedView.findOneAndUpdate({ kind: 'named', owner: user.id, page, name }, { $set: { query } }, { upsert: true, returnDocument: 'after' }).select('name query page').lean();
}

/** Remove one of the person's own views */
async function removeNamed(user, id) {
  const gone = isId(id) && await SavedView.findOneAndDelete({ _id: id, kind: 'named', owner: user.id });
  if (!gone) throw APIError.notFound('That view was not found');
}

/** How the person left a page: { page, query } */
async function leave(user, sent) {
  const page = pageFrom(sent?.page);
  await SavedView.findOneAndUpdate({ kind: 'last', owner: user.id, page }, { $set: { query: queryFrom(sent.query) } }, { upsert: true });
}

/** The view a role opens a page on: { page, role, query }; query null takes it away */
async function setRoleDefault(sent) {
  const page = pageFrom(sent?.page);
  const role = isId(sent?.role) && await require('../models/Role').findById(sent.role).select('name').lean();
  if (!role) throw APIError.validation('Pick the role from the list');
  if (sent.query === null) {
    await SavedView.deleteOne({ kind: 'role', role: role._id, page });
    return null;
  }
  return SavedView.findOneAndUpdate({ kind: 'role', role: role._id, page }, { $set: { query: queryFrom(sent.query) } }, { upsert: true, returnDocument: 'after' }).select('page role query').lean();
}

/** The roles' default views of a page: [{ role: { _id, name }, query }] */
async function roleDefaults(sentPage) {
  const page = pageFrom(sentPage);
  return SavedView.find({ kind: 'role', page }).select('role query').populate('role', 'name').lean();
}

// ---------- A view sent on a schedule ----------

/** Say when one of the person's own views is sent to them: { every: 'day' | 'week' | null, weekday?, hour? } */
async function setSchedule(user, id, sent) {
  const view = isId(id) && await SavedView.findOne({ _id: id, kind: 'named', owner: user.id });
  if (!view) throw APIError.notFound('That view was not found');
  const every = sent?.every || null;
  if (![null, 'day', 'week'].includes(every)) throw APIError.validation('A view is sent every day, every week, or not at all');
  const hour = sent?.hour === undefined ? 7 : Number(sent.hour);
  const weekday = sent?.weekday === undefined ? 1 : Number(sent.weekday);
  if (!Number.isInteger(hour) || hour < 0 || hour > 23) throw APIError.validation('Pick the hour from the list');
  if (!Number.isInteger(weekday) || weekday < 0 || weekday > 6) throw APIError.validation('Pick the day from the list');
  view.send = { every, weekday, hour, lastSentOn: view.send?.lastSentOn || '' };
  await view.save();
  return view.toObject();
}

/** What a view says in a few lines, where its page is one of the numbers pages; '' otherwise */
async function inWords(view) {
  const query = new URLSearchParams(view.query);
  if (view.page === '/numbers') {
    const { numbers } = await require('./numberService').numbers({ days: query.get('days') || 28 });
    const unit = { minutes: ' min', percent: '%', count: '' };
    return numbers.filter(number => number.value !== null)
      .map(number => `${number.says}: ${number.value}${unit[number.unit]}${number.meets === false ? ' (off target)' : ''}`).join('\n');
  }
  if (view.page === '/line-year' && query.get('line')) {
    const { line, months } = await require('./lineYearService').year(query.get('line'));
    const month = months[months.length - 1];
    return `${line.name}, ${month.month}: ${month.issues} problems, ${month.fixHours} hours to fix`;
  }
  return '';
}

/**
 * Send the views that are due at this hour of the plant's clock, each to its owner, once a
 * day at most. Run every hour (the scheduler). A view its owner may no longer open, or one
 * that fails, is skipped and tried at its next time.
 * @returns {Promise<number>} how many were sent
 */
async function sendDue(now = new Date()) {
  const moment = require('moment-timezone');
  const tz = require('../config/timezone.config');
  const at = moment.tz(now, tz.getFacilityTimezone());
  const today = tz.plantToday(now);
  const due = await SavedView.find({
    kind: 'named', 'send.hour': at.hour(), 'send.lastSentOn': { $ne: today },
    $or: [{ 'send.every': 'day' }, { 'send.every': 'week', 'send.weekday': at.day() }]
  });
  let sent = 0;
  for (const view of due) {
    try {
      // (marked first: two runs in the same hour send it once)
      const mine = await SavedView.updateOne({ _id: view._id, 'send.lastSentOn': { $ne: today } }, { $set: { 'send.lastSentOn': today } });
      if (!mine.modifiedCount) continue;
      const body = await inWords(view).catch(() => '');
      await require('./tellService').direct(view.owner, 'view.scheduled', { title: view.name, body, link: `${view.page}${view.query ? `?${view.query}` : ''}` }, { email: true });
      sent += 1;
    } catch (error) {
      require('../utils/errorHandler').logger.warn('A saved view could not be sent', { view: String(view._id), error: error.message });
    }
  }
  return sent;
}

module.exports = { forPage, saveNamed, removeNamed, leave, setRoleDefault, roleDefaults, setSchedule, sendDue };
