// tests/install.test.js
// "About this install" (services/installService.js): what the install is using, a stored
// secret that can no longer be read, where data leaves the building, every token; a test
// copy that sends nothing; and the way back in when the only administrator has left or is
// locked out.

const request = require('supertest');
const { startTestApp, stopTestApp, createAdminAgent, createAgentWithPermissions, starter } = require('./helpers/testApp');
const { expectStatus } = require('./helpers/fixtures');

let app;
let admin;
let operator;
const data = res => res.body.data;
const about = async () => data(await expectStatus(await admin.get('/api/install/about'), 200));

beforeAll(async () => {
  app = await startTestApp();
  admin = await createAdminAgent(app);
  operator = await createAgentWithPermissions(app, starter('operator'), { email: 'install-op@test.local', roleKey: 'install_operator' });
});
afterAll(async () => { delete process.env.TEST_COPY; delete process.env.BACKUP_MARKER_FILE; await stopTestApp(); });

test('it says what the install is using and shows no secret, only for whoever may see it', async () => {
  await expectStatus(await operator.get('/api/install/about'), 403);
  const said = await about();
  expect(said).toMatchObject({ testCopy: false, demo: false, storage: 'disk', email: false, ai: { on: false, own: false }, leaves: [], unreadable: [], tokens: [], backup: { known: false }, administrators: 1 });
  expect(said.version).toMatch(/^\d+\.\d+\.\d+/);
  expect(said.channels.map(channel => [channel.name, channel.set])).toEqual([['slack', false], ['teams', false], ['webhook', false], ['telegram', false]]);
});

test('where data leaves the building, and every token with when it was last used', async () => {
  await expectStatus(await admin.put('/api/tell/channels/slack').send({ url: 'https://hooks.example.com/services/abc' }), 200);
  await expectStatus(await admin.put('/api/plant-settings/options').send({ options: { apiTokens: true } }), 200);
  const User = require('../models/User');
  const me = await User.findOne({ email: 'install-op@test.local' }).lean();
  await expectStatus(await admin.post('/api/out/tokens').send({ userId: String(me._id), label: 'Monthly report', days: 30 }), 201);
  const said = await about();
  expect(said.leaves).toEqual(['channels', 'api_tokens']);
  expect(said.tokens).toEqual([expect.objectContaining({ kind: 'api', label: 'Monthly report', lastUsedAt: null, revokedAt: null })]);
  // Whether each is set, never the address or the token itself
  const text = JSON.stringify(said);
  expect(text).not.toContain('hooks.example.com');
  expect(text).not.toMatch(/ssc_[0-9a-f]{20}/);
});

test('a stored secret that can no longer be read is named (the key that locks it changed)', async () => {
  const ChannelSettings = require('../models/ChannelSettings');
  await ChannelSettings.updateOne({ key: 'main' }, { $set: { 'channels.teams': { url: 'not-something-this-install-locked' } } });
  expect((await about()).unreadable).toEqual([{ what: 'channel', name: 'teams' }]);
  await ChannelSettings.updateOne({ key: 'main' }, { $unset: { 'channels.teams': '' } });
  expect((await about()).unreadable).toEqual([]);
});

test('the last backup is known where the server is told which file marks it', async () => {
  const fs = require('fs');
  const path = require('path');
  const marker = path.join(require('os').tmpdir(), `staysolved-backup-marker-${process.pid}`);
  process.env.BACKUP_MARKER_FILE = marker;
  expect((await about()).backup).toEqual({ known: true, at: null });
  fs.writeFileSync(marker, '');
  const said = (await about()).backup;
  expect(said.known).toBe(true);
  expect(Date.now() - new Date(said.at).getTime()).toBeLessThan(60000);
  fs.unlinkSync(marker);
  delete process.env.BACKUP_MARKER_FILE;
});

