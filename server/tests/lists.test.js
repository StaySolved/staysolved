// tests/lists.test.js
// The plant's lists: a list the app declares with
// its starter entries and fixed meanings, and a list the plant adds for itself.

const { startTestApp, stopTestApp, createAdminAgent, createAgentWithPermissions, starter } = require('./helpers/testApp');
const { expectStatus } = require('./helpers/fixtures');
const declared = require('../config/lists');
const listService = require('../services/listService');

let app;
let admin;
let operator;
let used = 0;
const data = res => res.body.data;
const lists = async (agent = admin) => data(await expectStatus(await agent.get('/api/lists'), 200)).lists;
const one = async (key, agent) => (await lists(agent)).find(list => list.key === key);

beforeAll(async () => {
  // A list declared for this test, as config/lists.js declares one
  declared.test_outcomes = {
    name: 'Test outcomes',
    meanings: { scrapped: 'scrapped', released: 'released' },
    starter: [{ key: 'scrap', name: 'Scrap', means: 'scrapped' }, { key: 'released', name: 'Released', names: { es: 'Liberado' }, means: 'released' }],
    uses: async entry => (entry.key === 'scrap' ? used : 0)
  };
  declared.test_of_a_module = { name: 'Only with kaizen', module: 'kaizen', starter: [{ key: 'a', name: 'A' }] };
  app = await startTestApp();
  admin = await createAdminAgent(app);
  operator = await createAgentWithPermissions(app, starter('operator'), { email: 'list-op@test.local', roleKey: 'list_operator' });
});
afterAll(async () => {
  delete declared.test_outcomes;
  delete declared.test_of_a_module;
  await stopTestApp();
});

test('a declared list starts with its entries, each with its meaning; a module\'s list shows while the module is on', async () => {
  const list = await one('test_outcomes');
  expect(list).toMatchObject({ name: 'Test outcomes', own: false, canManage: true, meanings: { scrapped: 'scrapped', released: 'released' } });
  expect(list.entries.map(entry => [entry.key, entry.name, entry.means, entry.isActive])).toEqual([['scrap', 'Scrap', 'scrapped', true], ['released', 'Released', 'released', true]]);
  expect(list.entries[1].names).toMatchObject({ es: 'Liberado' });
  // Anyone signed in reads the lists; only its managers change one
  expect((await one('test_outcomes', operator)).canManage).toBe(false);
  await expectStatus(await operator.post('/api/lists/test_outcomes/entries').send({ name: 'Mine', means: 'scrapped' }), 403);
  expect(await one('test_of_a_module')).toBeUndefined();
  await expectStatus(await admin.post('/api/lists/test_of_a_module/entries').send({ name: 'B' }), 404);
  await admin.put('/api/plant-settings/modules').send({ modules: { kaizen: true } });
  expect((await one('test_of_a_module')).entries.map(entry => entry.name)).toEqual(['A']);
});

test('the plant names its entries; each keeps a fixed meaning and a key that never changes', async () => {
  const add = body => admin.post('/api/lists/test_outcomes/entries').send(body);
  await expectStatus(await add({ name: 'Regrind' }), 400);
  await expectStatus(await add({ name: 'Regrind', means: 'melted' }), 400);
  await expectStatus(await add({ name: 'scrap', means: 'scrapped' }), 409);
  await expectStatus(await add({ name: '', means: 'scrapped' }), 400);
  const regrind = data(await expectStatus(await add({ name: 'Regrind', names: { es: 'Remolido' }, means: 'scrapped' }), 201));
  expect(regrind).toMatchObject({ key: 'regrind', name: 'Regrind', means: 'scrapped', order: 2, isActive: true });

  const renamed = data(await expectStatus(await admin.put(`/api/lists/test_outcomes/entries/${regrind._id}`).send({ name: 'Regrind and reuse' }), 200));
  expect(renamed).toMatchObject({ key: 'regrind', name: 'Regrind and reuse', means: 'scrapped' });
  await expectStatus(await admin.put(`/api/lists/test_outcomes/entries/${regrind._id}`).send({ name: 'Released' }), 409);
  await expectStatus(await admin.put(`/api/lists/test_outcomes/entries/${regrind._id}`).send({ means: 'nonsense' }), 400);
  expect(await listService.meansOf('test_outcomes', 'regrind')).toBe('scrapped');

  // A new order
  const all = (await one('test_outcomes')).entries;
  const order = [all[2]._id, all[0]._id, all[1]._id];
  expect(data(await expectStatus(await admin.put('/api/lists/test_outcomes/order').send({ order }), 200)).entries.map(entry => entry.key)).toEqual(['regrind', 'scrap', 'released']);
});

