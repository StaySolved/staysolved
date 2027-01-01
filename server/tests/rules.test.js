// tests/rules.test.js
// The plant's rules: the numbers the app follows,
// each with the default it had in the code, set by the plant on one page.

const { startTestApp, stopTestApp, createAdminAgent, createAgentWithPermissions, starter } = require('./helpers/testApp');
const { expectStatus, createLine, createTooling, createProduct, reportIssue, createResolutionOptions } = require('./helpers/fixtures');

let app;
let admin;
let line;
let options;
const data = res => res.body.data;
const idOf = res => (res.body.data.issue || res.body.data)._id;
const rules = async () => Object.fromEntries(data(await expectStatus(await admin.get('/api/plant-settings/rules'), 200)).rules.map(rule => [rule.key, rule]));
const set = body => admin.put('/api/plant-settings/rules').send({ rules: body });
const fixed = async (description) => {
  const id = idOf(await expectStatus(await reportIssue(admin, line._id, { description }), 201));
  await expectStatus(await admin.put(`/api/lines/${line._id}/issues/${id}`).send({ status: 'resolved', resolution: { rootCause: options.rootCause, actionsTaken: [options.actionTaken] } }), 200);
  return id;
};

beforeAll(async () => {
  app = await startTestApp();
  admin = await createAdminAgent(app);
  line = await createLine(admin, 'Rule Line');
  options = await createResolutionOptions(admin);
});
afterAll(stopTestApp);

test('each rule starts at the default the code had, and is set within its limits by whoever manages the plant\'s settings', async () => {
  expect(Object.fromEntries(Object.entries(await rules()).map(([key, rule]) => [key, rule.value]))).toEqual({
    cameBackDays: 7, seenBeforeAfter: 2, pmSuggestionTimes: 3, pmSuggestionDays: 28, idleMinutes: 15,
    passwordExpiryDays: 365, passwordHistoryCount: 5, loginMaxAttempts: 5, loginLockMinutes: 15,
    signChangeovers: true, signChecklistTemplates: true, signDispositions: false, firstPieceReason: false, auditLogYears: 0, holdPlacerMayRelease: true
  });
  expect((await rules()).cameBackDays).toMatchObject({ type: 'number', min: 1, max: 90, default: 7 });
  const operator = await createAgentWithPermissions(app, starter('operator'), { email: 'rule-op@test.local', roleKey: 'rule_operator' });
  await expectStatus(await operator.get('/api/plant-settings/rules'), 403);
  await expectStatus(await operator.put('/api/plant-settings/rules').send({ rules: { cameBackDays: 3 } }), 403);
  await expectStatus(await set({ cameBackDays: 0 }), 400);
  await expectStatus(await set({ cameBackDays: 2.5 }), 400);
  await expectStatus(await set({ holdPlacerMayRelease: 'no' }), 400);
  await expectStatus(await set({ noSuchRule: 1 }), 400);
  expect(data(await expectStatus(await set({ cameBackDays: 14 }), 200)).rules.find(rule => rule.key === 'cameBackDays').value).toBe(14);
  // The others stay as they were; a module's rules show while the module is on
  expect((await rules()).seenBeforeAfter.value).toBe(2);
  await admin.put('/api/plant-settings/modules').send({ modules: { quality: false } });
  expect((await rules()).holdPlacerMayRelease).toBeUndefined();
  await admin.put('/api/plant-settings/modules').send({ modules: { quality: true } });
});

test('"seen before" shows after as many past fixes as the plant says', async () => {
  await fixed('Belt slip');
  const again = idOf(await expectStatus(await reportIssue(admin, line._id, { description: 'Belt slip' }), 201));
  const seen = async () => data(await expectStatus(await admin.get(`/api/lines/${line._id}/issues/${again}/seen-before`), 200)).seenBefore;
  // One past fix is under the default of two
  expect(await seen()).toBeNull();
  await expectStatus(await set({ seenBeforeAfter: 1 }), 200);
  expect((await seen()).total).toBe(1);
  await expectStatus(await set({ seenBeforeAfter: 2 }), 200);
});

test('a PM task is suggested at the number of repeats the plant says', async () => {
  const suggestions = async () => data(await expectStatus(await admin.get('/api/pm/suggestions'), 200));
  await fixed('Label skew');
  // The cause was fixed twice on the line (the belt, and now the label): under the default of three
  expect((await suggestions()).open).toEqual([]);
  await expectStatus(await set({ pmSuggestionTimes: 2 }), 200);
  const now = await suggestions();
  expect(now).toMatchObject({ minTimes: 2, days: 28 });
  expect(now.open.map(one => [one.line.name, one.times])).toEqual([['Rule Line', 2]]);
  await expectStatus(await set({ pmSuggestionTimes: 3 }), 200);
});

