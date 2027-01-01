// tests/simulatorPacks.test.js
// The medical and automotive demo plants (simulator/packs) build, sign in, and each of
// their planted stories shows up in the data the way the pack's header describes it.
// The cookie plant has its own, fuller test (simulator.test.js).

const moment = require('moment-timezone');
const mongoose = require('mongoose');
const request = require('supertest');
const { startTestApp, stopTestApp } = require('./helpers/testApp');
const { expectStates } = require('./helpers/simulatorStates');
const { buildPlant, buildCalendar } = require('../simulator/engine');
const { getFacilityTimezone } = require('../config/timezone.config');

// The most recent Wednesday 2 PM, so every run builds the same history
const lastWednesday = moment.tz(getFacilityTimezone()).startOf('isoWeek').add(2, 'days').hour(14);
if (lastWednesday.isAfter(moment())) lastWednesday.subtract(1, 'week');
// SIM_NOW (an ISO date) builds as of another time, to check the plants hold on any day
const NOW = process.env.SIM_NOW ? new Date(process.env.SIM_NOW) : lastWednesday.toDate();
const WEEK = 7 * 24 * 60 * 60 * 1000;
const PASSWORD = 'Test-Pass-123!';

let app;

beforeAll(async () => {
  app = await startTestApp();
});

afterAll(stopTestApp);

const model = name => mongoose.model(name);
const median = values => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
const average = values => values.reduce((sum, v) => sum + v, 0) / values.length;

/** Build a pack into the emptied test database; returns helpers to read it back */
async function build(pack) {
  for (const collection of await mongoose.connection.db.collections()) await collection.deleteMany({});
  const result = await buildPlant(pack, { password: PASSWORD, now: NOW });
  const weekZero = buildCalendar(pack, NOW).weekZero.valueOf();
  const weekOf = date => Math.floor((date - weekZero) / WEEK);
  const lineNamed = async name => model('Line').findOne({ name }).lean();
  // A station is a node right under its line
  const station = async (ofLine, name) => model('Asset').findOne({ name, parents: ofLine._id }).lean();
  /** Issues of one problem on one line (and station), oldest first */
  const issuesOf = async (lineName, problem, stationName) => {
    const line = await lineNamed(lineName);
    const query = { line: line._id, description: problem };
    if (stationName) query.station = (await station(line, stationName))._id;
    return model('Issue').find(query).sort({ createdAt: 1 }).lean();
  };
  /** Issues per week (weeks 0 to 12) */
  const perWeek = issues => Array.from({ length: pack.weeks }, (_, w) => issues.filter(i => weekOf(i.createdAt) === w).length);
  return { result, weekOf, line: lineNamed, issuesOf, perWeek };
}

/** The pack's people sign in, one per role, and the demo lists the other plants' sites */
async function expectDemoSignIn(pack) {
  await mongoose.connection.db.collection('simulator_runs').insertOne({ pack: pack.key, startedAt: NOW, finishedAt: NOW });
  Object.assign(process.env, {
    DEMO_MODE: 'true',
    DEMO_PASSWORD: PASSWORD,
    // Unknown plants and anything but http(s) addresses are left out
    DEMO_SITES: 'cookie=https://staysolved.com, medical=https://medical.staysolved.com/,automotive=https://auto.staysolved.com,evil=https://x.example,cookie2=javascript:alert(1)'
  });
  try {
    const demo = (await request(app).get('/api/demo')).body.data;
    expect(demo.plant.key).toBe(pack.key);
    expect(demo.logins.map(l => l.role)).toEqual(pack.roles.map(r => r.key));
    expect(demo.sites).toEqual({ cookie: 'https://staysolved.com', medical: 'https://medical.staysolved.com', automotive: 'https://auto.staysolved.com' });
    for (const login of demo.logins) {
      expect(login.email).toMatch(new RegExp(`@${pack.key}\\.staysolved\\.com$`));
    }
    const operator = demo.logins.find(l => l.role === 'operator');
    const res = await request(app).post('/api/auth/login').send({ email: operator.email, password: PASSWORD });
    expect(res.status).toBe(200);
  } finally {
    for (const key of ['DEMO_MODE', 'DEMO_PASSWORD', 'DEMO_SITES']) delete process.env[key];
  }
}

