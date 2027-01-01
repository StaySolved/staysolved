// tests/help.test.js
// The Help Center's own articles: an admin writes, orders, changes and deletes them, and
// people read the published ones.

const { startTestApp, stopTestApp, createAdminAgent, createAgentWithPermissions } = require('./helpers/testApp');

let app;
let admin;
const article = (n, extra = {}) => ({
  title: `How to change a film roll ${n}`, slug: `film-roll-${n}`, category: 'Getting Started',
  overview: 'Stop the wrapper, swap the roll, re-thread.', isPublished: true,
  steps: [{ title: 'Stop the wrapper', description: 'Press cycle stop.' }], ...extra
});
const adminList = async () => (await admin.get('/api/help/admin/articles')).body.data.articles;

beforeAll(async () => {
  app = await startTestApp();
  admin = await createAdminAgent(app);
});
afterAll(stopTestApp);

test('an admin writes articles; readers see the published ones only', async () => {
  expect((await admin.post('/api/help/admin/articles').send(article(1))).status).toBe(200);
  expect((await admin.post('/api/help/admin/articles').send(article(2, { isPublished: false }))).status).toBe(200);
  const reader = await createAgentWithPermissions(app, ['VIEW_LINES']);
  const seen = (await reader.get('/api/help/articles')).body.data;
  const titles = JSON.stringify(seen);
  expect(titles).toContain('How to change a film roll 1');
  expect(titles).not.toContain('How to change a film roll 2');
  expect((await reader.get('/api/help/articles/film-roll-1')).status).toBe(200);
  expect((await reader.post('/api/help/admin/articles').send(article(3))).status).toBe(403);
});

test('articles are put in order in one request (the route sat behind the one for a single article)', async () => {
  const [a, b] = await adminList();
  const res = await admin.put('/api/help/admin/articles/reorder').send({ category: 'Getting Started', articleIds: [b._id, a._id] });
  expect(res.status).toBe(200);
  const order = Object.fromEntries((await adminList()).map(x => [x._id, x.order]));
  expect(order[b._id]).toBeLessThan(order[a._id]);
});

test('an article is changed, then deleted for good: its address can be used again', async () => {
  const [first] = await adminList();
  const changed = await admin.put(`/api/help/admin/articles/${first._id}`).send({ ...article(9), slug: first.slug, title: 'Changing the film roll' });
  expect(changed.status).toBe(200);
  expect((await admin.delete(`/api/help/admin/articles/${first._id}`)).status).toBe(200);
  expect((await admin.get(`/api/help/admin/articles/${first._id}`)).status).toBe(404);
  expect((await admin.post('/api/help/admin/articles').send(article(9, { slug: first.slug }))).status).toBe(200);
});