test('a test copy says so and sends nothing', async () => {
  const alertService = require('../services/alertService');
  expect(alertService.channels()).toEqual(['slack']);
  process.env.TEST_COPY = 'true';
  expect((await about()).testCopy).toBe(true);
  expect((await admin.get('/api/plant-settings')).body.data.settings.testCopy).toBe(true);
  expect(alertService.channels()).toEqual([]);
  expect((await admin.post('/api/tell/channels/slack/test').send({})).body.data).toEqual({ ok: false, why: 'This is a test copy: it sends nothing' });
  delete process.env.TEST_COPY;
  expect((await admin.get('/api/plant-settings')).body.data.settings.testCopy).toBe(false);
});

test('the way back in: a person who is in the app is given the role that holds everything, and it is in the audit log', async () => {
  const { restoreAdministrator } = require('../services/installService');
  await expect(restoreAdministrator('')).rejects.toThrow(/Say who/);
  await expect(restoreAdministrator('nobody@test.local')).rejects.toThrow(/Nobody in the app/);
  expect((await operator.get('/api/install/about')).status).toBe(403);
  const done = await restoreAdministrator('install-op@test.local');
  expect(done.name).toBeTruthy();
  // They can do everything now, signed in as they always were
  expect((await operator.get('/api/install/about')).status).toBe(200);
  expect((await about()).administrators).toBe(2);
  const logged = await require('../models/AuditLog').findOne({ action: 'ROLE_CHANGE', performedByName: /restoreAdministrator/ }).lean();
  expect(logged).toMatchObject({ entityName: done.name, performedByRole: 'system', metadata: expect.objectContaining({ reason: 'The way back in: run from the server' }) });
});

