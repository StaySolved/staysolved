// tests/documents.test.js
// Document control (off by default): a file and its revisions, an article written in the
// app, and linking either to an asset.

const { startTestApp, stopTestApp, createAdminAgent, createAgentWithPermissions } = require('./helpers/testApp');

let app;
let admin;
const list = async agent => (await agent.get('/api/documents/documents/all')).body.data.documents;
const upload = (agent, text, fields = {}) => {
  const req = agent.post('/api/documents').attach('document', Buffer.from(text), 'oven-burner.txt');
  Object.entries(fields).forEach(([key, value]) => req.field(key, value));
  return req;
};

beforeAll(async () => {
  app = await startTestApp();
  admin = await createAdminAgent(app);
  await admin.put('/api/plant-settings/modules').send({ modules: { documents: true } });
});
afterAll(stopTestApp);

test('a file is uploaded, then revised: the new version is current and the old one is kept', async () => {
  const first = await upload(admin, 'Purge the chamber for 60 seconds.', { title: 'Oven burner lighting', category: 'manual' });
  expect(first.status).toBe(201);
  const v1 = first.body.data;
  expect(v1.version).toBe(1);

  const revised = await admin.post(`/api/documents/documents/${v1._id}/revision`)
    .attach('document', Buffer.from('Purge the chamber for 90 seconds.'), 'oven-burner-b.txt')
    .field('description', 'Purge time raised to 90 seconds.');
  expect(revised.status).toBe(201);
  const v2 = revised.body.data;
  expect(v2.version).toBe(2);

  // The list shows the current version only; the history has both
  const current = await list(admin);
  expect(current.map(d => d.version)).toEqual([2]);
  const versions = (await admin.get(`/api/documents/documents/${v2._id}/versions`)).body.data;
  expect(versions.map(v => v.version).sort()).toEqual([1, 2]);
});

test('an article written in the app is saved as a draft, published, and linked to an asset', async () => {
  const created = await admin.post('/api/documents/documents/authored').send({
    title: 'Changing the wrapper film roll', category: 'manual',
    overview: 'How to change a film roll without a film break.',
    steps: [{ title: 'Stop the wrapper', description: 'Press cycle stop and wait for the jaws to open.' }]
  });
  expect(created.status).toBe(201);
  const article = created.body.data;

  const published = await admin.patch(`/api/documents/documents/${article._id}/authored`).send({ isPublished: true, title: 'Changing the film roll' });
  expect(published.status).toBe(200);
  expect(published.body.data.title).toBe('Changing the film roll');

  // A plant has the app's own types from the first time they are asked for
  expect((await admin.get('/api/asset-types')).status).toBe(200);
  const type = await require('../models/AssetType').findOne({ key: 'plant' });
  const asset = await admin.post('/api/asset-tree').send({ name: 'Test plant', key: 'test_plant', assetType: String(type._id) });
  expect(asset.status).toBe(201);
  const assetId = (asset.body.data.asset || asset.body.data)._id;

  expect((await admin.post(`/api/documents/documents/${article._id}/link`).send({ assetIds: [assetId] })).status).toBe(200);
  const onAsset = (await admin.get(`/api/documents/assets/${assetId}/documents`)).body.data;
  expect(onAsset.map(d => d.title)).toEqual(['Changing the film roll']);
  expect((await admin.delete(`/api/documents/documents/${article._id}/link/${assetId}`)).status).toBe(200);
  expect((await admin.get(`/api/documents/assets/${assetId}/documents`)).body.data.length).toBe(0);
});

test('reading documents is not managing them', async () => {
  const reader = await createAgentWithPermissions(app, ['VIEW_DOCUMENTS']);
  expect((await list(reader)).length).toBeGreaterThan(0);
  expect((await upload(reader, 'x', { title: 'Mine' })).status).toBe(403);
  const [doc] = await list(admin);
  expect((await reader.delete(`/api/documents/documents/${doc._id}`)).status).toBe(403);
  expect((await admin.delete(`/api/documents/documents/${doc._id}`)).status).toBe(200);
});

test('an upload with no file, or a kind of file that is not allowed, is refused', async () => {
  expect((await admin.post('/api/documents').field('title', 'Nothing')).status).toBe(400);
  const exe = await admin.post('/api/documents').attach('document', Buffer.from('MZ'), 'tool.exe').field('title', 'Tool');
  expect(exe.status).toBe(400);
});

// Tags arrive as JSON text inside the form; text that isn't a list answered with a 500
test('tags that are not a list of words are refused, and a list is kept', async () => {
  expect((await upload(admin, 'Notes', { title: 'Bad tags', tags: 'not json' })).status).toBe(400);
  expect((await upload(admin, 'Notes', { title: 'Bad tags', tags: '{"a":1}' })).status).toBe(400);
  const good = await upload(admin, 'Notes', { title: 'Good tags', tags: '["oven","burner"]' });
  expect(good.status).toBe(201);
  expect(good.body.data.tags).toEqual(['oven', 'burner']);
});
