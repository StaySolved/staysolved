// tests/issueRefs.test.js
// Issues point at their problem and products by id: an unknown problem
// is refused, renaming keeps one history, a deleted name used again starts a new one, a
// product's rename reaches its quality holds, and older issues get their ids filled in.

const { startTestApp, stopTestApp, createAdminAgent } = require('./helpers/testApp');
const { createLine, expectStatus, reportRequest } = require('./helpers/fixtures');
const Issue = require('../models/Issue');
const Problem = require('../models/Problem');
const Product = require('../models/Product');
const { backfillIssueRefs } = require('../services/issueRefs');

let agent;
let line;
const idOf = res => (res.body.data.issue || res.body.data)._id;
const resolve = id => agent.put(`/api/lines/${line._id}/issues/${id}`).send({
  status: 'resolved', resolution: { rootCause: 'worn_part', actionsTaken: ['replaced_part'], additionalComments: 'Fixed it properly this time' }
});
const pareto = async () => (await expectStatus(await agent.get('/api/analytics/issues').query({ range: '30' }), 200)).body.data.byProblem;

beforeAll(async () => {
  const app = await startTestApp();
  agent = await createAdminAgent(app);
  line = await createLine(agent, 'Line Refs');
  await expectStatus(await agent.post('/api/resolution/root-causes').send({ key: 'worn_part', label: 'Worn part' }), 201);
  await expectStatus(await agent.post('/api/resolution/actions-taken').send({ key: 'replaced_part', label: 'Replaced part' }), 201);
});

afterAll(stopTestApp);

test('a problem the plant doesn\'t have is refused', async () => {
  await expectStatus(await reportRequest(agent, line._id, { description: 'Something made up' }), 400);
});

test('renaming a problem keeps one history, and its issues show the new name', async () => {
  const created = await expectStatus(await agent.post('/api/problems').send({ problemName: 'Film break' }), 201);
  const problemId = (created.body.data.problem || created.body.data)._id;
  const first = idOf(await expectStatus(await reportRequest(agent, line._id, { description: 'Film break' }), 201));
  await expectStatus(await resolve(first), 200);
  expect(String((await Issue.findById(first).lean()).problem)).toBe(String(problemId));

  await expectStatus(await agent.put(`/api/problems/${problemId}`).send({ problemName: 'Film tear' }), 200);
  expect((await Issue.findById(first).lean()).description).toBe('Film tear');
  // Reported by its id under the new name: still one bar
  await expectStatus(await reportRequest(agent, line._id, { problemId, description: 'Film tear' }), 201);
  const bars = (await pareto()).filter(b => b.key === String(problemId));
  expect(bars).toHaveLength(1);
  expect(bars[0]).toMatchObject({ label: 'Film tear', count: 2 });
});

test('a deleted name used again is a separate history', async () => {
  const old = (await expectStatus(await agent.post('/api/problems').send({ problemName: 'Seal leak' }), 201)).body.data;
  const oldId = (old.problem || old)._id;
  const issue = idOf(await expectStatus(await reportRequest(agent, line._id, { description: 'Seal leak' }), 201));
  await expectStatus(await resolve(issue), 200);
  // The app now refuses to delete a problem that has issues (tests/optionLists.test.js);
  // this is one a plant deleted before that
  await Problem.updateOne({ _id: oldId }, { $set: { deletedAt: new Date() } });
  const fresh = (await expectStatus(await agent.post('/api/problems').send({ problemName: 'Seal leak' }), 201)).body.data;
  const freshId = (fresh.problem || fresh)._id;
  await expectStatus(await reportRequest(agent, line._id, { description: 'Seal leak' }), 201);
  const bars = (await pareto()).filter(b => b.label === 'Seal leak');
  expect(bars.map(b => b.key).sort()).toEqual([String(oldId), String(freshId)].sort());
});

test('a product\'s rename reaches its quality holds, and older issues get their ids', async () => {
  const admin = await require('../models/User').findOne({ email: 'admin@test.local' });
  const product = await Product.create({ productName: 'Choc Chip 12-pack', addedBy: admin._id });
  const problem = await Problem.findOne({ problemName: 'Film tear' });
  // An issue saved before ids: names only
  const legacy = await Issue.collection.insertOne({
    description: 'Film tear', line: line._id, status: 'resolved', createdAt: new Date(), isQualityRelated: true
  });
  // Its hold is a record of its own, and keeps its products by id from the names
  const Hold = require('../models/Hold');
  const hold = await Hold.create({ issue: legacy.insertedId, line: line._id, affectedProductNames: ['Choc Chip 12-pack'] });
  await backfillIssueRefs();
  const filled = await Issue.findById(legacy.insertedId).lean();
  expect(String(filled.problem)).toBe(String(problem._id));
  expect(hold.affectedProducts.map(String)).toEqual([String(product._id)]);

  await expectStatus(await agent.put(`/api/products/${product._id}`).send({ productName: 'Choc Chip 12 pack', associatedToolings: [], associatedLines: [] }), 200);
  expect((await Hold.findById(hold._id).lean()).affectedProductNames).toEqual(['Choc Chip 12 pack']);
});
