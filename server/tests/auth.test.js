// tests/auth.test.js
// Login, the session cookie, logout, and how routes check permissions.

const request = require('supertest');
const { startTestApp, stopTestApp, createAdminAgent, createAgentWithPermissions } = require('./helpers/testApp');

let app;
let agent;

beforeAll(async () => {
  app = await startTestApp();
  agent = await createAdminAgent(app);
});

afterAll(stopTestApp);

describe('login', () => {
  test('a signed-in user can read protected data', async () => {
    const res = await agent.get('/api/plant-settings');
    expect(res.status).toBe(200);
    expect(res.body.data.settings.terminology.line.singular).toBe('Line');
  });

  test('a wrong password is refused', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: 'admin@test.local', password: 'wrong-password' });
    expect(res.status).toBe(401);
  });

  test('requests without a session are refused', async () => {
    const res = await request(app).get('/api/plant-settings');
    expect(res.status).toBe(401);
  });

  test('logout ends the session', async () => {
    const logout = await agent.post('/api/auth/logout');
    expect(logout.status).toBe(200);
    const after = await agent.get('/api/plant-settings');
    expect(after.status).toBe(401);
  });
});

describe('a session renews itself', () => {
  test('the refresh token gives new cookies once, and the old one stops working', async () => {
    await createAgentWithPermissions(app, ['VIEW_LINES'], { email: 'renews@test.local', roleKey: 'test_renews' });
    const login = await request(app).post('/api/auth/login').send({ email: 'renews@test.local', password: 'Test-Pass-123!' });
    const cookies = set => set.map(c => c.split(';')[0]).join('; ');
    const first = cookies(login.headers['set-cookie']);

    const refreshed = await request(app).post('/api/auth/refresh-token').set('Cookie', first);
    expect(refreshed.status).toBe(200);
    expect(refreshed.body.data.user.email).toBe('renews@test.local');
    const second = cookies(refreshed.headers['set-cookie']);
    expect((await request(app).get('/api/lines').set('Cookie', second)).status).toBe(200);
    // It refreshes again with the token it was just given
    expect((await request(app).post('/api/auth/refresh-token').set('Cookie', second)).status).toBe(200);
    // The token that was traded in is spent
    expect((await request(app).post('/api/auth/refresh-token').set('Cookie', first)).status).toBe(401);
  });

  test('without a refresh token there is nothing to renew', async () => {
    expect((await request(app).post('/api/auth/refresh-token')).status).toBe(401);
  });
});

describe('permissions', () => {
  test('a view-only user can read lists that take view OR manage, but not change them', async () => {
    const viewer = await createAgentWithPermissions(app, ['VIEW_TOOLING', 'VIEW_PRODUCTS', 'VIEW_LINES', 'VIEW_ASSET_TREE']);
    expect((await viewer.get('/api/tooling')).status).toBe(200);
    expect((await viewer.get('/api/products')).status).toBe(200);
    expect((await viewer.post('/api/tooling').send({ name: 'Not allowed' })).status).toBe(403);
  });

  test('routes that need all their permissions still do', async () => {
    // Asset documents need asset tree AND document access
    const treeOnly = await createAgentWithPermissions(app, ['VIEW_ASSET_TREE'], { email: 'tree.only@test.local', roleKey: 'tree_only' });
    await agent.put('/api/plant-settings/modules').send({ modules: { documents: true } });
    const res = await treeOnly.get('/api/asset-documents/documents/all');
    expect(res.status).toBe(403);
    expect(res.body.message).toBe('Insufficient permissions');
    await agent.put('/api/plant-settings/modules').send({ modules: { documents: false } });
  });
});

describe('users', () => {
  // A hook that turned old refresh tokens into a list also emptied the list of anyone whose
  // record was saved without it loaded: a rename by an administrator signed the person out
  test('an administrator\'s change to a person leaves them signed in', async () => {
    // Its own administrator: the logout test above ends the shared session
    const admin = await createAdminAgent(app, { email: 'keeps.admin@test.local' });
    const person = await createAgentWithPermissions(app, ['VIEW_LINES'], { email: 'kept@test.local', roleKey: 'test_kept' });
    const User = require('../models/User');
    const { _id: id } = await User.findOne({ email: 'kept@test.local' });
    const sessions = async () => (await User.findById(id).select('+refreshToken').lean()).refreshToken.length;
    expect(await sessions()).toBe(1);
    expect((await admin.put(`/api/users/${id}`).send({ name: 'Renamed Person' })).status).toBe(200);
    expect(await sessions()).toBe(1);
    expect((await person.post('/api/auth/refresh-token')).status).toBe(200);
  });

  test('an admin sets and clears the shift a person works', async () => {
    // Its own session: the logout test above ends the shared one
    const admin = await createAdminAgent(app, { email: 'users.admin@test.local' });
    const created = await admin.post('/api/users').send({ name: 'Shift Person', email: 'shift.person@test.local', password: 'Test-Pass-123!' });
    expect(created.status).toBe(201);
    const id = created.body.data.user._id;
    const User = require('../models/User');

    expect((await admin.put(`/api/users/${id}`).send({ shift: 'third' })).status).toBe(200);
    expect((await User.findById(id).lean()).shift).toBe('third');

    expect((await admin.put(`/api/users/${id}`).send({ shift: 'night' })).status).toBe(400);

    expect((await admin.put(`/api/users/${id}`).send({ shift: '' })).status).toBe(200);
    expect((await User.findById(id).lean()).shift).toBeUndefined();
  });
});

