// server/services/demoService.js
// The public demo site (staysolved.com): the landing page's plant picker and one-click
// sign-in as each role.
//
// Off unless DEMO_MODE=true, and even then only on a database the simulator built
// (it has the simulator_runs marker), so a real install never hands out sign-ins.

const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const moment = require('moment-timezone');
const Role = require('../models/Role');
const User = require('../models/User');
const { MARKER, demoPassword } = require('../simulator/demoConfig');
const { isDemoMode } = require('../config/demoMode');
const { getFacilityTimezone, startOfPlantWeek } = require('../config/timezone.config');
const { githubUrl } = require('./siteService');

const PACKS = {
  cookie: () => require('../simulator/packs/cookie'),
  medical: () => require('../simulator/packs/medical'),
  automotive: () => require('../simulator/packs/automotive')
};

/**
 * The other demo plants' sites, from DEMO_SITES ("cookie=https://staysolved.com,medical=https://
 * medical.staysolved.com"): each plant runs as its own copy of the app on its own database, and
 * the landing page's plant picker links to them. Only known packs and http(s) addresses.
 * @returns {Object} { packKey: url }
 */
function demoSites() {
  const sites = {};
  for (const entry of (process.env.DEMO_SITES || '').split(',')) {
    const [key, url] = entry.split('=').map(part => (part || '').trim());
    if (PACKS[key] && /^https?:\/\/[a-z0-9.-]+(:\d+)?\/?$/i.test(url || '')) sites[key] = url.replace(/\/$/, '');
  }
  return sites;
}


/** The pack this demo database was built from, or null (not demo mode, or not a simulator database). */
async function loadDemoPack() {
  if (!isDemoMode()) return null;
  const run = await mongoose.connection.db.collection(MARKER).findOne({ finishedAt: { $exists: true } });
  const loadPack = run && PACKS[run.pack];
  return loadPack ? loadPack() : null;
}

/** Where simulator/recordMerlin.js saves a pack's recorded Merlin answers. */
const recordingsPath = packKey => path.join(__dirname, '..', 'simulator', 'packs', `${packKey}.merlin.json`);

const MONTH = '(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)';
const NAMED_DATE = new RegExp(`\\b${MONTH} (\\d{1,2})(st|nd|rd|th)?\\b(, (\\d{4}))?`, 'g');
const ISO_TIME = /\b\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z\b/g;
const ISO_DATE = /\b(\d{4}-\d{2}-\d{2})\b(?!T)/g;

/**
 * Move the dates in a recorded answer forward by whole weeks: "Nov 9", "May 5th",
 * "November 12, 2026", "2026-11-09" and ISO times, keeping how each is written. The demo plant repeats its weeks (simulator/engine.js),
 * so after the move "the week of Nov 9" still means last week. Weekdays stay the same.
 * Dates without a year are taken from the year of `recordedAt`.
 */
function shiftDates(text, weeks, recordedAt) {
  if (!weeks || typeof text !== 'string') return text;
  const timezone = getFacilityTimezone();
  const recorded = moment.tz(recordedAt, timezone);
  return text
    .replace(ISO_TIME, iso => moment.utc(iso).add(weeks, 'weeks').toISOString())
    .replace(ISO_DATE, date => moment.tz(date, timezone).add(weeks, 'weeks').format('YYYY-MM-DD'))
    .replace(NAMED_DATE, (match, month, day, ordinal, withYear, year) => {
      let date = moment.tz(`${month.slice(0, 3)} ${day} ${year || recorded.year()}`, 'MMM D YYYY', timezone);
      if (!date.isValid()) return match;
      // "Dec 28" recorded on Jan 3 is the December before
      if (!year && date.isAfter(recorded.clone().add(1, 'month'))) date = date.subtract(1, 'year');
      const moved = date.add(weeks, 'weeks');
      const name = month.length === 3 || month === 'Sept' ? moved.format('MMM') : moved.format('MMMM');
      return `${month === 'Sept' && name.startsWith('Sep') ? 'Sept' : name} ${moved.format(ordinal ? 'Do' : 'D')}${withYear ? moved.format(', YYYY') : ''}`;
    });
}

/** Whole plant weeks from the recording to now */
function weeksSince(recordedAt) {
  return startOfPlantWeek(new Date()).diff(startOfPlantWeek(recordedAt), 'weeks');
}

/**
 * The demo's Merlin: the pack's questions with their recorded answers
 * ([{ question, answer, toolResults }]), with the dates moved to this week. Questions
 * not yet recorded are left out.
 */
async function getRecordedMerlin() {
  const pack = await loadDemoPack();
  if (!pack) return [];
  let recording = { answers: [] };
  try {
    recording = JSON.parse(fs.readFileSync(recordingsPath(pack.key), 'utf8'));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  const recordings = recording.answers || [];
  const weeks = recording.recordedAt ? weeksSince(recording.recordedAt) : 0;
  const shift = text => shiftDates(text, weeks, recording.recordedAt);
  return (pack.merlinQuestions || [])
    .map(question => recordings.find(r => r.question === question))
    .filter(Boolean)
    .map(({ question, answer, toolResults }) => ({
      question,
      answer: shift(answer),
      toolResults: JSON.parse(shift(JSON.stringify(toolResults || [])))
    }));
}

/**
 * { enabled: false } on a normal install. On the demo site: the plant, one person
 * per role to sign in as, and the shared password.
 */
async function getDemo() {
  const pack = await loadDemoPack();
  if (!pack) return { enabled: false };

  const roles = await Role.find({ key: { $in: pack.roles.map(r => r.key) }, deletedAt: null })
    .select('key name description').lean();
  const logins = [];
  for (const packRole of pack.roles) {
    const role = roles.find(r => r.key === packRole.key);
    const user = role && await User.findOne({ dynamicRole: role._id }).sort({ createdAt: 1 }).select('name email').lean();
    if (user) {
      logins.push({ role: role.key, roleName: role.name, description: role.description, name: user.name, email: user.email });
    }
  }

  return {
    enabled: logins.length > 0,
    plant: { key: pack.key, name: pack.name, description: pack.description },
    logins,
    password: demoPassword(),
    // The other plants' demo sites, for the plant picker
    sites: demoSites(),
    // The public source code, linked from the landing page and the install guide
    githubUrl: githubUrl() || null
  };
}

module.exports = { getDemo, getRecordedMerlin, shiftDates, recordingsPath, PACKS };
