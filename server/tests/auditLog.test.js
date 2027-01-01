// tests/auditLog.test.js
// The trail's reader (routes/auditLog.js): part of the core, so it answers whatever is
// switched on; who may read it and who may take it out; what a record says.

const { startTestApp, stopTestApp, createAdminAgent, createAgentWithPermissions } = require('./helpers/testApp');

let app;
let admin;
let reader;
const logs = async (agent, query = '') => (await agent.get(`/api/audit-log${query}`)).body.data.logs;
/** The audit log is written after the answer is sent: wait for a record to arrive */
const until = async (found) => {
  for (let tries = 0; tries < 30; tries++) {
    const hit = await found();
    if (hit) return hit;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  return null;
};

beforeAll(async () => {
  app = await startTestApp();
  admin = await createAdminAgent(app);
  reader = await createAgentWithPermissions(app, ['VIEW_AUDIT_LOG'], { email: 'reader@test.local', roleKey: 'trail_reader' });
  // Something to read: a plant-wide choice is switched on, then off again
  await admin.put('/api/plant-settings/options').send({ options: { activityStats: true } });
  await admin.put('/api/plant-settings/options').send({ options: { activityStats: false } });
});
afterAll(stopTestApp);

test('a change is in the trail with who made it, what it was and what it was before', async () => {
  const record = await until(async () => (await logs(reader, '?search=Plant Choices')).find(l => l.after?.options?.activityStats === true));
  expect(record).toMatchObject({
    action: 'UPDATE', category: 'system', entityType: 'PlantSettings', entityName: 'Plant Choices',
    performedByName: 'test_admin', before: { options: { activityStats: false } }, after: { options: { activityStats: true } }
  });
  expect(new Date(record.createdAt).getTime()).toBeGreaterThan(Date.now() - 60000);
});

test('it is part of the core: it reads while the compliance module is off', async () => {
  expect((await admin.get('/api/plant-settings')).body.data.settings.modules.compliance).toBe(false);
  expect((await reader.get('/api/audit-log')).status).toBe(200);
  expect((await admin.get('/api/compliance/login-history')).status).toBe(403);
});

test('it is filtered by action, category, date and words, newest first, a page at a time', async () => {
  await until(async () => (await logs(reader, '?search=Plant Choices')).length >= 2);
  const all = await logs(reader);
  expect(all.map(l => new Date(l.createdAt).getTime())).toEqual(all.map(l => new Date(l.createdAt).getTime()).sort((a, b) => b - a));
  expect((await logs(reader, '?category=system')).every(l => l.category === 'system')).toBe(true);
  expect((await logs(reader, '?action=UPDATE&category=system')).length).toBeGreaterThanOrEqual(2);
  expect(await logs(reader, '?search=No such thing anywhere')).toEqual([]);
  expect(await logs(reader, '?startDate=2020-01-01&endDate=2020-01-02')).toEqual([]);
  const page = (await reader.get('/api/audit-log?limit=1')).body.data;
  expect([page.logs.length, page.pagination.total >= 2]).toEqual([1, true]);
  // A filter the app does not have is refused, not ignored
  expect((await reader.get('/api/audit-log?action=NOT_AN_ACTION')).status).toBe(400);
});

test('the filters offer every action and category the app records', async () => {
  const { actions, categories } = (await reader.get('/api/audit-log/choices')).body.data;
  const { AUDIT_ACTION, AUDIT_CATEGORY } = require('../constants/statusEnums');
  expect(actions).toEqual(AUDIT_ACTION.values);
  expect(categories).toEqual(AUDIT_CATEGORY.values);
  expect(actions).toEqual(expect.arrayContaining(['CREATE', 'UPDATE', 'DELETE', 'LOGIN']));
});

test('reading it needs its own permission, and taking it out needs another', async () => {
  const operator = await createAgentWithPermissions(app, ['VIEW_LINES'], { email: 'operator@test.local', roleKey: 'trail_operator' });
  expect((await operator.get('/api/audit-log')).status).toBe(403);
  expect((await operator.get('/api/audit-log/choices')).status).toBe(403);
  const range = '?startDate=2020-01-01&endDate=2100-01-01';
  expect((await reader.get(`/api/audit-log/export${range}&format=csv`)).status).toBe(403);

  const exporter = await createAgentWithPermissions(app, ['VIEW_AUDIT_LOG', 'EXPORT_AUDIT_LOG'], { email: 'exporter@test.local', roleKey: 'trail_exporter' });
  const csv = await exporter.get(`/api/audit-log/export${range}&format=csv`);
  expect(csv.status).toBe(200);
  expect(csv.headers['content-type']).toContain('text/csv');
  const lines = csv.text.split('\r\n');
  expect(lines[0]).toBe('Timestamp,Action,Category,Entity Type,Entity Name,Performed By,Role,Is Super Admin,Reason,IP Address');
  expect(lines.some(line => line.includes(',UPDATE,system,PlantSettings,Plant Choices,test_admin,'))).toBe(true);
  // A date range is asked for
  expect((await exporter.get('/api/audit-log/export?format=csv')).status).toBe(400);
});

test('words a person typed are words in the spreadsheet, never a formula', async () => {
  // (an entry carries the name of what was changed, and anyone may have typed that name)
  await require('../models/AuditLog').create({
    action: 'UPDATE', category: 'system', entityType: 'Issue', entityName: '=HYPERLINK("https://elsewhere.example","Open")',
    performedBy: new (require('mongoose').Types.ObjectId)(), performedByName: '+Someone', metadata: { reason: '-moved, twice' }
  });
  const csv = await admin.get('/api/audit-log/export?startDate=2020-01-01&endDate=2100-01-01&format=csv');
  const line = csv.text.split('\r\n').find(one => one.includes('elsewhere.example'));
  expect(line).toContain(`,Issue,"'=HYPERLINK(""https://elsewhere.example"",""Open"")",'+Someone,`);
  expect(line).toContain(`,"'-moved, twice",`);
});

test('a sign-in says from which address and browser, one with a two-factor code too', async () => {
  const request = require('supertest');
  const totp = require('../utils/totp');
  const User = require('../models/User');
  await createAgentWithPermissions(app, ['VIEW_LINES'], { email: 'traced@test.local', roleKey: 'trail_traced' });
  const traced = await User.findOne({ email: 'traced@test.local' });
  const signIn = async (agent) => {
    const from = req => req.set('X-Forwarded-For', '10.40.0.7').set('User-Agent', 'Packing tablet');
    const first = await from(agent.post('/api/auth/login')).send({ email: 'traced@test.local', password: 'Test-Pass-123!' });
    if (!first.body.data.mfaRequired) return first;
    const { twoFactorSecret } = await User.findById(traced._id).select('+twoFactorSecret');
    return from(agent.post('/api/auth/verify-2fa')).send({ code: totp.codeAt(totp.base32Decode(twoFactorSecret), Math.floor(Date.now() / 30000)) });
  };
  const from = { ip: '10.40.0.7', userAgent: 'Packing tablet' };
  const mine = async found => until(async () => (await logs(reader, '?action=LOGIN&limit=100')).find(l => l.entityId === String(traced._id) && found(l)));

  expect((await signIn(request.agent(app))).status).toBe(200);
  expect(await mine(l => l.metadata.ip === from.ip)).toMatchObject({ performedByRole: 'trail_traced', metadata: from });

  traced.twoFactorSecret = 'JBSWY3DPEHPK3PXP';
  traced.twoFactorEnabled = true;
  await traced.save();
  expect((await signIn(request.agent(app))).status).toBe(200);
  expect(await mine(l => l.after.twoFactor)).toMatchObject({ metadata: from });
});

test('on the demo, where every visitor can read it, an entry keeps nothing about who made it', async () => {
  const AuditLog = require('../models/AuditLog');
  const entry = { action: 'UPDATE', category: 'system', entityType: 'Demo', performedByRole: 'system', performedByName: 'Visitor', metadata: { ip: '10.40.0.8', userAgent: 'A browser', reason: 'Tried it' } };
  process.env.DEMO_MODE = 'true';
  try {
    expect((await AuditLog.create(entry)).toObject().metadata).toMatchObject({ ip: null, userAgent: null, reason: 'Tried it' });
  } finally {
    delete process.env.DEMO_MODE;
  }
  expect((await AuditLog.create(entry)).toObject().metadata).toMatchObject({ ip: '10.40.0.8', userAgent: 'A browser' });
});

test('nothing in the API changes or deletes a record of the trail', async () => {
  const { listApiRoutes } = require('./helpers/routes');
  const writes = listApiRoutes().filter(r => r.path.startsWith('/audit-log') && r.method !== 'GET');
  expect(writes).toEqual([]);
});

// How long it keeps an entry is the plant's choice (the rule auditLogYears, 0 = forever)
test('old entries go only when the plant says how many years to keep them, and the trail says how many went', async () => {
  const AuditLog = require('../models/AuditLog');
  const { sweep } = require('../services/auditRetentionService');
  const me = new (require('mongoose').Types.ObjectId)();
  const at = years => new Date(Date.now() - years * 365.25 * 24 * 3600 * 1000);
  // Entries written 1, 3 and 8 years ago, straight to the collection (createdAt can't be set through the model)
  await AuditLog.collection.insertMany([1, 3, 8].map(years => ({
    action: 'UPDATE', category: 'system', entityType: 'Old', entityName: `${years} years ago`,
    performedBy: me, performedByName: 'Someone', createdAt: at(years)
  })));
  const old = async () => (await AuditLog.find({ entityType: 'Old' }).lean()).map(e => e.entityName).sort();

  // Forever by default: nothing goes
  expect(await sweep()).toMatchObject({ years: 0, removed: 0 });
  expect(await old()).toEqual(['1 years ago', '3 years ago', '8 years ago']);
  // A model delete is still refused: the sweep is the one way out
  await expect(AuditLog.deleteMany({ entityType: 'Old' })).rejects.toThrow(/immutable/);

  // Out of its limits is refused
  await expect(admin.put('/api/plant-settings/rules').send({ rules: { auditLogYears: 51 } })).resolves.toHaveProperty('status', 400);
  expect((await admin.put('/api/plant-settings/rules').send({ rules: { auditLogYears: 2 } })).status).toBe(200);
  expect(await sweep()).toMatchObject({ years: 2, removed: 2 });
  expect(await old()).toEqual(['1 years ago']);
  // The removal is itself in the trail, by the app, with how many and from when
  const said = await until(async () => AuditLog.findOne({ entityType: 'AuditLog', action: 'DELETE' }).lean());
  expect(said).toMatchObject({ performedByName: 'system', performedByRole: 'system', after: { removed: 2, years: 2 } });
  expect(said.metadata.reason).toMatch(/2 years/);

  // A second sweep finds nothing more and writes nothing
  expect(await sweep()).toMatchObject({ removed: 0 });
  expect(await AuditLog.countDocuments({ entityType: 'AuditLog', action: 'DELETE' })).toBe(1);
  await admin.put('/api/plant-settings/rules').send({ rules: { auditLogYears: 0 } });
});
