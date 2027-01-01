// tests/purchaseRequests.test.js
// Purchase requests: several items or a service, an estimated
// price, approval by amount or by kind where the plant's rules ask for it (never by the person
// who asked), ordered and received; asked for on a wait for parts, whose expected day is then
// the order's due day; bought first for a stopped line; and what was bought on the line's
// timeline.

const mongoose = require('mongoose');
const { startTestApp, stopTestApp, createAdminAgent, createAgentWithPermissions, starter } = require('./helpers/testApp');
const { createLine, reportIssue } = require('./helpers/fixtures');

let app;
let admin;
let buyer;
let approver;
let asker;
let viewer;
let line;

const data = res => res.body.data;
const rules = sent => admin.put('/api/plant-settings/rules').send({ rules: sent });
const ask = (agent, sent) => agent.post('/api/purchase-requests').send(sent);
const items = (...list) => ({ kind: 'items', items: list.map(([what, quantity, price]) => ({ what, quantity, unit: 'each', price })) });
const idOf = res => (res.body.data.issue || res.body.data)._id;
const Notice = () => mongoose.model('Notice');

beforeAll(async () => {
  app = await startTestApp();
  admin = await createAdminAgent(app);
  await admin.put('/api/plant-settings/modules').send({ modules: { purchasing: true } });
  line = await createLine(admin, 'Line Buy');
  buyer = await createAgentWithPermissions(app, ['CREATE_PURCHASE_REQUEST', 'MANAGE_PURCHASE_REQUESTS', 'VIEW_LINES'], { email: 'buyer@test.local', roleKey: 'pr_buyer' });
  approver = await createAgentWithPermissions(app, ['CREATE_PURCHASE_REQUEST', 'APPROVE_PURCHASE_REQUESTS', 'VIEW_LINES'], { email: 'approver@test.local', roleKey: 'pr_approver' });
  asker = await createAgentWithPermissions(app, [...starter('technician'), 'CREATE_PURCHASE_REQUEST'], { email: 'asker@test.local', roleKey: 'pr_asker' });
  viewer = await createAgentWithPermissions(app, ['VIEW_LINES'], { email: 'viewer@test.local', roleKey: 'pr_viewer' });
});
afterAll(stopTestApp);

test('with no approval asked for, a request is ready to order, then ordered and received, and the person who asked is told', async () => {
  const made = await ask(asker, { ...items(['Seal kit 40 mm', 2, 85.5], ['O-ring 12 mm', 10, 0.4]), why: 'Leaks at the filler', urgency: 'this_week' });
  expect(made.status).toBe(201);
  const request = data(made);
  expect(request).toMatchObject({ state: 'approved', estimate: 175, says: 'Seal kit 40 mm, O-ring 12 mm', toApprove: false });
  expect(request.number).toMatch(/^PR\d{6}-\d{4}$/);
  const second = data(await ask(asker, items(['Glue', 1])));
  expect(Number(second.number.slice(-4))).toBe(Number(request.number.slice(-4)) + 1);

  // Only whoever buys orders and receives it; it is ordered once it is approved
  expect((await asker.put(`/api/purchase-requests/${request._id}/order`).send({})).status).toBe(403);
  const ordered = await buyer.put(`/api/purchase-requests/${request._id}/order`).send({ vendor: 'Seal Supply', number: 'PO-4471', due: '2026-12-02' });
  expect(data(ordered)).toMatchObject({ state: 'ordered', order: { vendor: 'Seal Supply', number: 'PO-4471' } });
  expect((await buyer.put(`/api/purchase-requests/${request._id}/order`).send({})).status).toBe(409);
  const received = await buyer.put(`/api/purchase-requests/${request._id}/receive`).send({ where: 'Stores, shelf B4' });
  expect(data(received)).toMatchObject({ state: 'received', received: { where: 'Stores, shelf B4' } });
  await new Promise(resolve => setTimeout(resolve, 300));
  const told = await Notice().findOne({ event: 'purchase.arrived' }).lean();
  expect(told).toMatchObject({ title: expect.stringContaining('Seal kit 40 mm'), body: 'Put at Stores, shelf B4' });
});

