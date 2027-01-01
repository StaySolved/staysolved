// tests/inactive.test.js
// "Inactive" never means "deleted". An update with isActive false once deleted
// the record on eight routes, and isActive true could never bring it back (a deleted record
// is not found). Two had a switch on screen: a PLC gateway's "Active" and the eye beside a
// Merlin knowledge entry. Those two are real switches now. On the rest the update no
// longer removes anything: a record is removed by DELETE, with that route's own checks.

const request = require('supertest');
const { startTestApp, stopTestApp, createAdminAgent, createAgentWithPermissions } = require('./helpers/testApp');
const { expectStatus } = require('./helpers/fixtures');
const { llmRouter } = require('../services/llm');
const { getMerlinKnowledge, invalidateCache } = require('../services/merlinKnowledgeLoader');
const User = require('../models/User');

let app;
let admin;

beforeAll(async () => {
  app = await startTestApp();
  admin = await createAdminAgent(app);
  // Merlin is on only while an AI provider is there; this one is never asked anything
  llmRouter.registerProvider('openai', { providerName: 'openai' });
  await expectStatus(await admin.put('/api/plant-settings/modules').send({ modules: { plc: true } }), 200);
});
afterAll(async () => {
  llmRouter.providers.clear();
  await stopTestApp();
});

describe('a PLC gateway', () => {
  // What the gateway program sends every few seconds
  const asGateway = (id, token) => request(app).post(`/api/plc/gateways/${id}/heartbeat`).set('X-Gateway-ID', id).set('X-Gateway-Token', token).send({ uptimeSeconds: 60, signalCount: 1 });
  const listed = async id => ((await admin.get('/api/plc/gateways')).body.data.gateways).find(g => g._id === id);

  test('switched off, it stays in the list and its program is refused; switched on, it connects again', async () => {
    const gateway = (await expectStatus(await admin.post('/api/plc/gateways').send({ name: 'Line 5 gateway', endpoint: 'opc.tcp://192.168.1.90:4840' }), 201)).body.data;
    const token = (await admin.post(`/api/plc/gateways/${gateway._id}/generate-token`).send({})).body.data.authToken;
    const signal = (await expectStatus(await admin.post('/api/plc/signals').send({ gateway: gateway._id, name: 'Running', nodeId: 'ns=4;s=GVL.Running', dataType: 'BOOL' }), 201)).body.data;
    expect((await asGateway(gateway._id, token)).status).toBe(200);
    expect(await listed(gateway._id)).toMatchObject({ isActive: true });

    await expectStatus(await admin.put(`/api/plc/gateways/${gateway._id}`).send({ isActive: false }), 200);
    expect(await listed(gateway._id)).toMatchObject({ name: 'Line 5 gateway', isActive: false, signalCounts: { total: 1 } });
    const refused = await asGateway(gateway._id, token);
    expect(refused.status).toBe(403);
    expect(refused.body.message).toMatch(/inactive/i);
    // Not counted as a gateway that has gone quiet
    expect((await admin.get('/api/plc/gateways/stats')).body.data.stats.total).toBe(0);

    await expectStatus(await admin.put(`/api/plc/gateways/${gateway._id}`).send({ isActive: true }), 200);
    expect(await listed(gateway._id)).toMatchObject({ isActive: true });
    expect((await asGateway(gateway._id, token)).status).toBe(200);
    // An update of a signal never removes it either
    await expectStatus(await admin.put(`/api/plc/signals/${signal._id}`).send({ name: 'Running', isActive: false }), 200);
    expect(JSON.stringify((await admin.get('/api/plc/signals')).body.data)).toContain(signal._id);
  });
});

describe('a Merlin knowledge entry', () => {
  const entries = async () => (await expectStatus(await admin.get('/api/ai/knowledge'), 200)).body.data.entries;
  const readByMerlin = async () => { invalidateCache(); return (await getMerlinKnowledge()).map(entry => entry.key); };

  test('switched off, Merlin stops reading it and it stays in the list; switched on, Merlin reads it again', async () => {
    const made = await admin.post('/api/ai/knowledge').send({
      key: 'oven_startup', title: 'Oven start-up', content: 'The oven needs 40 minutes to reach temperature.', category: 'operations'
    });
    expect(made.status).toBeLessThan(300);
    const { entry } = made.body.data;
    expect(await readByMerlin()).toContain('oven_startup');

    await expectStatus(await admin.put(`/api/ai/knowledge/${entry._id}`).send({ isActive: false }), 200);
    expect((await entries()).find(e => e._id === entry._id)).toMatchObject({ title: 'Oven start-up', isActive: false });
    expect(await readByMerlin()).not.toContain('oven_startup');

    await expectStatus(await admin.put(`/api/ai/knowledge/${entry._id}`).send({ isActive: true }), 200);
    expect((await entries()).find(e => e._id === entry._id)).toMatchObject({ isActive: true });
    expect(await readByMerlin()).toContain('oven_startup');

    // Deleted, it is gone
    await expectStatus(await admin.delete(`/api/ai/knowledge/${entry._id}`), 200);
    expect((await entries()).some(e => e._id === entry._id)).toBe(false);
    expect(await readByMerlin()).not.toContain('oven_startup');
  });

  test('a built-in entry that was switched off is not added a second time', async () => {
    await expectStatus(await admin.post('/api/ai/knowledge/seed').send({}), 200);
    const [first] = await entries();
    await expectStatus(await admin.put(`/api/ai/knowledge/${first._id}`).send({ isActive: false }), 200);
    const again = await expectStatus(await admin.post('/api/ai/knowledge/seed').send({}), 200);
    expect(again.body.data.created).toBe(0);
    expect((await entries()).filter(e => e.key === first.key)).toHaveLength(1);
  });
});

describe('an update that says isActive false removes nothing', () => {
  test('a role people hold stays theirs', async () => {
    await createAgentWithPermissions(app, ['VIEW_LINES'], { email: 'holder@test.local' });
    const holder = await User.findOne({ email: 'holder@test.local' });
    const roleId = String(holder.dynamicRole);
    // The DELETE refuses it, and the update used to be the way round that
    expect((await admin.delete(`/api/rbac/roles/${roleId}`)).status).toBeGreaterThanOrEqual(400);
    await admin.put(`/api/rbac/roles/${roleId}`).send({ isActive: false });
    const roles = (await admin.get('/api/rbac/roles').query({ limit: 100 })).body.data.roles;
    expect(roles.some(role => role._id === roleId)).toBe(true);
    expect((await User.findOne({ email: 'holder@test.local' }).populate('dynamicRole')).dynamicRole).not.toBeNull();
  });

  test('a PM check that is switched off stays, with its tasks', async () => {
    // (PM is a kind of check: services/checkService.js)
    const plan = (await expectStatus(await admin.post('/api/checks/plans').send({ name: 'Mixer PM', kind: 'pm', fields: [{ name: 'Grease the mixer bearings', type: 'pass_fail' }], when: { every: 'week' } }), 201)).body.data;
    await expectStatus(await admin.put(`/api/checks/plans/${plan._id}`).send({ ...plan, place: null, isActive: false }), 200);
    const all = (await admin.get('/api/checks/plans?all=true')).body.data.plans;
    expect(all.find(one => one.name === 'Mixer PM')).toMatchObject({ isActive: false, fields: [expect.objectContaining({ name: 'Grease the mixer bearings' })] });
  });
});
