// tests/compliance.test.js
// Security and records: the reports read; a retention policy is added and changed with an
// electronic signature; an access review covers people, tokens and tablets, and a signed
// "revoke" takes a token away; and the records are written whatever the switch says.

const { startTestApp, stopTestApp, createAdminAgent, createAgentWithPermissions, switchModule } = require('./helpers/testApp');

let app;
let admin;
const sign = { signature_password: 'Test-Pass-123!', signature_reason: 'Annual review of retention' };

beforeAll(async () => {
  app = await startTestApp();
  await switchModule('compliance', true);
  admin = await createAdminAgent(app);
});
afterAll(stopTestApp);

test('every report reads without error for an administrator, and is refused to others', async () => {
  for (const path of ['/api/compliance/user-access-report', '/api/compliance/password-expiry-report',
    '/api/compliance/login-history', '/api/compliance/retention-status', '/api/compliance/encryption-status',
    '/api/security-events', '/api/security-events/summary', '/api/access-reviews', '/api/access-reviews/dashboard',
    '/api/data-classification/summary', '/api/security-incidents']) {
    const res = await admin.get(path);
    expect([path, res.status]).toEqual([path, 200]);
  }
  const operator = await createAgentWithPermissions(app, ['VIEW_LINES']);
  expect((await operator.get('/api/compliance/login-history')).status).toBe(403);
});

describe('what is encrypted: only what the server can see', () => {
  const mongoose = require('mongoose');
  const status = async (headers = {}) => (await admin.get('/api/compliance/encryption-status').set(headers)).body.data.encryption;
  afterEach(() => { process.env.S3_BUCKET = ''; jest.restoreAllMocks(); });

  test('opened over plain http, nothing says HTTPS is on; what it can\'t see is null, never "on"', async () => {
    expect(await status()).toEqual({
      database: { encryptionAtRest: null, tlsEnabled: false },
      fileStorage: { encryptionAtRest: null, provider: 'disk' },
      transport: { httpsEnabled: false, tlsVersion: null, hsts: false },
      application: { jwtSigned: true, passwordHashing: 'bcrypt', twoFactorAvailable: true }
    });
  });

  test('behind a proxy it trusts, HTTPS is on when the browser came over HTTPS', async () => {
    const { transport } = await status({ 'X-Forwarded-Proto': 'https' });
    expect(transport).toEqual({ httpsEnabled: true, tlsVersion: null, hsts: true });
  });

  test('where files are kept is the storage in use, and the database\'s TLS is the connection\'s own', async () => {
    process.env.S3_BUCKET = 'plant-files';
    // (a client made for an Atlas address, never connected)
    const atlas = new mongoose.mongo.MongoClient('mongodb+srv://plant.example.net/plant');
    jest.spyOn(mongoose.connection, 'getClient').mockReturnValue(atlas);
    const { database, fileStorage } = await status();
    expect(fileStorage.provider).toBe('s3');
    expect(database.tlsEnabled).toBe(true);
  });
});

test('the security events as a spreadsheet: nothing a request held runs as a formula or starts a new cell', async () => {
  // (the address of a request is written by whoever sent it, signed in or not)
  await require('../models/SecurityEvent').create({
    eventType: 'ACCESS_DENIED', severity: 'warning', description: '=1+1', userName: '@SUM(A1)',
    requestPath: '/api/lines,=HYPERLINK("https://elsewhere.example")'
  });
  const csv = await admin.get('/api/security-events/export?format=csv');
  expect(csv.status).toBe(200);
  const lines = csv.text.split('\r\n');
  expect(lines[0]).toBe('Timestamp,Event Type,Severity,Description,User,Role,IP,Path,Acknowledged,Resolution');
  const line = lines.find(one => one.includes('elsewhere.example'));
  expect(line).toContain(",ACCESS_DENIED,warning,'=1+1,'@SUM(A1),");
  expect(line).toContain(',"/api/lines,=HYPERLINK(""https://elsewhere.example"")",No,');
});

