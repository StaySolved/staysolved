// tests/pmSuggestions.test.js
// PM suggestions from repeat root causes: when a cause is fixed three or more times on one
// line within four weeks, a PM task is suggested for it. A rule, no AI. The plant adds it to
// a PM area or dismisses it (remembered for that cause and line), and four weeks after a task
// was added its row says whether the cause came back less.

const mongoose = require('mongoose');
const { startTestApp, stopTestApp, createAdminAgent, createAgentWithPermissions } = require('./helpers/testApp');
const { createLine, reportIssue, createResolutionOptions } = require('./helpers/fixtures');

let app;
let admin;
let line3;
let line1;
let options;
const DAY = 24 * 60 * 60 * 1000;
const idOf = res => (res.body.data.issue || res.body.data)._id;
const Issue = () => mongoose.model('Issue');

/** A problem reported and fixed on a line, with a cause, some days ago */
async function fixed(line, description, cause, daysAgo, also = {}) {
  const id = idOf(await reportIssue(admin, line._id, { description }));
  const res = await admin.put(`/api/lines/${line._id}/issues/${id}`).send({ status: 'resolved', resolution: { rootCause: cause, actionsTaken: [options.actionTaken] } });
  expect(res.status).toBe(200);
  const at = new Date(Date.now() - daysAgo * DAY);
  await Issue().collection.updateOne({ _id: new mongoose.Types.ObjectId(id) }, { $set: { createdAt: at, resolvedAt: new Date(at.getTime() + 30 * 60 * 1000), ...also } });
}
const suggestions = async agent => (await (agent || admin).get('/api/pm/suggestions')).body.data;

beforeAll(async () => {
  app = await startTestApp();
  admin = await createAdminAgent(app);
  line3 = await createLine(admin, 'Line 3');
  line1 = await createLine(admin, 'Line 1');
  options = await createResolutionOptions(admin);
  await admin.post('/api/resolution/root-causes').send({ key: 'belt_wear', label: 'Oven belt wear' });
  await admin.post('/api/resolution/root-causes').send({ key: 'scale_drift', label: 'Scale drift' });

  // Line 3: the worn part five times in three weeks, a few days apart
  for (const days of [20, 16, 11, 7, 2]) await fixed(line3, 'Product jam', options.rootCause, days);
  // Line 1: belt wear three times, about two weeks apart
  for (const days of [27, 14, 1]) await fixed(line1, 'Crooked cookies', 'belt_wear', days);
  // Line 1: scale drift twice (under the threshold), and a third time over four weeks ago
  for (const days of [40, 12, 3]) await fixed(line1, 'Underweight pack', 'scale_drift', days);
  // And three more times during trial runs: those are counted apart, so it stays under
  for (const days of [10, 6, 4]) await fixed(line1, 'Underweight pack', 'scale_drift', days, { trial: true });
});
afterAll(stopTestApp);

describe('suggested PM tasks', () => {
  test('a cause fixed three times or more on a line in four weeks is suggested, with how often to check', async () => {
    const data = await suggestions();
    expect([data.minTimes, data.days]).toEqual([3, 28]);
    expect(data.open.map(s => [s.line.name, s.rootCause.label, s.times, s.frequency, s.problem])).toEqual([
      ['Line 3', 'Worn part', 5, 'weekly', 'Product jam'],
      ['Line 1', 'Oven belt wear', 3, 'biweekly', 'Crooked cookies']
    ]);
    expect(data.added).toEqual([]);
  });

  test('dismissed: it is not suggested again for that cause and line', async () => {
    const res = await admin.post('/api/pm/suggestions/dismiss').send({ lineId: String(line1._id), rootCause: 'belt_wear' });
    expect(res.status).toBe(200);
    const data = await suggestions();
    expect(data.open.map(s => s.rootCause.label)).toEqual(['Worn part']);
    expect(data.dismissed).toBe(1);
    // Another failure does not bring it back
    await fixed(line1, 'Crooked cookies', 'belt_wear', 0);
    expect((await suggestions()).open.map(s => s.rootCause.label)).toEqual(['Worn part']);
  });

  test('added to a PM check: it leaves the suggestions, and four weeks later says whether the cause came back less', async () => {
    // A question is added to a PM check (a plan of the kind "pm") from the suggestion
    const plan = await admin.post('/api/checks/plans').send({ name: 'Wrappers', kind: 'pm', fields: [{ name: 'Clean the jaws', type: 'pass_fail' }], when: { every: 'week' } });
    expect(plan.status).toBe(201);
    const planId = plan.body.data._id;
    const res = await admin.post('/api/pm/suggestions/added').send({ lineId: String(line3._id), rootCause: options.rootCause, planId });
    expect(res.status).toBe(200);

    let data = await suggestions();
    expect(data.open).toEqual([]);
    expect(data.added).toEqual([expect.objectContaining({ timesBefore: 5, settled: false, timesNow: null, plan: expect.objectContaining({ name: 'Wrappers' }), line: expect.objectContaining({ name: 'Line 3' }) })]);

    // Four weeks on: the five old fixes are five weeks older, and the cause came back once
    const line3Id = new mongoose.Types.ObjectId(line3._id);
    await Issue().collection.updateMany({ line: line3Id }, [{ $set: { createdAt: { $subtract: ['$createdAt', 30 * DAY] }, resolvedAt: { $subtract: ['$resolvedAt', 30 * DAY] } } }]);
    await mongoose.model('PMSuggestion').collection.updateOne({ line: line3Id }, { $set: { at: new Date(Date.now() - 29 * DAY) } });
    await fixed(line3, 'Product jam', options.rootCause, 6);
    data = await suggestions();
    expect(data.added[0]).toMatchObject({ timesBefore: 5, settled: true, timesNow: 1 });
    // It is answered, so it is not suggested again however often it returns
    expect(data.open).toEqual([]);
  });

  test('bad input is refused, and only someone who manages checks may ask', async () => {
    expect((await admin.post('/api/pm/suggestions/dismiss').send({ lineId: 'nope', rootCause: 'x' })).status).toBe(400);
    expect((await admin.post('/api/pm/suggestions/added').send({ lineId: String(line1._id), rootCause: 'scale_drift', planId: '000000000000000000000000' })).status).toBe(404);
    const viewer = await createAgentWithPermissions(app, ['VIEW_CHECKS'], { email: 'pm.viewer@test.local', roleKey: 'pm_viewer' });
    expect((await viewer.get('/api/pm/suggestions')).status).toBe(403);
    expect((await viewer.post('/api/pm/suggestions/dismiss').send({ lineId: String(line1._id), rootCause: 'scale_drift' })).status).toBe(403);
  });

  test('with preventive maintenance switched off, nothing is suggested', async () => {
    await admin.put('/api/plant-settings/modules').send({ modules: { pm: false } });
    const off = await admin.get('/api/pm/suggestions');
    expect([off.status, off.body.code]).toEqual([403, 'MODULE_DISABLED']);
    await admin.put('/api/plant-settings/modules').send({ modules: { pm: true } });
  });
});
