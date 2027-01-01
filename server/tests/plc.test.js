// tests/plc.test.js
// PLC monitoring (off by default): a gateway and its signals set up by an admin, then the
// gateway itself (signed in with its token) fetching its signals and sending values.

const request = require('supertest');
const { startTestApp, stopTestApp, createAdminAgent } = require('./helpers/testApp');
const { createLine } = require('./helpers/fixtures');

let app;
let admin;
const asGateway = (id, token) => ({
  get: path => request(app).get(path).set('X-Gateway-ID', id).set('X-Gateway-Token', token),
  post: (path, body) => request(app).post(path).set('X-Gateway-ID', id).set('X-Gateway-Token', token).send(body)
});
let endpoints = 0;
const addGateway = async (name) => {
  // Each gateway has its own PLC address
  endpoints += 1;
  const created = await admin.post('/api/plc/gateways').send({ name, endpoint: `opc.tcp://192.168.1.${50 + endpoints}:4840` });
  expect(created.status).toBe(201);
  const gateway = created.body.data;
  const token = (await admin.post(`/api/plc/gateways/${gateway._id}/generate-token`).send({})).body.data.authToken;
  return { id: gateway._id, token };
};
const addSignal = async (gateway, name, dataType, extra = {}) => {
  const res = await admin.post('/api/plc/signals').send({ gateway, name, nodeId: `ns=4;s=GVL.${name.replace(/\s/g, '')}`, dataType, ...extra });
  expect(res.status).toBe(201);
  return res.body.data;
};

beforeAll(async () => {
  app = await startTestApp();
  admin = await createAdminAgent(app);
  await admin.put('/api/plant-settings/modules').send({ modules: { plc: true } });
});
afterAll(stopTestApp);

test('a signal is created with the server\'s type names, and the form\'s old names are refused', async () => {
  const { id } = await addGateway('Line 3 gateway');
  await addSignal(id, 'Wrapper running', 'BOOL');
  await addSignal(id, 'Seal temperature', 'REAL', { unit: '°C' });
  const bad = await admin.post('/api/plc/signals').send({ gateway: id, name: 'Old name', nodeId: 'ns=4;s=GVL.Old', dataType: 'Boolean' });
  expect(bad.status).toBe(400);
});

test('the gateway fetches its own signals and sends values; an admin sees them', async () => {
  const mine = await addGateway('Line 1 gateway');
  const other = await addGateway('Line 2 gateway');
  const running = await addSignal(mine.id, 'Mixer running', 'BOOL');
  const theirs = await addSignal(other.id, 'Oven running', 'BOOL');
  const gateway = asGateway(mine.id, mine.token);

  // Its own signals only, even when it asks for another gateway's
  const listed = await gateway.get(`/api/plc/signals?gateway=${other.id}`);
  expect(listed.status).toBe(200);
  expect(listed.body.data.signals.map(s => s.name)).toEqual(['Mixer running']);

  // What the gateway program does when it starts: read its own record, say it is connected
  expect((await gateway.get(`/api/plc/gateways/${mine.id}`)).body.data.gateway.name).toBe('Line 1 gateway');
  expect([401, 403]).toContain((await gateway.get(`/api/plc/gateways/${other.id}`)).status);
  expect((await gateway.post(`/api/plc/gateways/${mine.id}/status`, { isConnected: true, error: null })).status).toBe(200);
  // A status that doesn't say connected or not is refused (it used to mark the gateway disconnected)
  expect((await gateway.post(`/api/plc/gateways/${mine.id}/status`, { status: 'connected' })).status).toBe(400);
  expect((await gateway.post(`/api/plc/gateways/${mine.id}/heartbeat`, { uptimeSeconds: 60, signalCount: 1 })).status).toBe(200);
  expect([401, 403]).toContain((await gateway.post(`/api/plc/gateways/${other.id}/heartbeat`, { uptimeSeconds: 60 })).status);
  // It can't write another gateway's signal either
  expect((await gateway.post('/api/plc/signals/values', { updates: [{ signalId: theirs._id, value: true }] })).status).toBe(403);
  expect((await gateway.post('/api/plc/signals/values', { updates: [{ signalId: running._id, value: true }] })).status).toBe(200);
  expect((await asGateway(mine.id, 'wrong-token').post('/api/plc/signals/values', { updates: [{ signalId: running._id, value: false }] })).status).toBe(401);

  const seen = (await admin.get(`/api/plc/signals/${running._id}`)).body.data.signal;
  expect(seen.currentValue.value).toBe(true);
  const history = await admin.get(`/api/plc/signals/${running._id}/history`);
  expect(history.status).toBe(200);
  // Another gateway's signal is untouched
  expect((await admin.get(`/api/plc/signals/${theirs._id}`)).body.data.signal.currentValue?.value).toBeUndefined();
});