test('an entry that records use is switched off, not removed: it is no longer offered and keeps its name', async () => {
  const scrap = (await one('test_outcomes')).entries.find(entry => entry.key === 'scrap');
  used = 3;
  const refused = await admin.delete(`/api/lists/test_outcomes/entries/${scrap._id}`);
  expect(refused.status).toBe(409);
  expect(refused.body.message).toContain('3 records use "Scrap"');
  expect(data(await expectStatus(await admin.put(`/api/lists/test_outcomes/entries/${scrap._id}`).send({ isActive: false }), 200)).isActive).toBe(false);
  expect((await listService.entries('test_outcomes')).map(entry => entry.key)).toEqual(['regrind', 'released']);
  expect((await listService.byKey('test_outcomes')).get('scrap').name).toBe('Scrap');
  expect(data(await expectStatus(await admin.put(`/api/lists/test_outcomes/entries/${scrap._id}`).send({ isActive: true }), 200)).isActive).toBe(true);
  // Nothing uses it: it is removed, its key is not given out again, and the starters do not come back
  used = 0;
  await expectStatus(await admin.delete(`/api/lists/test_outcomes/entries/${scrap._id}`), 200);
  expect((await one('test_outcomes')).entries.map(entry => entry.key)).toEqual(['regrind', 'released']);
  expect(data(await expectStatus(await admin.post('/api/lists/test_outcomes/entries').send({ name: 'Scrap', means: 'scrapped' }), 201)).key).toBe('scrap_2');
});

test('a plant adds a list of its own, with entries, and renames and removes it', async () => {
  await expectStatus(await operator.post('/api/lists').send({ name: 'Suppliers' }), 403);
  await expectStatus(await admin.post('/api/lists').send({ name: '' }), 400);
  await expectStatus(await admin.post('/api/lists').send({ name: 'test outcomes' }), 409);
  const suppliers = data(await expectStatus(await admin.post('/api/lists').send({ name: 'Suppliers', names: { es: 'Proveedores' } }), 201));
  expect(suppliers).toMatchObject({ name: 'Suppliers', own: true, meanings: null, entries: [] });
  await expectStatus(await admin.post('/api/lists').send({ name: 'suppliers' }), 409);
  // An entry of a list with no meanings takes none
  const mill = data(await expectStatus(await admin.post(`/api/lists/${suppliers.key}/entries`).send({ name: 'North Mill' }), 201));
  expect(mill).toMatchObject({ key: 'north_mill', means: null });
  expect((await one(suppliers.key, operator)).entries.map(entry => entry.name)).toEqual(['North Mill']);
  // A declared list is not renamed or removed
  await expectStatus(await admin.put('/api/lists/test_outcomes').send({ name: 'Other' }), 400);
  await expectStatus(await admin.delete('/api/lists/test_outcomes'), 400);
  expect(data(await expectStatus(await admin.put(`/api/lists/${suppliers.key}`).send({ name: 'Material suppliers' }), 200)).name).toBe('Material suppliers');
  await expectStatus(await admin.delete(`/api/lists/${suppliers.key}`), 200);
  expect(await one(suppliers.key)).toBeUndefined();
  await expectStatus(await admin.get('/api/lists/own_nonsense/entries'), 404);
});