test('what is asked for is checked: something to buy, how many, the plant\'s units and urgency', async () => {
  expect((await ask(asker, { kind: 'items', items: [] })).status).toBe(400);
  expect((await ask(asker, { kind: 'items', items: [{ what: 'Bolt', quantity: 0 }] })).status).toBe(400);
  expect((await ask(asker, { kind: 'items', items: [{ what: 'Bolt', quantity: 4, unit: 'barrels' }] })).status).toBe(400);
  expect((await ask(asker, { ...items(['Bolt', 4]), urgency: 'yesterday' })).status).toBe(400);
  expect((await ask(asker, { kind: 'service', service: {} })).status).toBe(400);
  expect((await ask(viewer, items(['Bolt', 4]))).status).toBe(403);
});

describe('where the plant asks for approval', () => {
  beforeAll(() => rules({ purchaseApproval: true, purchaseApproveAbove: 500, purchaseApproveServices: true }));
  afterAll(() => rules({ purchaseApproval: false }));

  test('it goes by amount, by kind, and waits where there is no estimate', async () => {
    expect(data(await ask(asker, items(['Fuse', 2, 100]))).state).toBe('approved');
    expect(data(await ask(asker, items(['Motor', 1, 900]))).approval).toMatchObject({ needed: true, why: 'amount' });
    expect(data(await ask(asker, items(['Mystery part', 1]))).approval).toMatchObject({ needed: true, why: 'no_estimate' });
    const service = data(await ask(asker, { kind: 'service', service: { what: 'Rewind the infeed motor', price: 120, backBy: '2026-12-10' } }));
    expect(service).toMatchObject({ state: 'asked', estimate: 120, approval: { needed: true, why: 'service' } });
  });

  test('someone else approves or refuses it; a refusal says why, and the person who asked is told', async () => {
    const own = data(await ask(approver, items(['Gearbox', 1, 2000])));
    expect((await approver.put(`/api/purchase-requests/${own._id}/approve`)).status).toBe(403);
    const request = data(await ask(asker, items(['Gearbox', 1, 2000])));
    expect((await asker.put(`/api/purchase-requests/${request._id}/approve`)).status).toBe(403);
    // To approve, for whoever approves; not ready to order before
    const waiting = data(await approver.get('/api/purchase-requests').query({ view: 'toApprove' })).requests;
    expect(waiting.map(one => one._id)).toContain(request._id);
    expect((await buyer.put(`/api/purchase-requests/${request._id}/order`).send({})).status).toBe(409);
    expect((await approver.put(`/api/purchase-requests/${request._id}/refuse`).send({})).status).toBe(400);
    const refused = data(await approver.put(`/api/purchase-requests/${request._id}/refuse`).send({ why: 'Use the spare from Line 2' }));
    expect(refused).toMatchObject({ state: 'refused', approval: { refused: 'Use the spare from Line 2' } });
    await new Promise(resolve => setTimeout(resolve, 300));
    expect(await Notice().findOne({ event: 'purchase.refused', body: 'Use the spare from Line 2' }).lean()).not.toBeNull();

    const next = data(await ask(asker, items(['Gearbox', 1, 2000])));
    expect(data(await approver.put(`/api/purchase-requests/${next._id}/approve`))).toMatchObject({ state: 'approved', toApprove: false });
    // Waiting for me: the buyer has it to order
    expect(data(await buyer.get('/api/waiting')).purchases.toOrder.map(one => one._id)).toContain(next._id);
  });
});