test('a plant can ask that whoever placed a hold does not also release it', async () => {
  const tooling = await createTooling(admin, 'Rule Die', [line._id]);
  await createProduct(admin, 'Rule Cookie', [tooling._id]);
  const held = async (description) => {
    const id = idOf(await expectStatus(await reportIssue(admin, line._id, { description, isQualityRelated: 'true', qualityToolingId: tooling._id }), 201));
    await expectStatus(await admin.put(`/api/lines/${line._id}/issues/${id}/quality-hold`).send({
      productOnHold: 'yes', affectedTooling: tooling._id, affectedProductNames: ['Rule Cookie'], cleanPointDescription: 'Since 10:00', holdDetails: { holdTagNumber: 'H-1', location: 'Cage', estimatedQuantity: '10' }
    }), 200);
    return id;
  };
  // As the app was: the same person may
  const first = await held('Short weight');
  await expectStatus(await admin.put(`/api/quality/issues/${first}/disposition`).send({ status: 'released' }), 200);

  await expectStatus(await set({ holdPlacerMayRelease: false }), 200);
  const second = await held('Dark bake');
  const refused = await admin.put(`/api/quality/issues/${second}/disposition`).send({ status: 'released' });
  expect(refused.status).toBe(403);
  expect(refused.body.message).toContain('You placed this hold');
  const other = await createAgentWithPermissions(app, ['VIEW_QUALITY_DASHBOARD', 'APPROVE_QUALITY_HOLD'], { email: 'rule-qa@test.local', roleKey: 'rule_qa' });
  await expectStatus(await other.put(`/api/quality/issues/${second}/disposition`).send({ status: 'released' }), 200);
  await expectStatus(await set({ holdPlacerMayRelease: true }), 200);
});

test('a person is signed out after as many idle minutes as the plant says; the settings carry the rule to the browser', async () => {
  const UserActivitySession = require('../models/UserActivitySession');
  const User = require('../models/User');
  const person = await createAgentWithPermissions(app, starter('operator'), { email: 'rule-idle@test.local', roleKey: 'rule_idle' });
  const user = await User.findOne({ email: 'rule-idle@test.local' });
  // Their last sign of life was 10 minutes ago: inside the 15 the app starts with
  await UserActivitySession.collection.insertOne({ userId: user._id, status: 'active', startedAt: new Date(Date.now() - 20 * 60e3), lastHeartbeat: new Date(Date.now() - 10 * 60e3), sessionDate: new Date() });
  await expectStatus(await person.get('/api/auth/me'), 200);
  expect(data(await expectStatus(await person.get('/api/plant-settings'), 200)).settings.rules.idleMinutes).toBe(15);
  await expectStatus(await set({ idleMinutes: 4 }), 400);
  await expectStatus(await set({ idleMinutes: 5 }), 200);
  expect((await person.get('/api/auth/me')).status).toBe(401);
  await expectStatus(await set({ idleMinutes: 15 }), 200);
  await expectStatus(await person.get('/api/auth/me'), 200);
});

test('a sign-in starts afresh: a session left open long ago does not sign the person out again', async () => {
  const UserActivitySession = require('../models/UserActivitySession');
  const User = require('../models/User');
  const supertest = require('supertest');
  await createAgentWithPermissions(app, starter('operator'), { email: 'rule-away@test.local', roleKey: 'rule_away' });
  const user = await User.findOne({ email: 'rule-away@test.local' });
  // A browser closed without signing out, two weeks ago
  const away = new Date(Date.now() - 14 * 24 * 3600e3);
  await UserActivitySession.collection.insertOne({ userId: user._id, status: 'active', startedAt: away, lastHeartbeat: away, sessionDate: away });
  const person = supertest.agent(app);
  await expectStatus(await person.post('/api/auth/login').send({ email: 'rule-away@test.local', password: 'Test-Pass-123!' }), 200);
  await expectStatus(await person.get('/api/auth/me'), 200);
  await expectStatus(await person.get('/api/plant-settings'), 200);
  expect(await UserActivitySession.countDocuments({ userId: user._id, status: { $in: ['active', 'idle'] } })).toBe(0);
  // The heartbeat opens the new one
  await expectStatus(await person.post('/api/activity/heartbeat'), 200);
  expect(await UserActivitySession.countDocuments({ userId: user._id, status: 'active' })).toBe(1);
});

