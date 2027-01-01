// tests/simulatorRepeat.test.js
// The simulator builds the same past whenever it runs: at two times on the
// same day, and a week apart (completed weeks repeat, only their dates move). Before,
// the time of day changed how many random numbers were used, so every build differed.

const moment = require('moment-timezone');
const mongoose = require('mongoose');
const { startTestApp, stopTestApp } = require('./helpers/testApp');
const { buildPlant, buildCalendar } = require('../simulator/engine');
const { getFacilityTimezone } = require('../config/timezone.config');
const pack = require('../simulator/packs/cookie');

// Fixed dates with no daylight saving change in the 13 weeks before them
const at = text => moment.tz(text, getFacilityTimezone()).toDate();
const WED_MORNING = at('2026-07-15 09:30');
const WED_EVENING = at('2026-07-15 17:45');
const NEXT_WED_MORNING = at('2026-07-22 09:30');

beforeAll(async () => {
  await startTestApp();
});

afterAll(stopTestApp);

async function emptyDatabase() {
  for (const collection of await mongoose.connection.db.collections()) {
    await collection.deleteMany({});
  }
}

/**
 * Build the plant as of `now` and return what had happened by `upTo` minutes after the
 * start of its first week: issues fixed by then, completed changeovers and PM, each with
 * its times as minutes from the start of the first week.
 */
async function historyAsOf(now, upTo, plant = pack) {
  await emptyDatabase();
  await buildPlant(plant, { password: 'Test-Pass-123!', now });
  const zero = buildCalendar(pack, now).weekZero.valueOf();
  const minutes = date => (date ? Math.round((date - zero) / 60000) : null);
  const names = new Map();
  const model = name => mongoose.model(name);
  (await model('Line').find().lean()).forEach(m => names.set(String(m._id), m.name));
  (await model('Asset').find().lean()).forEach(a => names.set(String(a._id), a.name));
  (await model('Tooling').find().lean()).forEach(t => names.set(String(t._id), t.name));
  const name = id => (id ? names.get(String(id)) : null);

  const issues = (await model('Issue').find({ status: 'resolved' }).sort({ createdAt: 1, description: 1 }).lean())
    .filter(i => minutes(i.resolvedAt) <= upTo)
    .map(i => [minutes(i.createdAt), i.description, name(i.line), name(i.station), i.belongsTo?.name || '',
      i.resolution.rootCause, minutes(i.inProgressAt), minutes(i.resolvedAt)].join(' | '));
  const changeovers = (await model('ChangeoverExecution').find({ status: 'completed' }).sort({ actualStart: 1 }).lean())
    .filter(c => minutes(c.actualCompletion) <= upTo)
    .map(c => [minutes(c.actualStart), name(c.lineId), c.fromToolings[0].name, c.toToolings[0].name, minutes(c.actualCompletion)].join(' | '));
  // PM is a kind of check: each answer is one task done, at the minute it was done
  const pm = (await model('Check').find({ kind: 'pm' }).lean())
    .flatMap(check => check.answers.map(answer => [minutes(answer.at), check.name, answer.name]))
    .filter(([at]) => at <= upTo)
    .sort((a, b) => a[0] - b[0] || a[2].localeCompare(b[2]))
    .map(row => row.join(' | '));
  return { issues, changeovers, pm };
}

const minutesIntoHistory = now => Math.round((now - buildCalendar(pack, now).weekZero.valueOf()) / 60000);

describe('the simulator', () => {
  test('builds the same past at two times on the same day', async () => {
    const upTo = minutesIntoHistory(WED_MORNING);
    const morning = await historyAsOf(WED_MORNING, upTo);
    const evening = await historyAsOf(WED_EVENING, upTo);
    expect(morning.issues.length).toBeGreaterThan(400);
    expect(morning.changeovers.length).toBeGreaterThan(40);
    expect(morning.pm.length).toBeGreaterThan(40);
    expect(evening).toEqual(morning);
  }, 120000);

  test('repeats the same weeks a week later, with the dates moved', async () => {
    const upTo = minutesIntoHistory(WED_MORNING);
    expect(minutesIntoHistory(NEXT_WED_MORNING)).toBe(upTo);
    const thisWeek = await historyAsOf(WED_MORNING, upTo);
    const nextWeek = await historyAsOf(NEXT_WED_MORNING, upTo);
    expect(nextWeek).toEqual(thisWeek);
  }, 120000);

  test('the states laid over the history (waits for parts, temporary and corrected fixes) move no time, cause or count', async () => {
    const upTo = minutesIntoHistory(WED_EVENING);
    const { partsWaits, temporaryFixes, correctedFixes, ...stories } = pack.stories;
    expect([partsWaits, temporaryFixes, correctedFixes].every(list => list.length > 0)).toBe(true);
    const plain = { ...pack, stories: { ...stories, liveIssues: stories.liveIssues.map(({ waitingForParts, ...live }) => live) } };
    const without = await historyAsOf(WED_EVENING, upTo, plain);
    expect(await mongoose.model('Issue').countDocuments({ $or: [{ 'partsWait.waits.0': { $exists: true } }, { 'resolution.temporary.isTemporary': true }] })).toBe(0);
    const withStates = await historyAsOf(WED_EVENING, upTo);
    expect(await mongoose.model('Issue').countDocuments({ 'partsWait.waits.0': { $exists: true } })).toBeGreaterThan(40);
    expect(withStates).toEqual(without);
  }, 120000);
});