describe('the way back in with a new password (--new-password)', () => {
  const User = require('../models/User');
  const AuditLog = require('../models/AuditLog');
  const { runScript } = require('./helpers/runScript');
  const totp = require('../utils/totp');
  const SCRIPT = 'server/scripts/restoreAdministrator.js';
  const restore = (...args) => runScript(SCRIPT, { args });
  const signIn = (agent, email, password) => agent.post('/api/auth/login').send({ email, password });
  let others;

  // The person it is for is alone in the app
  beforeAll(async () => {
    others = await User.find({}).lean();
    await User.collection.deleteMany({});
  });
  afterAll(async () => {
    await User.collection.deleteMany({});
    await User.collection.insertMany(others);
  });
  afterEach(() => User.collection.deleteMany({}));

  test('the only person in the app, who lost the password and the phone: in again, and asked for a password of their own', async () => {
    const only = await createAgentWithPermissions(app, ['SUPER_ADMIN'], { email: 'only@test.local', roleKey: 'test_admin' });
    const person = await User.findOne({ email: 'only@test.local' }).select('+twoFactorBackupCodes +refreshToken');
    Object.assign(person, {
      twoFactorEnabled: true, twoFactorSecret: totp.generateSecret({ label: 'x', issuer: 'x' }).base32, twoFactorBackupCodes: ['a-hash'], twoFactorEnabledAt: new Date(),
      loginAttempts: 9, lastLoginAttempt: new Date(), endsOn: '2020-01-01'
    });
    await person.save();
    expect(person.refreshToken).toHaveLength(1);
    await User.updateOne({ _id: person._id }, { $set: { lockUntil: new Date(Date.now() + 3600000) } });

    const { code, output } = await restore('only@test.local', '--new-password');
    expect(code).toBe(0);
    const password = output.match(/One-time password: +(\S+)/)[1];
    expect(output.split(password)).toHaveLength(2);   // (shown once)
    expect(output).toContain('last day 2020-01-01). It is open again');
    // Nothing renews the sign-ins they had, and nothing holds them back
    const freed = await User.findById(person._id).select('+refreshToken +twoFactorSecret +twoFactorBackupCodes');
    expect(freed.refreshToken).toEqual([]);
    expect(freed.twoFactorSecret).toBeFalsy();
    expect(freed.twoFactorBackupCodes).toEqual([]);
    expect(freed).toMatchObject({ twoFactorEnabled: false, loginAttempts: 0, lockUntil: null, mustChangePassword: true });
    expect(freed.hasEnded()).toBe(false);

    // The password alone lets them in, as far as the form for one of their own
    const agent = request.agent(app);
    const back = await signIn(agent, 'only@test.local', password);
    expect(back.status).toBe(200);
    expect(back.body.data).toMatchObject({ mustChangePassword: true });
    await expectStatus(await agent.get('/api/users'), 403);
    await expectStatus(await agent.post('/api/auth/change-password').send({ currentPassword: password, newPassword: 'My-Own-Pass-1!' }), 200);
    await expectStatus(await agent.get('/api/users'), 200);
    await expectStatus(await signIn(request.agent(app), 'only@test.local', 'My-Own-Pass-1!'), 200);

    // Where they were signed in before, they no longer are
    expect((await only.get('/api/users')).status).toBe(401);

    const logged = await AuditLog.find({ entityId: person._id, performedByName: /restoreAdministrator/ }).lean();
    expect(logged.map(entry => entry.action).sort()).toEqual(['PASSWORD_RESET', 'ROLE_CHANGE', 'TWO_FACTOR_RESET']);
    expect(JSON.stringify(logged)).not.toContain(password);
  }, 60000);

  test('someone who signs in with a badge gets a new PIN, which the app does not ask them to change', async () => {
    await createAgentWithPermissions(app, ['SUPER_ADMIN'], { email: 'badge-to-be@test.local', roleKey: 'test_admin' });
    await User.collection.updateOne({ email: 'badge-to-be@test.local' }, { $set: { badgeNumber: 'e-77' }, $unset: { email: '' } });
    const { code, output } = await restore('--new-password', 'E-77');
    expect(code).toBe(0);
    const pin = output.match(/New PIN: +(\d{6})\s/)[1];
    const agent = request.agent(app);
    const back = await signIn(agent, 'E-77', pin);
    expect(back.status).toBe(200);
    expect(back.body.data.user.badgeNumber).toBe('e-77');
    await expectStatus(await agent.get('/api/users'), 200);
  }, 60000);

  test('where two-factor is required of them, they set it up again on the way in', async () => {
    await createAgentWithPermissions(app, ['SUPER_ADMIN'], { email: 'needs-two@test.local', roleKey: 'test_admin' });
    await User.updateOne({ email: 'needs-two@test.local' }, { $set: { requiresTwoFactor: true } });
    const password = (await restore('needs-two@test.local', '--new-password')).output.match(/One-time password: +(\S+)/)[1];
    const agent = request.agent(app);
    expect((await signIn(agent, 'needs-two@test.local', password)).body.data).toMatchObject({ twoFactorSetupRequired: true });
    const { manualEntryKey } = (await expectStatus(await agent.post('/api/auth/setup-2fa').send({}), 200)).body.data;
    const code = () => totp.codeAt(totp.base32Decode(manualEntryKey), Math.floor(Date.now() / 30000));
    await expectStatus(await agent.post('/api/auth/verify-setup-2fa').send({ code: code() }), 200);
    // With the code from their phone, the password of their own comes next
    expect((await signIn(agent, 'needs-two@test.local', password)).body.data).toMatchObject({ mfaRequired: true });
    expect((await expectStatus(await agent.post('/api/auth/verify-2fa').send({ code: code() }), 200)).body.data).toMatchObject({ mustChangePassword: true });
  }, 60000);

  test('without it nothing but the role changes; an option it does not have is refused', async () => {
    const agent = await createAgentWithPermissions(app, starter('operator'), { email: 'plain@test.local', roleKey: 'install_operator' });
    const before = await User.collection.findOne({ email: 'plain@test.local' });
    const refused = await restore('plain@test.local', '--newpassword');
    expect(refused).toEqual({ code: 1, output: expect.stringContaining('There is no option --newpassword') });
    const { code, output } = await restore('plain@test.local');
    expect(code).toBe(0);
    expect(output).toContain('They sign in as they always did');
    const after = await User.collection.findOne({ email: 'plain@test.local' });
    expect({ ...after, dynamicRole: null, updatedAt: null }).toEqual({ ...before, dynamicRole: null, updatedAt: null });
    expect((await agent.get('/api/install/about')).status).toBe(200);
  }, 60000);
});