test('what is signed is the plant\'s rule: a checklist template by default, a disposition where the plant asks', async () => {
  const sign = { signature_password: 'Test-Pass-123!' };
  // (a changeover's checklist is a check of the kind "changeover")
  const template = name => ({ name, kind: 'changeover', fields: [{ name: 'Stop the line and clear all product', type: 'pass_fail', minutes: 5 }] });
  // As the app was: a checklist needs a signature
  expect((await admin.post('/api/checks/plans').send(template('Signed template'))).status).toBe(400);
  await expectStatus(await admin.post('/api/checks/plans').send({ ...template('Signed template'), ...sign }), 201);
  // Another kind of check never does
  await expectStatus(await admin.post('/api/checks/plans').send({ ...template('A PM check'), kind: 'pm' }), 201);
  // The plant says it does not: the same request goes through unsigned
  await expectStatus(await set({ signChecklistTemplates: false }), 200);
  await expectStatus(await admin.post('/api/checks/plans').send(template('Unsigned template')), 201);
  await expectStatus(await set({ signChecklistTemplates: true }), 200);

  // A disposition is not signed until the plant asks for it; then it is, with the right password
  const tooling = await createTooling(admin, 'Sign Die', [line._id]);
  await createProduct(admin, 'Sign Cookie', [tooling._id]);
  const id = idOf(await expectStatus(await reportIssue(admin, line._id, { description: 'Flat cookies', isQualityRelated: 'true', qualityToolingId: tooling._id }), 201));
  await expectStatus(await admin.put(`/api/lines/${line._id}/issues/${id}/quality-hold`).send({
    productOnHold: 'yes', affectedTooling: tooling._id, affectedProductNames: ['Sign Cookie'], cleanPointDescription: 'Since 10:00', holdDetails: { holdTagNumber: 'H-2', location: 'Cage', estimatedQuantity: '10' }
  }), 200);
  await expectStatus(await set({ signDispositions: true }), 200);
  expect((await admin.put(`/api/quality/issues/${id}/disposition`).send({ status: 'released' })).status).toBe(400);
  expect((await admin.put(`/api/quality/issues/${id}/disposition`).send({ status: 'released', signature_password: 'wrong' })).status).toBe(403);
  await expectStatus(await admin.put(`/api/quality/issues/${id}/disposition`).send({ status: 'released', ...sign }), 200);
  await expectStatus(await set({ signDispositions: false }), 200);
});

test('an account is locked after as many wrong passwords as the plant says, for as long as it says', async () => {
  const request = require('supertest');
  const User = require('../models/User');
  const atWork = await createAgentWithPermissions(app, starter('operator'), { email: 'rule-lock@test.local', roleKey: 'rule_lock' });
  await expectStatus(await set({ loginMaxAttempts: 3, loginLockMinutes: 2 }), 200);
  const wrong = () => request(app).post('/api/auth/login').send({ email: 'rule-lock@test.local', password: 'not-the-password' });
  await wrong();
  await wrong();
  expect((await User.findOne({ email: 'rule-lock@test.local' })).lockUntil).toBeFalsy();
  const third = await wrong();
  expect(third.body.message).toContain('try again in 2 minutes');
  const locked = await User.findOne({ email: 'rule-lock@test.local' });
  const minutes = (new Date(locked.lockUntil).getTime() - Date.now()) / 60000;
  expect(minutes).toBeGreaterThan(1.5);
  expect(minutes).toBeLessThanOrEqual(2);
  // Whoever was signed in works on: anyone can type a wrong password for somebody else's name
  expect((await atWork.get('/api/lines')).status).toBe(200);
  // While locked, even the right password is refused: the lock stops guessing
  const right = await request(app).post('/api/auth/login').send({ email: 'rule-lock@test.local', password: 'Test-Pass-123!' });
  expect(right.status).not.toBe(200);
  expect(right.body.message).toContain('locked');
  // An account that ended is refused all the same, signed in or not
  await User.updateOne({ email: 'rule-lock@test.local' }, { $set: { endsOn: '2020-01-01' } });
  expect((await atWork.get('/api/lines')).status).toBe(401);
  await User.updateOne({ email: 'rule-lock@test.local' }, { $unset: { endsOn: 1 } });
  // Once the lock has passed, the right password signs in
  await User.updateOne({ email: 'rule-lock@test.local' }, { $set: { lockUntil: new Date(Date.now() - 1000) } });
  await expectStatus(await request(app).post('/api/auth/login').send({ email: 'rule-lock@test.local', password: 'Test-Pass-123!' }), 200);
  await expectStatus(await set({ loginMaxAttempts: 5, loginLockMinutes: 15 }), 200);
});

test('sign-in says nothing about an account to someone without its password', async () => {
  const request = require('supertest');
  const User = require('../models/User');
  await User.create({ name: 'Not verified', email: 'rule-unverified@test.local', password: 'Test-Pass-123!', isVerified: false });
  const wrong = await request(app).post('/api/auth/login').send({ email: 'rule-unverified@test.local', password: 'not-the-password' });
  const nobody = await request(app).post('/api/auth/login').send({ email: 'rule-nobody@test.local', password: 'not-the-password' });
  expect(wrong.status).toBe(nobody.status);
  expect(wrong.body.message).not.toMatch(/verif/i);
});

