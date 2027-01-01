// tests/out.test.js
// The plant's numbers out (routes/out.js): read-only tokens that end by themselves, a
// narrow set of addresses, the token person's own permissions, off until switched on.

const { startTestApp, stopTestApp, createAdminAgent, createAgentWithPermissions, starter } = require('./helpers/testApp');
const { expectStatus, createLine, reportIssue } = require('./helpers/fixtures');
const request = require('supertest');

let app;
let admin;
let operator;
let line;
let supervisorId;
let operatorId;
const data = res => res.body.data;
const User = require('../models/User');
const idOf = async email => String((await User.findOne({ email }).lean())._id);
const out = (path, token) => request(app).get(`/api/out/data/${path}`).set('Authorization', `Bearer ${token}`);
const switchOn = on => admin.put('/api/plant-settings/options').send({ options: { apiTokens: on } });

beforeAll(async () => {
  app = await startTestApp();
  admin = await createAdminAgent(app);
  operator = await createAgentWithPermissions(app, starter('operator'), { email: 'out-op@test.local', roleKey: 'out_operator' });
  await createAgentWithPermissions(app, starter('supervisor'), { email: 'out-sup@test.local', roleKey: 'out_supervisor' });
  supervisorId = await idOf('out-sup@test.local');
  operatorId = await idOf('out-op@test.local');
  line = await createLine(admin, 'Out Line');
  await reportIssue(operator, line._id, { description: 'Belt slipping' });
});
afterAll(async () => { delete process.env.DEMO_MODE; await stopTestApp(); });

test('it is off until the plant switches it on, and only whoever manages the tokens makes one', async () => {
  expect((await admin.get('/api/out/tokens')).body.code).toBe('OPTION_OFF');
  expect((await admin.post('/api/out/tokens').send({ userId: supervisorId, days: 30 })).body.code).toBe('OPTION_OFF');
  await expectStatus(await switchOn(true), 200);
  await expectStatus(await operator.get('/api/out/tokens'), 403);
  await expectStatus(await operator.post('/api/out/tokens').send({ userId: operatorId, days: 30 }), 403);
  const listed = data(await expectStatus(await admin.get('/api/out/tokens'), 200));
  expect(listed).toMatchObject({ tokens: [], maxDays: 366 });
  expect(listed.addresses).toEqual(['/api/out/data/numbers', '/api/out/data/line-year', '/api/out/data/issues', '/api/out/data/checks-trends', '/api/out/data/lines']);
});

test('a token is made for a person with a last day, shown once and kept as a hash', async () => {
  await expectStatus(await admin.post('/api/out/tokens').send({ userId: supervisorId }), 400);
  await expectStatus(await admin.post('/api/out/tokens').send({ userId: supervisorId, days: 400 }), 400);
  await expectStatus(await admin.post('/api/out/tokens').send({ userId: 'nobody', days: 30 }), 400);
  const made = data(await expectStatus(await admin.post('/api/out/tokens').send({ userId: supervisorId, label: 'Monthly report', days: 30 }), 201));
  expect(made.token).toMatch(/^ssc_[0-9a-f]{64}$/);
  expect(made.record).toMatchObject({ label: 'Monthly report', hint: made.token.slice(-4), revokedAt: null });
  expect(new Date(made.record.expiresAt).getTime()).toBeGreaterThan(Date.now() + 29 * 24 * 3600 * 1000);
  const listed = data(await admin.get('/api/out/tokens')).tokens;
  expect(JSON.stringify(listed)).not.toContain(made.token);
  const kept = await require('../models/ConnectorToken').findById(made.record._id).select('+tokenHash').lean();
  expect(kept.tokenHash).toMatch(/^sha256:/);
  expect(kept.kind).toBe('api');
});

