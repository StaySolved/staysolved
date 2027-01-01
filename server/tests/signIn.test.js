// tests/signIn.test.js
// Signing in without an email: a badge or employee number and a PIN that
// only an administrator can reset. And which tokens sign in, and who must use two-factor
//.

const request = require('supertest');
const jwt = require('jsonwebtoken');
const { startTestApp, stopTestApp, createAdminAgent, createAgentWithPermissions } = require('./helpers/testApp');
const { expectStatus } = require('./helpers/fixtures');
const User = require('../models/User');
const { accessTokenCookie } = require('../config/cookieConfig');

let app;
let admin;
beforeAll(async () => {
  app = await startTestApp();
  admin = await createAdminAgent(app);
});
afterAll(stopTestApp);

describe('a badge number and a PIN', () => {
  test('an admin adds an operator with no email; they sign in with badge and PIN', async () => {
    await expectStatus(await admin.post('/api/auth/register').send({ name: 'Jo Carter', badgeNumber: 'E-1042', password: '4821' }), 201);
    await expectStatus(await admin.post('/api/auth/register').send({ name: 'Sam Reed', badgeNumber: 'E-1043', password: '777777' }), 201);
    // A role, as an admin gives one after adding someone (no role, no sign-in)
    const { dynamicRole } = await User.findOne({ email: 'admin@test.local' }).lean();
    await User.updateMany({ badgeNumber: { $in: ['e-1042', 'e-1043'] } }, { dynamicRole });
    const saved = await User.findOne({ badgeNumber: 'e-1042' }).lean();
    expect(saved.email).toBeUndefined();
    expect(saved.passwordExpiresAt).toBeUndefined();
    const signIn = await request(app).post('/api/auth/login').send({ email: 'E-1042', password: '4821' });
    expect(signIn.status).toBe(200);
    expect((await request(app).post('/api/auth/login').send({ email: 'E-1042', password: '0000' })).status).not.toBe(200);
  });

  test('an administrator unlocks someone who has no email', async () => {
    const { _id } = await User.findOne({ badgeNumber: 'e-1043' });
    await User.updateOne({ _id }, { $set: { loginAttempts: 5, lockUntil: new Date(Date.now() + 600000) } });
    const signIn = () => request(app).post('/api/auth/login').send({ email: 'E-1043', password: '777777' });
    expect((await signIn()).status).not.toBe(200);
    expect((await expectStatus(await admin.post('/api/auth/unlock-account').send({ userId: String(_id) }), 200)).body.data.user.wasLocked).toBe(true);
    await expectStatus(await signIn(), 200);
    await expectStatus(await admin.post('/api/auth/unlock-account').send({ userId: 'nobody' }), 400);
  });

  test('the same badge twice, a weak PIN, or both an email and a badge are refused', async () => {
    expect((await admin.post('/api/auth/register').send({ name: 'Other', badgeNumber: 'E-1042', password: '1234' })).status).toBeGreaterThanOrEqual(400);
    await expectStatus(await admin.post('/api/auth/register').send({ name: 'Other', badgeNumber: 'E-2000', password: 'abc' }), 400);
    await expectStatus(await admin.post('/api/auth/register').send({ name: 'Other', badgeNumber: 'E-2001', email: 'o@test.local', password: '1234' }), 400);
    // An email user still needs a real password
    await expectStatus(await admin.post('/api/auth/register').send({ name: 'Other', email: 'weak@test.local', password: '1234' }), 400);
  });

  test('only an administrator resets a PIN', async () => {
    const agent = request.agent(app);
    await expectStatus(await agent.post('/api/auth/login').send({ email: 'e-1042', password: '4821' }), 200);
    await expectStatus(await agent.post('/api/auth/change-password').send({ currentPassword: '4821', newPassword: 'New-Pass-123!' }), 403);
    const person = await User.findOne({ badgeNumber: 'e-1042' });
    const reset = body => admin.post('/api/auth/admin-reset-password').send({ userId: String(person._id), signature_password: 'Test-Pass-123!', signature_reason: 'Forgot PIN', ...body });
    expect((await reset({ newPassword: 'Long-Pass-123!' })).status).toBe(400);
    // Token times are in seconds: make sure the reset comes after the sign-in
    await new Promise(resolve => setTimeout(resolve, 2100));
    expect((await reset({ newPassword: '9090', pin: true })).status).toBe(200);
    // Signed in from before, they are out; the new PIN signs in and stays as the administrator set it
    expect((await agent.get('/api/lines')).status).toBe(401);
    const again = request.agent(app);
    await expectStatus(await again.post('/api/auth/login').send({ email: 'e-1042', password: '9090' }), 200);
    expect((await again.get('/api/lines')).status).toBe(200);
  });
});

