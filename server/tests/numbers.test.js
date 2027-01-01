// tests/numbers.test.js
// The plant's numbers (services/numberService.js): each asked of the service that counts
// it, with what it was the period before, the plant's target and whether it meets it.

const { startTestApp, stopTestApp, createAdminAgent, createAgentWithPermissions, starter } = require('./helpers/testApp');
const mongoose = require('mongoose');
const { expectStatus, createLine, reportIssue, createResolutionOptions } = require('./helpers/fixtures');

let app;
let admin;
let operator;
let line;
const data = res => res.body.data;
const numbers = async (agent = admin, days) => data(await expectStatus(await agent.get('/api/numbers').query(days ? { days } : {}), 200));
const one = (all, key) => all.numbers.find(number => number.key === key);

beforeAll(async () => {
  app = await startTestApp();
  admin = await createAdminAgent(app);
  operator = await createAgentWithPermissions(app, starter('operator'), { email: 'num-op@test.local', roleKey: 'num_operator' });
  line = await createLine(admin, 'Number Line');
});
afterAll(stopTestApp);

test('a new plant has its numbers, each empty or zero, and only those of modules that are on', async () => {
  const all = await numbers();
  expect(all.days).toBe(28);
  expect(all.numbers.map(number => number.key)).toEqual(['callsPerDay', 'respondMedian', 'fixMedian', 'repeatPct', 'heldPct', 'openCalls', 'tempFixes', 'actionsLate', 'holdsOpen', 'pmOnTime', 'changeoverMedian']);
  expect(one(all, 'openCalls')).toMatchObject({ value: 0, now: true, unit: 'count', better: 'lower', target: null, meets: null });
  expect(one(all, 'fixMedian')).toMatchObject({ value: null, before: null });
  // (6S is off to start with: its number is not there)
  expect(one(all, 'auditScore')).toBeUndefined();
  // Only whoever sees the analytics
  await expectStatus(await operator.get('/api/numbers'), 403);
});

test('the numbers are the ones the other pages show', async () => {
  const first = await reportIssue(operator, line._id, { description: 'Belt slipping' });
  await expectStatus(await reportIssue(operator, line._id, { description: 'Label skew' }), 201);
  const id = (first.body.data.issue || first.body.data)._id;
  await expectStatus(await admin.put(`/api/lines/${line._id}/issues/${id}`).send({ status: 'in_progress' }), 200);
  const all = await numbers(admin, 7);
  expect(all.days).toBe(7);
  expect(one(all, 'openCalls').value).toBe(2);
  // Two reports in a period of 7 days
  expect(one(all, 'callsPerDay').value).toBe(0.3);
  const analytics = data(await expectStatus(await admin.get('/api/analytics/issues'), 200));
  expect(one(all, 'respondMedian').value).toBe(analytics.summary.respond.median);
  expect(analytics.summary.respond.count).toBe(1);
  // A period the page does not offer falls back to four weeks
  expect((await numbers(admin, 400)).days).toBe(28);
});

test('the plant sets a target for a number: met or not by which way is better; taken away again', async () => {
  await expectStatus(await operator.put('/api/numbers/targets').send({ targets: { openCalls: 1 } }), 403);
  await expectStatus(await admin.put('/api/numbers/targets').send({ targets: { speed: 5 } }), 400);
  await expectStatus(await admin.put('/api/numbers/targets').send({ targets: { heldPct: 140 } }), 400);
  const saved = data(await expectStatus(await admin.put('/api/numbers/targets').send({ targets: { openCalls: 1, actionsLate: 0 } }), 200));
  // Two open against a target of at most 1: not met. No late action against 0: met.
  expect(one(saved, 'openCalls')).toMatchObject({ value: 2, target: 1, meets: false });
  expect(one(saved, 'actionsLate')).toMatchObject({ value: 0, target: 0, meets: true });
  expect(one(saved, 'tempFixes')).toMatchObject({ target: null, meets: null });
  const cleared = data(await expectStatus(await admin.put('/api/numbers/targets').send({ targets: { openCalls: null } }), 200));
  expect(one(cleared, 'openCalls')).toMatchObject({ target: null, meets: null });
  expect(one(cleared, 'actionsLate').target).toBe(0);
});

test('fixes that held: only the fixes old enough to judge count, as "Did it hold?" counts them', async () => {
  await createResolutionOptions(admin);
  const DAY = 24 * 3600 * 1000;
  const ago = days => new Date(Date.now() - days * DAY);
  const Issue = mongoose.model('Issue');
  // One fix, made so many days ago, with the same cause each time
  const fixed = async (description, days) => {
    const res = await expectStatus(await reportIssue(operator, line._id, { description }), 201);
    await Issue.collection.updateOne({ _id: new mongoose.Types.ObjectId((res.body.data.issue || res.body.data)._id) }, {
      $set: { createdAt: ago(days + 0.1), resolvedAt: ago(days), status: 'resolved', 'resolution.rootCause': 'worn_part' }
    });
  };
  const held = async days => one(await numbers(admin, days), 'heldPct');
  await expectStatus(await admin.put('/api/numbers/targets').send({ targets: { heldPct: 50 } }), 200);

  // Fixed this morning, and nothing else: it has not held yet, it has only not come back yet
  await fixed('Film break', 0.2);
  expect(await held(28)).toMatchObject({ value: null, target: 50, meets: null });

  // Of three fixes more than a week old, one came back (fixed again two days later)
  await fixed('Guide worn', 20);
  await fixed('Guide worn', 18);
  await fixed('Sensor dirty', 10);
  expect(await held(28)).toMatchObject({ value: 66.7, target: 50, meets: true });
  // One that came back at once, this week: both fixes are newer than the plant's days
  await fixed('Seal failure', 3);
  await fixed('Seal failure', 2);
  expect((await held(28)).value).toBe(66.7);
  expect((await held(7)).value).toBeNull();

  // Issue Analytics gives the same share, with how many it leaves out, and says it of each cause
  const { summary, byRootCause } = data(await expectStatus(await admin.get('/api/analytics/issues').query({ startDate: ago(28).toISOString(), endDate: new Date().toISOString() }), 200));
  expect(summary.held).toEqual({ pct: 66.7, judged: 3, newer: 3 });
  expect(byRootCause.find(cause => cause.key === 'worn_part')).toMatchObject({ count: 6, cameBackWithinWeek: 2, tooNewToJudge: 2 });

  // The days are the plant's rule: with three, the first fix of the seal is old enough, and came back
  await expectStatus(await admin.put('/api/plant-settings/rules').send({ rules: { cameBackDays: 3 } }), 200);
  expect((await held(28)).value).toBe(50);
  await expectStatus(await admin.put('/api/plant-settings/rules').send({ rules: { cameBackDays: 7 } }), 200);
});