/** A repeating problem: the wrong fix every time, then the right one once, at the end */
function expectRepeatStory(issues, story) {
  const resolved = issues.filter(i => i.status === 'resolved');
  expect(resolved.length).toBeGreaterThanOrEqual(6);
  const last = resolved[resolved.length - 1];
  expect(last.resolution.rootCause).toBe(story.rightCause);
  resolved.slice(0, -1).forEach(i => expect(i.resolution.rootCause).toBe(story.wrongCause));
  expect(resolved.filter(i => i.recurrences.length > 0).length).toBeGreaterThanOrEqual(resolved.length - 2);
}

/** The story's quality hold, as it says, and the smaller holds around it */
async function expectQualityHolds(pack) {
  const story = pack.stories.qualityHold;
  const others = pack.stories.otherHolds;
  const holds = await model('Issue').find({ isQualityRelated: true }).populate('qualityHold').lean();
  expect(holds.every(h => h.qualityHold && String(h.qualityHold.line) === String(h.line))).toBe(true);
  expect(holds).toHaveLength(1 + others.length);
  const hold = holds.find(h => h.description === story.problem);
  expect(hold.resolution.rootCause).toBe(story.rootCause);
  expect(hold.qualityHold.disposition.status).toBe(story.disposition);
  expect(Number(hold.qualityHold.holdDetails.estimatedQuantity)).toBe(story.holdQuantity);
  // Each kind of outcome once: four dispositions, and one caught before any product was held
  const outcomes = holds.map(h => (h.qualityHold.productOnHold === 'no' ? 'not held' : h.qualityHold.disposition.status));
  expect(new Set(outcomes).size).toBe(holds.length);
  expect(outcomes).toContain('not held');
}

describe('medical plant', () => {
  const pack = require('../simulator/packs/medical');
  let plant;

  beforeAll(async () => {
    plant = await build(pack);
  });

  test('builds 3 cells and 13 weeks of history, and signs in as each role', async () => {
    expect(plant.result.issues).toBeGreaterThan(300);
    expect(plant.result.changeovers).toBeGreaterThan(30);
    expect((await model('PlantSettings').findOne().lean()).terminology.line.singular).toBe('Cell');
    await expectDemoSignIn(pack);
  });

  test('story 1: weak bonds on IV Cell 2 at least double while the UV lamp check is skipped', async () => {
    const weeks = plant.perWeek(await plant.issuesOf('IV Cell 2', 'Weak bond (pull test fail)', 'UV Bonding'));
    const during = average(weeks.slice(4, 8));
    const otherwise = average([...weeks.slice(0, 3), ...weeks.slice(9, 12)]);
    expect(during).toBeGreaterThanOrEqual(2 * otherwise);
  });

  test('story 2: the seal strength failure puts 2,400 catheters on hold, reworked', async () => {
    await expectQualityHolds(pack);
  });

  test('story 3: leak test failures on IV Cell 2 are blamed on components until the fixture seal is found', async () => {
    expectRepeatStory(await plant.issuesOf('IV Cell 2', 'Leak test fail'), pack.stories.repeatProblem);
  });

  test('story 4: most tubing size problems come within the hour after a die change on Extrusion 1', async () => {
    const extruder = await plant.line('Extrusion 1');
    const changes = await model('ChangeoverExecution').find({ lineId: extruder._id, status: 'completed' }).lean();
    const od = await plant.issuesOf('Extrusion 1', 'Tubing OD out of spec');
    const afterChange = od.filter(i => changes.some(c => i.createdAt - c.actualCompletion >= 0 && i.createdAt - c.actualCompletion <= 60 * 60000));
    expect(afterChange.length).toBeGreaterThan(od.length / 2);
    afterChange.filter(i => i.status === 'resolved').forEach(i => expect(i.resolution.rootCause).toBe('die_not_soaked'));
  });

  test('the states laid over the history: temporary fixes, a corrected fix and waits for parts', async () => {
    await expectStates(pack, NOW);
  });

  test('quality follows through on stories 1 and 3: the product made meanwhile held and checked, a record for each', async () => {
    const held = await model('Hold').find({ issue: null }).lean();
    expect(held.map(h => h.holdDetails.holdTagNumber).sort()).toEqual(['NC-2207', 'NC-2219']);
    held.forEach(h => expect(h.qualityClosure.closed).toBe(true));
    const records = await model('ProblemCase').find({}).lean();
    expect(records).toHaveLength(2);
    // Each holds the product that was made while it went on, and says what changed
    records.forEach((one) => {
      expect(one.holds).toHaveLength(1);
      expect(one.changed.length).toBeGreaterThan(0);
    });
    const leak = records.find(one => one.title.startsWith('Leak test'));
    expect(leak.state).toBe('closed');
    expect(leak.cause.rootCause).toBe(pack.stories.repeatProblem.rightCause);
    expect(leak.calls.length).toBeGreaterThan(10);
    expect(await model('AssetDocument').countDocuments({ isLatestVersion: true })).toBe(3);
  });
});