describe('changing a password ends other sign-ins', () => {
  test('the other device is signed out; the one that changed it carries on', async () => {
    const { createAgentWithPermissions } = require('./helpers/testApp');
    const supertest = require('supertest');
    const app = require('../app');
    const here = await createAgentWithPermissions(app, ['VIEW_LINES'], { email: 'changer@test.local' });
    const elsewhere = supertest.agent(app);
    expect((await elsewhere.post('/api/auth/login').send({ email: 'changer@test.local', password: 'Test-Pass-123!' })).status).toBe(200);
    // Token times are in seconds: make sure the change comes after both sign-ins
    await new Promise(resolve => setTimeout(resolve, 2100));
    const change = await here.post('/api/auth/change-password').send({ currentPassword: 'Test-Pass-123!', newPassword: 'Fresh-Pass-456!', confirmPassword: 'Fresh-Pass-456!' });
    expect(change.status).toBe(200);
    expect((await elsewhere.get('/api/auth/me')).status).toBe(401);
    expect((await here.get('/api/auth/me')).status).toBe(200);
  });
});

describe('an administrator resets a password', () => {
  const sign = { signature_password: 'Test-Pass-123!', signature_reason: 'Someone else has it' };
  const User = require('../models/User');
  const login = (client, email, password) => client.post('/api/auth/login').send({ email, password });
  const reset = async (admin, email, newPassword) => admin.post('/api/auth/admin-reset-password')
    .send({ userId: String((await User.findOne({ email }))._id), newPassword, ...sign });

  test('the sign-ins from before it end at once, and the person chooses their own before anything else', async () => {
    const admin = await createAdminAgent(app, { email: 'resetter@test.local' });
    const taken = await createAgentWithPermissions(app, ['VIEW_LINES'], { email: 'taken@test.local', roleKey: 'test_taken' });
    expect((await taken.get('/api/lines')).status).toBe(200);
    // Token times are in seconds: make sure the reset comes after the sign-in
    await new Promise(resolve => setTimeout(resolve, 2100));
    expect((await reset(admin, 'taken@test.local', 'Given-Pass-456!')).status).toBe(200);
    expect((await taken.get('/api/lines')).status).toBe(401);
    expect((await taken.post('/api/auth/refresh-token')).status).toBe(401);

    const person = request.agent(app);
    const signIn = await login(person, 'taken@test.local', 'Given-Pass-456!');
    expect(signIn.status).toBe(200);
    expect(signIn.body.data).toMatchObject({ passwordExpired: true, mustChangePassword: true });
    // Nothing but the new password (and what the app reads to show the page for it)
    expect((await person.get('/api/lines')).status).toBe(403);
    expect((await person.get('/api/lines?next=/auth/change-password')).status).toBe(403);
    expect((await person.get('/api/plant-settings')).status).toBe(200);
    expect((await person.get('/api/auth/me')).body.data.user.passwordChangedAt).toBeNull();
    expect((await person.post('/api/auth/change-password').send({ currentPassword: 'Given-Pass-456!', newPassword: 'Their-Own-789!', confirmPassword: 'Their-Own-789!' })).status).toBe(200);
    expect((await person.get('/api/lines')).status).toBe(200);
    expect((await person.get('/api/auth/me')).body.data.user.passwordChangedAt).toBeTruthy();
    expect((await login(request.agent(app), 'taken@test.local', 'Their-Own-789!')).body.data.user.email).toBe('taken@test.local');
  });
});

// Nothing proved what happens to the open browser of someone who is removed.
// Their next request is refused, so the page sends them to sign in, with a note.
describe('a person removed while signed in', () => {
  test('their next request is refused, and the session cannot be renewed', async () => {
    const person = await createAgentWithPermissions(app, ['VIEW_LINES'], { email: 'leaver@test.local', roleKey: 'test_leaver' });
    expect((await person.get('/api/lines')).status).toBe(200);
    const id = (await person.get('/api/auth/me')).body.data.user.id;

    // Its own administrator: the tests above sign the shared one out and change its password
    const admin = await createAdminAgent(app, { email: 'remover@test.local' });
    expect((await admin.delete(`/api/users/${id}`)).status).toBe(200);
    expect((await person.get('/api/lines')).status).toBe(401);
    expect((await person.post('/api/auth/refresh-token')).status).toBe(401);
    expect((await person.get('/api/auth/me')).status).toBe(401);
  });
});