describe('which tokens sign in', () => {
  const { JWT_SECRET } = require('../config');
  const asCookie = async (payload) => {
    const me = await User.findOne({ email: 'admin@test.local' });
    const token = jwt.sign(payload(String(me._id)), JWT_SECRET, { expiresIn: '5m' });
    return request(app).get('/api/users').set('Cookie', `${accessTokenCookie}=${token}`);
  };
  test('a sign-in token does; the 2FA-pending, refresh and limited tokens do not', async () => {
    expect((await asCookie(id => ({ user: { id } }))).status).toBe(200);
    expect((await asCookie(id => ({ pendingMFA: true, user: { id } }))).status).toBe(401);
    expect((await asCookie(id => ({ user: { id, type: 'refresh' } }))).status).toBe(401);
    expect((await asCookie(id => ({ user: { id }, twoFactorSetupRequired: true }))).status).toBe(403);
    expect((await asCookie(id => ({ user: { id }, passwordChangeRequired: true }))).status).toBe(403);
  });
});

describe('two-factor where the admin wants it', () => {
  test('required for one person: they must set it up before anything else', async () => {
    await createAgentWithPermissions(app, ['VIEW_LINES'], { email: 'needs2fa@test.local' });
    const person = await User.findOne({ email: 'needs2fa@test.local' });
    await expectStatus(await admin.put(`/api/users/${person._id}`).send({ requiresTwoFactor: true }), 200);
    const agent = request.agent(app);
    const signIn = await agent.post('/api/auth/login').send({ email: 'needs2fa@test.local', password: 'Test-Pass-123!' });
    expect(signIn.body.data.twoFactorSetupRequired).toBe(true);
    expect((await agent.get('/api/lines')).status).toBe(403);
    expect((await agent.post('/api/auth/setup-2fa')).status).toBe(200);
  });

  // The authenticator's secret is kept encrypted and a refresh token only as its hash, so a
  // copy of the database (a backup) signs nobody in
  test('set up, then signed in with a code; the database holds neither the secret nor a token', async () => {
    const totp = require('../utils/totp');
    const codeNow = secret => totp.codeAt(totp.base32Decode(secret), Math.floor(Date.now() / 30000));
    await createAgentWithPermissions(app, ['VIEW_LINES'], { email: 'uses2fa@test.local' });
    const agent = request.agent(app);
    await expectStatus(await agent.post('/api/auth/login').send({ email: 'uses2fa@test.local', password: 'Test-Pass-123!' }), 200);
    const setup = await expectStatus(await agent.post('/api/auth/setup-2fa'), 200);
    const secret = setup.body.data.manualEntryKey;
    await expectStatus(await agent.post('/api/auth/verify-setup-2fa').send({ code: codeNow(secret) }), 200);

    const stored = await User.collection.findOne({ email: 'uses2fa@test.local' });
    expect(stored.twoFactorSecret).toBeTruthy();
    expect(stored.twoFactorSecret).not.toContain(secret);
    expect((await User.findById(stored._id).select('+twoFactorSecret')).twoFactorSecret).toBe(secret);

    // Signing in again asks for the code, and the code from the secret works
    const again = request.agent(app);
    const first = await expectStatus(await again.post('/api/auth/login').send({ email: 'uses2fa@test.local', password: 'Test-Pass-123!' }), 200);
    expect(first.body.data.mfaRequired).toBe(true);
    const signedIn = await expectStatus(await again.post('/api/auth/verify-2fa').send({ code: codeNow(secret) }), 200);
    const refreshCookie = signedIn.headers['set-cookie'].find(cookie => /refresh/i.test(cookie));
    const token = refreshCookie.split(';')[0].split('=').slice(1).join('=');
    const { refreshToken: kept } = await User.collection.findOne({ email: 'uses2fa@test.local' });
    expect(kept).not.toContain(token);
    expect(kept).toContain(User.refreshHash(token));
    // ...and the token itself still renews the session, once
    expect((await again.post('/api/auth/refresh-token')).status).toBe(200);
  });

  test('with a password someone else set, the code leads to choosing a new one first', async () => {
    const totp = require('../utils/totp');
    const person = await User.findOne({ email: 'uses2fa@test.local' }).select('+twoFactorSecret');
    const code = totp.codeAt(totp.base32Decode(person.twoFactorSecret), Math.floor(Date.now() / 30000));
    await expectStatus(await admin.post('/api/auth/admin-reset-password').send({ userId: String(person._id), newPassword: 'Given-Pass-456!', signature_password: 'Test-Pass-123!', signature_reason: 'Forgot it' }), 200);
    const agent = request.agent(app);
    const first = await expectStatus(await agent.post('/api/auth/login').send({ email: 'uses2fa@test.local', password: 'Given-Pass-456!' }), 200);
    expect(first.body.data.mfaRequired).toBe(true);
    const second = await expectStatus(await agent.post('/api/auth/verify-2fa').send({ code }), 200);
    // (a person whose password was never changed is sent to the Profile to choose one)
    expect(second.body.data).toMatchObject({ mustChangePassword: true, user: { email: 'uses2fa@test.local', passwordChangedAt: null } });
    expect((await agent.get('/api/lines')).status).toBe(403);
    await expectStatus(await agent.post('/api/auth/change-password').send({ currentPassword: 'Given-Pass-456!', newPassword: 'Their-Own-789!', confirmPassword: 'Their-Own-789!' }), 200);
    expect((await agent.get('/api/lines')).status).toBe(200);
  });

  test('a person who must set it up can, though their password is one someone else set', async () => {
    await User.updateOne({ email: 'needs2fa@test.local' }, { $set: { mustChangePassword: true } });
    const agent = request.agent(app);
    const signIn = await agent.post('/api/auth/login').send({ email: 'needs2fa@test.local', password: 'Test-Pass-123!' });
    expect(signIn.body.data.twoFactorSetupRequired).toBe(true);
    // The app shows no page until it has the plant's settings, the page for this among them
    expect((await agent.get('/api/plant-settings')).status).toBe(200);
    expect((await agent.post('/api/auth/setup-2fa')).status).toBe(200);
    expect((await agent.get('/api/lines')).status).toBe(403);
  });

  test('once it is set up, that same sign-in opens the app', async () => {
    const totp = require('../utils/totp');
    await User.updateOne({ email: 'needs2fa@test.local' }, { $set: { mustChangePassword: false } });
    const agent = request.agent(app);
    await expectStatus(await agent.post('/api/auth/login').send({ email: 'needs2fa@test.local', password: 'Test-Pass-123!' }), 200);
    const secret = (await expectStatus(await agent.post('/api/auth/setup-2fa'), 200)).body.data.manualEntryKey;
    expect((await agent.get('/api/lines')).status).toBe(403);
    await expectStatus(await agent.post('/api/auth/verify-setup-2fa').send({ code: '000000' }), 400);
    expect((await agent.get('/api/lines')).status).toBe(403);
    await expectStatus(await agent.post('/api/auth/verify-setup-2fa').send({ code: totp.codeAt(totp.base32Decode(secret), Math.floor(Date.now() / 30000)) }), 200);
    expect((await agent.get('/api/lines')).status).toBe(200);
  });

  // Each test person comes from an address of their own, so these limits touch no other test
  test('the limit on codes counts the wrong ones only', async () => {
    const totp = require('../utils/totp');
    await User.updateOne({ email: 'uses2fa@test.local' }, { $set: { mustChangePassword: false } });
    const person = await User.findOne({ email: 'uses2fa@test.local' }).select('+twoFactorSecret');
    const code = () => totp.codeAt(totp.base32Decode(person.twoFactorSecret), Math.floor(Date.now() / 30000));
    const from = (client, path, body) => client.post(path).set('X-Forwarded-For', '10.20.0.1').send(body);
    const pending = async () => {
      const agent = request.agent(app);
      await expectStatus(await from(agent, '/api/auth/login', { email: 'uses2fa@test.local', password: 'Their-Own-789!' }), 200);
      return agent;
    };
    for (let i = 0; i < 7; i += 1) await expectStatus(await from(await pending(), '/api/auth/verify-2fa', { code: code() }), 200);
    const guesser = await pending();
    const wrong = [];
    for (let i = 0; i < 6; i += 1) wrong.push((await from(guesser, '/api/auth/verify-2fa', { code: 'abcdefgh' })).status);
    expect(wrong).toEqual([401, 401, 401, 401, 401, 429]);
    // ...and with the limit reached, the right code waits too
    expect((await from(guesser, '/api/auth/verify-2fa', { code: code() })).status).toBe(429);
  });

  test('a secret kept before it was encrypted is still read', async () => {
    const person = await User.findOne({ email: 'uses2fa@test.local' });
    await User.collection.updateOne({ _id: person._id }, { $set: { twoFactorSecret: 'JBSWY3DPEHPK3PXP' } });
    expect((await User.findById(person._id).select('+twoFactorSecret')).twoFactorSecret).toBe('JBSWY3DPEHPK3PXP');
  });
});

