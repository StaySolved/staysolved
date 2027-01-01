// tests/diagnosticTrees.test.js
// Diagnostic trees (off by default): a tree, its nodes and branches, reordering and deleting.

const { startTestApp, stopTestApp, createAdminAgent, createAgentWithPermissions } = require('./helpers/testApp');

let app;
let admin;
let treeId;
const tree = async () => (await admin.get(`/api/diagnostic-trees/${treeId}`)).body.data.tree;
const addNode = (node) => admin.post(`/api/diagnostic-trees/${treeId}/nodes`).send(node);

beforeAll(async () => {
  app = await startTestApp();
  admin = await createAdminAgent(app);
  await admin.put('/api/plant-settings/modules').send({ modules: { diagnostic_trees: true } });
});
afterAll(stopTestApp);

test('a tree is created, given a question with two branches, and each branch its next step', async () => {
  const created = await admin.post('/api/diagnostic-trees').send({
    name: 'Film break on the wrapper', key: 'film_break_wrapper', description: 'What to check when the film breaks.', triggerKeywords: ['film break']
  });
  expect(created.status).toBe(201);
  treeId = created.body.data.tree._id;

  expect((await addNode({ nodeId: 'q1', nodeType: 'question', label: 'Did it break right after a roll change?', order: 0 })).status).toBeLessThan(300);
  expect((await addNode({ nodeId: 'a1', parentId: 'q1', nodeType: 'action', label: 'Re-thread the film and check the splice tape.', order: 0 })).status).toBeLessThan(300);
  expect((await addNode({ nodeId: 'c1', parentId: 'q1', nodeType: 'root_cause', label: 'Film roll defect.', order: 1 })).status).toBeLessThan(300);

  // The question's answers lead to the two steps
  const linked = await admin.put(`/api/diagnostic-trees/${treeId}/nodes/q1`).send({
    nodeType: 'question', label: 'Did it break right after a roll change?',
    options: [{ label: 'Yes', targetNodeId: 'a1' }, { label: 'No', targetNodeId: 'c1' }]
  });
  expect(linked.status).toBe(200);
  const saved = await tree();
  expect(saved.nodes.length).toBe(3);
  expect(saved.nodes.find(n => n.nodeId === 'q1').options.map(o => o.targetNodeId)).toEqual(['a1', 'c1']);
});

test('nodes are reordered in one request (the route sat behind the one for a single node)', async () => {
  const res = await admin.put(`/api/diagnostic-trees/${treeId}/nodes/reorder`).send({ updates: [{ nodeId: 'a1', order: 1 }, { nodeId: 'c1', order: 0 }] });
  expect(res.status).toBe(200);
  const order = Object.fromEntries((await tree()).nodes.map(n => [n.nodeId, n.order]));
  expect(order).toMatchObject({ a1: 1, c1: 0 });
});

test('a node and then the whole tree are deleted; reading needs no write permission, changing does', async () => {
  const reader = await createAgentWithPermissions(app, ['VIEW_DIAGNOSTIC_TREES']);
  expect((await reader.get('/api/diagnostic-trees')).status).toBe(200);
  expect((await reader.post('/api/diagnostic-trees').send({ name: 'Mine', key: 'mine' })).status).toBe(403);
  expect((await reader.delete(`/api/diagnostic-trees/${treeId}`)).status).toBe(403);

  expect((await admin.delete(`/api/diagnostic-trees/${treeId}/nodes/c1`)).status).toBe(200);
  expect((await tree()).nodes.map(n => n.nodeId).sort()).toEqual(['a1', 'q1']);
  expect((await admin.delete(`/api/diagnostic-trees/${treeId}`)).status).toBe(200);
  expect((await admin.get(`/api/diagnostic-trees/${treeId}`)).status).toBe(404);
});
