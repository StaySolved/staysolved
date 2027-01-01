// tests/displayLinks.test.js
// A wall display's link (routes/displayLinks.js, POST /api/auth/display): made for a display
// account only, shown once, signs the display in with no password, only reads, stays read
// only as the sign-in is renewed, and stops the moment it is taken back.

const request = require('supertest');
const { startTestApp, stopTestApp, createAdminAgent, createAgentWithPermissions, starter } = require('./helpers/testApp');
const { expectStatus } = require('./helpers/fixtures');

let app;
let admin;
let operator;
let display;
const data = res => res.body.data;

beforeAll(async () => {
  app = await startTestApp();
  admin = await createAdminAgent(app);
  operator = await createAgentWithPermissions(app, starter('operator'), { email: 'link-op@test.local', roleKey: 'link_operator' });
  // A display account, holding what an operator holds
  await createAgentWithPermissions(app, starter('operator'), { email: 'wall@test.local', roleKey: 'link_wall' });
  const User = require('../models/User');
  display = await User.findOneAndUpdate({ email: 'wall@test.local' }, { $set: { isDisplayAccount: true, name: 'Packing wall' } }, { returnDocument: 'after' });
});
afterAll(stopTestApp);

const make = (userId, label = 'By the packing lines') => admin.post('/api/display-links').send({ userId: String(userId), label });

test('a link is made for a display account only, by whoever may, and shown once', async () => {
  const User = require('../models/User');
  const person = await User.findOne({ email: 'link-op@test.local' }).lean();
  await expectStatus(await operator.get('/api/display-links'), 403);
  await expectStatus(await make(person._id), 400);
  const made = data(await expectStatus(await make(display._id), 201));
  expect(made.token).toMatch(/^ssc_[0-9a-f]{64}$/);
  const list = data(await expectStatus(await admin.get('/api/display-links'), 200));
  expect(list.accounts.map(one => one.name)).toEqual(['Packing wall']);
  expect(list.links).toEqual([expect.objectContaining({ label: 'By the packing lines', lastUsedAt: null, revokedAt: null, user: expect.objectContaining({ name: 'Packing wall' }) })]);
  expect(JSON.stringify(list)).not.toContain(made.token);
  // It is not a token for the connector or the numbers
  expect(data(await admin.get('/api/install/about')).tokens.map(token => token.kind)).toEqual(['display']);
});

test('the link signs the display in with no password; it reads and changes nothing', async () => {
  const { token } = data(await make(display._id, 'Second screen'));
  const wall = request.agent(app);
  expect((await wall.get('/api/auth/me')).status).toBe(401);
  await expectStatus(await wall.post('/api/auth/display').send({ token: 'ssc_' + '0'.repeat(64) }), 401);
  const signed = data(await expectStatus(await wall.post('/api/auth/display').send({ token }), 200));
  expect(signed.user).toMatchObject({ name: 'Packing wall', isDisplayAccount: true });
  await expectStatus(await wall.get('/api/auth/me'), 200);
  await expectStatus(await wall.get('/api/lines'), 200);
  // An operator may report; a display signed in by its link may not
  const refused = await wall.post('/api/lines/000000000000000000000001/issues').send({});
  expect(refused.status).toBe(403);
  expect(refused.body.message).toBe('A wall display only reads');
  expect((await wall.post('/api/auth/change-password').send({ currentPassword: 'a', newPassword: 'b' })).status).toBe(403);
  // The same account signed in with its password is as it was (the link is what only reads)
  const typed = request.agent(app);
  await expectStatus(await typed.post('/api/auth/login').send({ email: 'wall@test.local', password: 'Test-Pass-123!' }), 200);
  expect((await typed.post('/api/lines/000000000000000000000001/issues').send({})).body.message).not.toBe('A wall display only reads');
  // Used: the list says when
  const list = data(await admin.get('/api/display-links'));
  expect(list.links.find(link => link.label === 'Second screen').lastUsedAt).toBeTruthy();
});

test('it stays read only as the sign-in is renewed, and survives a password that must be changed', async () => {
  const { token } = data(await make(display._id, 'Third screen'));
  const wall = request.agent(app);
  await expectStatus(await wall.post('/api/auth/display').send({ token }), 200);
  await expectStatus(await wall.post('/api/auth/refresh-token').send({}), 200);
  expect((await wall.post('/api/lines/000000000000000000000001/issues').send({})).body.message).toBe('A wall display only reads');
  const User = require('../models/User');
  await User.updateOne({ _id: display._id }, { $set: { mustChangePassword: true } });
  await expectStatus(await wall.get('/api/lines'), 200);
  await User.updateOne({ _id: display._id }, { $set: { mustChangePassword: false } });
});

test('taken back, or the account no longer a display, the link stops', async () => {
  const { token, record } = data(await make(display._id, 'Fourth screen'));
  await expectStatus(await admin.delete(`/api/display-links/${record._id}`), 200);
  await expectStatus(await request.agent(app).post('/api/auth/display').send({ token }), 401);
  expect(data(await admin.get('/api/display-links')).links.find(link => link.label === 'Fourth screen').revokedAt).toBeTruthy();
  // A token of another kind is not taken back through here
  await expectStatus(await admin.delete('/api/display-links/000000000000000000000001'), 404);
  const other = data(await make(display._id, 'Fifth screen'));
  const User = require('../models/User');
  await User.updateOne({ _id: display._id }, { $set: { isDisplayAccount: false } });
  await expectStatus(await request.agent(app).post('/api/auth/display').send({ token: other.token }), 401);
  await User.updateOne({ _id: display._id }, { $set: { isDisplayAccount: true } });
});