describe('on a wait for parts', () => {
  let issueId;
  const issueUrl = (action = '') => `/api/lines/${line._id}/issues/${issueId}${action}`;

  beforeAll(async () => {
    issueId = idOf(await reportIssue(admin, line._id, { description: 'Filler seal leaks' }));
    await asker.put(issueUrl()).send({ status: 'in_progress' });
  });

  test('is asked for only while the issue waits, and is for its line', async () => {
    const early = await ask(asker, { ...items(['Seal kit', 1, 80]), issue: issueId });
    expect(early.status).toBe(409);
    expect((await asker.post(issueUrl('/waiting-for-parts')).send({ note: 'Seal kit' })).status).toBe(200);
    const request = data(await ask(asker, { ...items(['Seal kit', 1, 80]), issue: issueId }));
    expect(String(request.for._id)).toBe(String(line._id));
    // Anyone who sees the lines reads the requests on the wait, and no others
    expect(data(await viewer.get('/api/purchase-requests').query({ issue: issueId })).requests.map(one => one._id)).toEqual([request._id]);
    expect(data(await viewer.get('/api/purchase-requests')).requests).toEqual([]);
    // Ordered with a day it is due: the wait expects it then
    await buyer.put(`/api/purchase-requests/${request._id}/order`).send({ vendor: 'Seal Supply', due: '2026-12-03T15:00:00.000Z' });
    const issue = await mongoose.model('Issue').findById(issueId).lean();
    expect(issue.partsWait.waits.at(-1).expectedAt.toISOString()).toBe('2026-12-03T15:00:00.000Z');
    // Received: on the line's timeline, with where it was put
    await buyer.put(`/api/purchase-requests/${request._id}/receive`).send({ where: 'Line Buy, by the filler' });
    const today = require('../config/timezone.config').plantToday();
    const events = data(await admin.get('/api/timeline').query({ lineId: String(line._id), startDate: today, endDate: today, eventTypes: 'purchases' })).events;
    expect(events).toEqual([expect.objectContaining({ category: 'purchase', titleKey: 'bought', titleValues: expect.objectContaining({ what: 'Seal kit' }), description: expect.stringContaining('Put at Line Buy, by the filler') })]);
  });

  test('is bought first for a stopped line, and approved afterwards', async () => {
    await rules({ purchaseApproval: true, purchaseApproveAbove: 0 });
    const running = await ask(asker, { ...items(['Belt', 1, 40]), issue: issueId, bought: true });
    expect(running.status).toBe(403);
    await mongoose.model('Issue').updateOne({ _id: issueId }, { $set: { lineState: 'stopped' } });
    const bought = data(await ask(asker, { ...items(['Belt', 1, 40]), issue: issueId, bought: true }));
    expect(bought).toMatchObject({ state: 'ordered', toApprove: true, approval: { afterBuying: true } });
    expect(data(await approver.put(`/api/purchase-requests/${bought._id}/approve`))).toMatchObject({ state: 'ordered', toApprove: false });
    await rules({ purchaseApproval: false });
  });
});

test('the person who asked calls it off before it is ordered; nobody else but whoever buys', async () => {
  const request = data(await ask(asker, items(['Gloves', 5, 2])));
  const other = await createAgentWithPermissions(app, ['CREATE_PURCHASE_REQUEST'], { email: 'other.asker@test.local', roleKey: 'pr_other' });
  expect((await other.put(`/api/purchase-requests/${request._id}/cancel`).send({})).status).toBe(403);
  expect((await other.get(`/api/purchase-requests/${request._id}`)).status).toBe(403);
  expect(data(await other.get('/api/purchase-requests')).requests).toEqual([]);
  expect(data(await asker.put(`/api/purchase-requests/${request._id}/cancel`).send({ why: 'Found some' }))).toMatchObject({ state: 'cancelled', cancelled: { why: 'Found some' } });
  const ordered = data(await ask(asker, items(['Gloves', 5, 2])));
  await buyer.put(`/api/purchase-requests/${ordered._id}/order`).send({});
  expect((await asker.put(`/api/purchase-requests/${ordered._id}/cancel`).send({})).status).toBe(409);
});