describe('with a token', () => {
  let token;
  let operatorToken;
  beforeAll(async () => {
    token = data(await admin.post('/api/out/tokens').send({ userId: supervisorId, days: 7 })).token;
    operatorToken = data(await admin.post('/api/out/tokens').send({ userId: operatorId, days: 7 })).token;
  });

  test('the numbers are read as that person: the same as the page, as JSON or as a spreadsheet', async () => {
    const numbers = await out('numbers?days=7', token);
    expect(numbers.status).toBe(200);
    expect(numbers.body.data.numbers.find(one => one.key === 'openCalls').value).toBe(1);
    expect(numbers.body.data).toEqual(data(await admin.get('/api/numbers').query({ days: 7 })));
    const sheet = await out('numbers?format=csv', token);
    expect(sheet.headers['content-type']).toMatch(/text\/csv/);
    expect(sheet.text.split('\r\n')[0]).toBe('key,says,unit,value,before,target,meets');
    expect(sheet.text).toContain('openCalls,Problems open now,count,1');
    const lines = await out('lines', token);
    expect(lines.body.data.lines.map(one => one.name)).toContain('Out Line');
    expect((await out(`line-year?lineId=${line._id}`, token)).body.data.months).toHaveLength(12);
    expect((await out('issues', token)).body.data.summary.issues).toBe(1);
  });

  test('it opens nothing else: no other address, no writing, no way into the rest of the app', async () => {
    expect((await out('users', token)).status).toBe(404);
    expect((await out('constructor', token)).status).toBe(404);
    expect((await request(app).post('/api/out/data/numbers').set('Authorization', `Bearer ${token}`).send({})).status).toBe(404);
    // The token is not a sign-in: the app's own addresses do not take it
    expect((await request(app).get('/api/numbers').set('Authorization', `Bearer ${token}`)).status).toBe(401);
    expect((await request(app).get('/api/lines').set('Authorization', `Bearer ${token}`)).status).toBe(401);
    // ...and it is not a connector token
    expect((await request(app).post('/api/mcp').set('Authorization', `Bearer ${token}`).send({})).status).toBeGreaterThanOrEqual(400);
    expect((await out('numbers', 'ssc_' + '0'.repeat(64))).status).toBe(401);
    expect((await request(app).get('/api/out/data/numbers')).status).toBe(401);
  });

  test('it has that person\'s permissions today: an operator\'s token reads the lines and not the analytics', async () => {
    expect((await out('lines', operatorToken)).status).toBe(200);
    expect((await out('numbers', operatorToken)).status).toBe(403);
    expect((await out('issues', operatorToken)).status).toBe(403);
  });

  test('every read is in the audit log', async () => {
    await new Promise(resolve => setTimeout(resolve, 300));
    const AuditLog = require('../models/AuditLog');
    const calls = await AuditLog.find({ entityType: 'ApiTokenCall' }).lean();
    expect(calls.length).toBeGreaterThanOrEqual(4);
    expect(calls.map(call => call.entityName)).toEqual(expect.arrayContaining(['numbers', 'lines', 'line-year', 'issues']));
  });

  test('it stops when it is taken back, on its last day, when the plant switches this off, and on the demo', async () => {
    const tokens = data(await admin.get('/api/out/tokens')).tokens;
    const mine = tokens.find(one => one.hint === operatorToken.slice(-4));
    await expectStatus(await admin.delete(`/api/out/tokens/${mine._id}`), 200);
    expect((await out('lines', operatorToken)).status).toBe(401);
    // Past its last day
    const ConnectorToken = require('../models/ConnectorToken');
    const supervisors = tokens.find(one => one.hint === token.slice(-4));
    await ConnectorToken.updateOne({ _id: supervisors._id }, { $set: { expiresAt: new Date(Date.now() - 1000) } });
    expect((await out('numbers', token)).status).toBe(401);
    await ConnectorToken.updateOne({ _id: supervisors._id }, { $set: { expiresAt: new Date(Date.now() + 3600 * 1000) } });
    expect((await out('numbers', token)).status).toBe(200);
    // Switched off for the plant
    await expectStatus(await switchOn(false), 200);
    expect((await out('numbers', token)).body.code).toBe('OPTION_OFF');
    await expectStatus(await switchOn(true), 200);
    // Never on the demo
    process.env.DEMO_MODE = 'true';
    expect((await out('numbers', token)).body.code).toBe('DEMO_MODE');
    delete process.env.DEMO_MODE;
    expect((await out('numbers', token)).status).toBe(200);
  });
});