test('a signal is assigned to a line and shows for that line; then signal and gateway are deleted', async () => {
  const { id } = await addGateway('Line 4 gateway');
  const signal = await addSignal(id, 'Wrapper jam', 'BOOL');
  const line = await createLine(admin, 'Line PLC');
  expect((await admin.put(`/api/plc/signals/${signal._id}/lines`).send({ lineIds: [line._id] })).status).toBe(200);
  const onLine = (await admin.get(`/api/plc/lines/${line._id}/signals`)).body.data.signals;
  expect(onLine.map(s => s.name)).toEqual(['Wrapper jam']);
  expect((await admin.get('/api/plc/signals/groups')).status).toBe(200);
  expect((await admin.delete(`/api/plc/signals/${signal._id}`)).status).toBe(200);
  expect((await admin.delete(`/api/plc/gateways/${id}`)).status).toBe(200);
  expect((await admin.get(`/api/plc/gateways/${id}`)).status).toBe(404);
});

describe('a signal outside its limits opens a call', () => {
  test('once it has been out long enough, once per time it goes out, of the problem it names', async () => {
    const { ensureProblem } = require('./helpers/fixtures');
    await ensureProblem('Seal too hot');
    const problem = await require('../models/Problem').findOne({ problemName: 'Seal too hot' }).lean();
    const line = await createLine(admin, 'Seal Line');
    const mine = await addGateway('Seal gateway');
    const signal = await addSignal(mine.id, 'Seal jaw temp', 'REAL', { unit: 'C' });
    await admin.put(`/api/plc/signals/${signal._id}/lines`).send({ lineIds: [line._id] });
    await admin.put(`/api/plc/signals/${signal._id}`).send({ alerts: { enabled: true, lowLimit: 150, highLimit: 200, callAfterSeconds: 120, problem: String(problem._id) } });
    const gateway = asGateway(mine.id, mine.token);
    const plcCalls = require('../services/plcCallService');
    const PLCSignal = require('../models/PLCSignal');
    const Issue = require('../models/Issue');
    const send = value => gateway.post('/api/plc/signals/values', { updates: [{ signalId: signal._id, value }] });
    const calls = () => Issue.countDocuments({ line: line._id, problem: problem._id });

    await send(210);
    const now = new Date();
    await plcCalls.watch([signal._id], now);
    expect((await PLCSignal.findById(signal._id).lean()).alerts).toMatchObject({ outSince: expect.any(Date), called: false });
    // Out, but not long enough yet
    expect(await plcCalls.watch(null, new Date(now.getTime() + 60 * 1000))).toBe(0);
    expect(await calls()).toBe(0);
    // Long enough: one call, and no second while it stays out
    expect(await plcCalls.watch(null, new Date(now.getTime() + 121 * 1000))).toBe(1);
    expect(await plcCalls.watch(null, new Date(now.getTime() + 300 * 1000))).toBe(0);
    expect(await calls()).toBe(1);
    const call = await Issue.findOne({ line: line._id, problem: problem._id }).lean();
    expect(call).toMatchObject({ description: 'Seal too hot', status: 'open', additionalComments: 'Seal jaw temp is outside its limits: 210 C' });
    // Back inside, then out again: the next time opens another
    await send(180);
    await plcCalls.watch([signal._id]);
    expect((await PLCSignal.findById(signal._id).lean()).alerts).toMatchObject({ outSince: null, called: false });
    await send(140);
    const later = new Date();
    await plcCalls.watch([signal._id], later);
    // The first call is still open: the second time adds to it, as any report of an open problem does
    expect(await plcCalls.watch(null, new Date(later.getTime() + 121 * 1000))).toBe(1);
    expect(await calls()).toBe(1);
    expect((await Issue.findOne({ line: line._id, problem: problem._id }).lean()).recurrences).toEqual([expect.objectContaining({ notes: 'Seal jaw temp is outside its limits: 140 C' })]);
  });
});

