// tests/issueLists.test.js
// Issue lists don't send a line's whole history: the shift report asks
// for the dates it shows, and the line window for its active issues plus the latest
// resolved ones, with the problem counts its tiles need.

const { startTestApp, stopTestApp, createAdminAgent } = require('./helpers/testApp');
const { createLine, reportIssue, expectStatus } = require('./helpers/fixtures');
const Issue = require('../models/Issue');

let agent;
let line;
const DAY = 24 * 60 * 60 * 1000;
const issueId = res => (res.body.data.issue || res.body.data)._id;

beforeAll(async () => {
  const app = await startTestApp();
  agent = await createAdminAgent(app);
  line = await createLine(agent, 'Line Lists');
  // Three resolved issues (one reported 30 days ago) and one open
  for (const [description, daysAgo] of [['Product jam', 30], ['Product jam', 2], ['Film break', 1]]) {
    const id = issueId(await expectStatus(await reportIssue(agent, line._id, { description }), 201));
    await Issue.updateOne({ _id: id }, { status: 'resolved', resolvedAt: new Date(), createdAt: new Date(Date.now() - daysAgo * DAY) }, { timestamps: false });
  }
  await expectStatus(await reportIssue(agent, line._id, { description: 'Product jam' }), 201);
});

afterAll(stopTestApp);

describe('the shift report\'s issues', () => {
  test('only those reported between from and to', async () => {
    const all = (await expectStatus(await agent.get('/api/lines/issues').query({ lineIds: String(line._id) }), 200)).body.data.issues;
    expect(all).toHaveLength(4);
    const recent = (await expectStatus(await agent.get('/api/lines/issues').query({
      lineIds: String(line._id), from: new Date(Date.now() - 7 * DAY).toISOString(), to: new Date(Date.now() + DAY).toISOString()
    }), 200)).body.data.issues;
    expect(recent).toHaveLength(3);
  });

  test('refuse a date that isn\'t one', async () => {
    await expectStatus(await agent.get('/api/lines/issues').query({ lineIds: String(line._id), from: 'yesterday' }), 400);
  });
});

describe('the line window\'s issues', () => {
  test('every active issue, the latest resolved ones, and the problem counts', async () => {
    const { data } = (await expectStatus(await agent.get(`/api/lines/${line._id}/issues`).query({ resolvedLimit: 1 }), 200)).body;
    expect(data.issues.filter(i => i.status !== 'resolved')).toHaveLength(1);
    const resolved = data.issues.filter(i => i.status === 'resolved');
    expect(resolved).toHaveLength(1);
    expect(resolved[0].description).toBe('Film break');
    expect(data.resolvedTotal).toBe(3);
    expect(data.problemCounts).toEqual([{ problem: 'Product jam', count: 3 }, { problem: 'Film break', count: 1 }]);
  });

  test('problems reported equally often come in the same order every time, by name', async () => {
    const other = await createLine(agent, 'Line Ties');
    for (const description of ['Wrapper misfeed', 'Crooked cookies', 'Seal open', 'Belt off track', 'Oven too cold']) {
      await expectStatus(await reportIssue(agent, other._id, { description }), 201);
    }
    const counts = async () => (await agent.get(`/api/lines/${other._id}/issues`).query({ resolvedLimit: 1 })).body.data.problemCounts.map(p => p.problem);
    const expected = ['Belt off track', 'Crooked cookies', 'Oven too cold', 'Seal open', 'Wrapper misfeed'];
    expect(await counts()).toEqual(expected);
    expect(await counts()).toEqual(expected);
  });

  test('without resolvedLimit, the whole history as before', async () => {
    const { data } = (await expectStatus(await agent.get(`/api/lines/${line._id}/issues`), 200)).body;
    expect(data.issues).toHaveLength(4);
    expect(data.problemCounts).toBeUndefined();
  });
});

describe('the indexes behind them', () => {
  test('a line\'s issues over a period use an index, not a collection scan', async () => {
    await Issue.syncIndexes();
    const plan = await Issue.find({ line: line._id, createdAt: { $gte: new Date(Date.now() - 7 * DAY) } })
      .sort({ createdAt: -1 }).explain('queryPlanner');
    const text = JSON.stringify(plan);
    expect(text).toContain('IXSCAN');
    expect(text).not.toContain('COLLSCAN');
  });
});