test('a retention policy is added and changed, each with an electronic signature', async () => {
  const types = (await admin.get('/api/compliance/retention-policies/record-types')).body.data.recordTypes;
  expect(types.map(t => t.modelName)).toContain('SecurityEvent');

  // No signature, or a wrong one: refused
  expect((await admin.post('/api/compliance/retention-policies').send({ modelName: 'SecurityEvent', retentionYears: 3 })).status).toBe(400);
  expect((await admin.post('/api/compliance/retention-policies').send({ modelName: 'SecurityEvent', retentionYears: 3, signature_password: 'wrong' })).status).toBeGreaterThanOrEqual(400);
  expect((await admin.post('/api/compliance/retention-policies').send({ modelName: 'User', retentionYears: 3, ...sign })).status).toBe(400);

  const created = await admin.post('/api/compliance/retention-policies').send({ modelName: 'SecurityEvent', retentionYears: 3, regulatoryBasis: 'TISAX AL2', ...sign });
  expect(created.status).toBe(201);
  const policy = created.body.data.policy;
  // One policy per kind of record
  expect((await admin.post('/api/compliance/retention-policies').send({ modelName: 'SecurityEvent', retentionYears: 5, ...sign })).status).toBe(409);
  expect((await admin.get('/api/compliance/retention-policies/record-types')).body.data.recordTypes.map(t => t.modelName)).not.toContain('SecurityEvent');

  const changed = await admin.put(`/api/compliance/retention-policies/${policy._id}`).send({ retentionYears: 5, ...sign });
  expect(changed.status).toBe(200);
  expect(changed.body.data.policy.retentionYears).toBe(5);
  const status = (await admin.get('/api/compliance/retention-status')).body.data;
  expect(JSON.stringify(status)).toContain('Security events');
});

test('an access review covers people, tokens and tablets, and a signed revoke takes a token away', async () => {
  const mongoose = require('mongoose');
  const ConnectorToken = mongoose.model('ConnectorToken');
  const Tablet = mongoose.model('Tablet');
  const me = await mongoose.model('User').findOne({ email: { $exists: true } }).sort({ createdAt: 1 }).lean();
  const token = await ConnectorToken.create({ user: me._id, kind: 'api', label: 'Weekly spreadsheet', tokenHash: 'hash-review-1', hint: 'abcd', createdBy: me._id });
  const tablet = await Tablet.create({ name: 'Packing tablet', tokenHash: 'hash-review-2' });
  await mongoose.model('User').create({ name: 'Temp on record', noSignIn: true });

  const started = await admin.post('/api/access-reviews/initiate').send({ reviewPeriod: 'Review 2026-11', dueDate: '2026-12-31' });
  expect(started.status).toBe(200);
  const { reviews } = (await admin.get('/api/access-reviews').query({ reviewPeriod: 'Review 2026-11', limit: 200 })).body.data;
  const kinds = reviews.map(row => row.subject.kind);
  expect(kinds).toEqual(expect.arrayContaining(['person', 'token', 'tablet']));
  expect(reviews.find(row => row.subject.kind === 'token')).toMatchObject({ reviewedUserName: 'Weekly spreadsheet', accessSnapshot: { tokenKind: 'api', actsAs: me.name } });
  expect(reviews.find(row => row.subject.kind === 'tablet')).toMatchObject({ reviewedUserName: 'Packing tablet' });
  expect(reviews.find(row => row.reviewedUserName === 'Temp on record').accessSnapshot.noSignIn).toBe(true);
  // A period is reviewed once
  expect((await admin.post('/api/access-reviews/initiate').send({ reviewPeriod: 'Review 2026-11', dueDate: '2026-12-31' })).status).toBe(409);

  const row = reviews.find(one => one.subject.kind === 'token');
  expect((await admin.put(`/api/access-reviews/${row._id}`).send({ decision: 'revoke', reviewerNotes: 'Nobody uses it' })).status).toBe(200);
  expect((await admin.post(`/api/access-reviews/${row._id}/sign`).send(sign)).status).toBe(200);
  expect((await ConnectorToken.findById(token._id).lean()).revokedAt).toEqual(expect.any(Date));
  expect((await Tablet.findById(tablet._id).lean()).revokedAt).toBeNull();
});

test('the records are written with the switch off, so switching it on shows the past', async () => {
  await switchModule('compliance', false);
  const someone = await createAgentWithPermissions(app, ['VIEW_LINES'], { email: 'records.off@test.local', roleKey: 'records_off' });
  expect((await someone.get('/api/plant-settings')).status).toBe(200);
  await new Promise(resolve => setTimeout(resolve, 300));
  // A refused request is a security event; a sign-in is in the history
  expect((await someone.get('/api/compliance/password-status')).status).toBe(403);
  await new Promise(resolve => setTimeout(resolve, 300));
  const mongoose = require('mongoose');
  expect(await mongoose.model('SecurityEvent').countDocuments({ eventType: 'ACCESS_DENIED' })).toBeGreaterThan(0);
  await switchModule('compliance', true);
  const events = (await admin.get('/api/security-events').query({ eventType: 'ACCESS_DENIED' })).body.data;
  expect((events.events || events).length).toBeGreaterThan(0);
});