describe('failed sign-ins from one address', () => {
  afterAll(() => { delete process.env.LOGIN_FAILURES_PER_ADDRESS; });
  /** How many wrong sign-ins from this address are answered before it has to wait, up to `most` */
  const answered = async (address, most) => {
    for (let count = 0; count < most; count += 1) {
      const res = await request(app).post('/api/auth/login').set('X-Forwarded-For', address).send({ email: 'nobody@test.local', password: 'not-a-password' });
      if (res.status === 429) return count;
    }
    return most;
  };

  // Behind Docker Desktop, or a proxy the server is not told of, a whole plant is one address
  test('20 in 15 minutes, or as many as the plant set in server/.env, from 20 to 1000', async () => {
    delete process.env.LOGIN_FAILURES_PER_ADDRESS;
    expect(await answered('10.30.0.1', 30)).toBe(20);
    process.env.LOGIN_FAILURES_PER_ADDRESS = '25';
    expect(await answered('10.30.0.2', 30)).toBe(25);
    let address = 3;
    for (const refused of ['19', '1001', '40.5', 'lots']) {
      process.env.LOGIN_FAILURES_PER_ADDRESS = refused;
      expect([refused, await answered(`10.30.0.${address}`, 30)]).toEqual([refused, 20]);
      address += 1;
    }
  });
});

test('a badge user loaded with only some fields can still be saved', async () => {
  const User = require('../models/User');
  const badge = await User.findOne({ badgeNumber: { $type: 'string' } }).select('name email language');
  expect(badge).toBeTruthy();
  badge.language = 'es';
  await expect(badge.save()).resolves.toBeTruthy();
  // And a new person still needs one or the other
  await expect(new User({ name: 'Nobody', password: 'Strong-Pass-123!' }).validate()).rejects.toThrow(/email or a badge/);
});