describe('automotive plant', () => {
  const pack = require('../simulator/packs/automotive');
  let plant;

  beforeAll(async () => {
    plant = await build(pack);
  });

  test('builds 3 presses, a weld cell and 13 weeks of history, and signs in as each role', async () => {
    expect(plant.result.issues).toBeGreaterThan(400);
    expect((await model('PlantSettings').findOne().lean()).terminology.tooling.singular).toBe('Tool');
    await expectDemoSignIn(pack);
  });

  test('story 1: die changes on Press 1 drop from about 110 to about 40 minutes in week 6', async () => {
    const press = await plant.line('Press 1');
    const changes = await model('ChangeoverExecution').find({ lineId: press._id, status: 'completed' }).lean();
    const minutes = c => (c.actualCompletion - c.actualStart) / 60000;
    const before = changes.filter(c => plant.weekOf(c.actualStart) < 6).map(minutes);
    const after = changes.filter(c => plant.weekOf(c.actualStart) >= 6).map(minutes);
    expect(median(before)).toBeGreaterThan(90);
    expect(median(after)).toBeLessThan(55);
  });

  test('story 2: split parts on Press 3 are blamed on the steel until the lube nozzle is found', async () => {
    expectRepeatStory(await plant.issuesOf('Press 3', 'Split part'), pack.stories.repeatProblem);
  });

  test('story 3: bad welds on Weld Cell 4 at least double while the tip dresser PM is skipped', async () => {
    const weeks = plant.perWeek(await plant.issuesOf('Weld Cell 4', 'Bad weld', 'Robot 1'));
    expect(average(weeks.slice(7, 10))).toBeGreaterThanOrEqual(2 * average(weeks.slice(0, 6)));
  });

  test('story 4: a missing weld nut puts 640 frames on hold for a sort', async () => {
    await expectQualityHolds(pack);
  });

  test('the states laid over the history: temporary fixes, a corrected fix and waits for parts', async () => {
    await expectStates(pack, NOW);
  });

  test('the plant follows through: a record for the split parts and the missing nut, kaizens and documents', async () => {
    const records = await model('ProblemCase').find({}).lean();
    expect(records).toHaveLength(2);
    const splits = records.find(one => one.title.startsWith('Split parts'));
    expect(splits.state).toBe('closed');
    expect(splits.cause.rootCause).toBe(pack.stories.repeatProblem.rightCause);
    expect(splits.calls.length).toBeGreaterThan(10);
    const done = await model('Kaizen').findOne({ status: 'completed' }).lean();
    expect(done.saved.amount).toBe(70);
    expect(await model('Kaizen').countDocuments({})).toBe(4);
    expect(await model('AssetDocument').countDocuments({ isLatestVersion: true })).toBe(2);
  });
});
