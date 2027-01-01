// tests/tablets.test.js
// A shared tablet (services/tabletService.js): registered by whoever may, its token shown
// once; its sign-in page reads the names of people who sign in with a PIN, those who work
// where it stands first; a tapped name and a PIN go through the usual sign-in; taken back,
// it lists nobody.

const request = require('supertest');
const { startTestApp, stopTestApp, createAdminAgent, createAgentWithPermissions, starter } = require('./helpers/testApp');
const { expectStatus } = require('./helpers/fixtures');

let app;
let admin;
let operator;
let line;
let area;
const data = res => res.body.data;
const names = token => request(app).get('/api/tablets/people').set('X-Tablet-Token', token);

beforeAll(async () => {
  app = await startTestApp();
  admin = await createAdminAgent(app);
  operator = await createAgentWithPermissions(app, starter('operator'), { email: 'tablet-op@test.local', roleKey: 'tablet_operator' });
  const User = require('../models/User');
  const Role = require('../models/Role');
  // (the tree's kinds are made with the plant's first line)
  await expectStatus(await admin.post('/api/lines').send({ name: 'First line' }), 201);
  const areaType = await require('../models/AssetType').findOne({ key: 'area' }).lean();
  const made = await expectStatus(await admin.post('/api/asset-tree').send({ name: 'Packing', key: 'packing', assetType: String(areaType._id) }), 201);
  area = made.body.data.asset || made.body.data;
  await expectStatus(await admin.post('/api/lines').send({ name: 'Packer 1', parentId: area._id }), 201);
  line = (await admin.get('/api/lines')).body.data.lines.find(one => one.name === 'Packer 1');
  const role = await Role.findOne({ key: 'tablet_operator' });
  // Two people with a badge and a PIN (one works in Packing), one past their last day, one on record only
  await User.create({ name: 'Ana Ruiz', badgeNumber: '1042', password: '4321', dynamicRole: role._id, isVerified: true, areas: [area._id] });
  await User.create({ name: 'Ben Cole', badgeNumber: '1043', password: '8765', dynamicRole: role._id, isVerified: true });
  await User.create({ name: 'Not Yet', badgeNumber: '1045', password: '2222', dynamicRole: role._id });
  await User.create({ name: 'Gone Away', badgeNumber: '1044', password: '1111', dynamicRole: role._id, isVerified: true, endsOn: '2020-01-01' });
});
afterAll(stopTestApp);

test('a tablet is registered by whoever may, at a line or an area, and its token is shown once', async () => {
  await expectStatus(await operator.get('/api/tablets'), 403);
  await expectStatus(await admin.post('/api/tablets').send({ name: '' }), 400);
  await expectStatus(await admin.post('/api/tablets').send({ name: 'Nowhere', place: '000000000000000000000001' }), 400);
  const made = data(await expectStatus(await admin.post('/api/tablets').send({ name: 'Packing tablet', place: String(line._id) }), 201));
  expect(made.token).toMatch(/^sst_[0-9a-f]{64}$/);
  const said = data(await expectStatus(await admin.get('/api/tablets'), 200));
  expect(said.tablets).toEqual([expect.objectContaining({ name: 'Packing tablet', place: expect.objectContaining({ name: 'Packer 1' }), lastSeenAt: null, revokedAt: null })]);
  expect(said.places.map(place => place.name)).toEqual(expect.arrayContaining(['Packing', 'Packer 1']));
  expect(JSON.stringify(said)).not.toContain(made.token);
});

test('its sign-in page reads the names: who signs in with a PIN, those who work where it stands marked', async () => {
  await expectStatus(await request(app).get('/api/tablets/people'), 401);
  await expectStatus(await names('sst_' + '0'.repeat(64)), 401);
  const { token } = data(await admin.post('/api/tablets').send({ name: 'Line tablet', place: String(line._id) }));
  const said = data(await expectStatus(await names(token), 200));
  expect(said.tablet).toMatchObject({ name: 'Line tablet', place: expect.objectContaining({ name: 'Packer 1' }) });
  // Ana works in the area the line is in; Ben does not; nobody who signs in by email, has left or cannot sign in yet
  expect(said.people).toEqual([{ name: 'Ana Ruiz', badgeNumber: '1042', here: true }, { name: 'Ben Cole', badgeNumber: '1043', here: false }]);
  expect((await admin.get('/api/tablets')).body.data.tablets.find(one => one.name === 'Line tablet').lastSeenAt).toBeTruthy();
  // A tablet that stands nowhere in particular marks nobody
  const loose = data(await admin.post('/api/tablets').send({ name: 'Office tablet' }));
  expect(data(await names(loose.token)).people.every(person => person.here === false)).toBe(true);
});

test('a tapped name and a PIN go through the usual sign-in, with its limits', async () => {
  const { token } = data(await admin.post('/api/tablets').send({ name: 'Sign-in tablet' }));
  const ana = data(await names(token)).people.find(person => person.name === 'Ana Ruiz');
  const tablet = request.agent(app);
  expect((await tablet.post('/api/auth/login').send({ email: ana.badgeNumber, password: '0000' })).status).toBe(401);
  await expectStatus(await tablet.post('/api/auth/login').send({ email: ana.badgeNumber, password: '4321' }), 200);
  expect(data(await tablet.get('/api/auth/me')).user.name).toBe('Ana Ruiz');
});

test('taken back, a tablet lists nobody; "About this install" lists the tablets', async () => {
  const { token, record } = data(await admin.post('/api/tablets').send({ name: 'Old tablet' }));
  await expectStatus(await names(token), 200);
  await expectStatus(await admin.delete(`/api/tablets/${record._id}`), 200);
  await expectStatus(await names(token), 401);
  await expectStatus(await admin.delete('/api/tablets/000000000000000000000001'), 404);
  const about = data(await admin.get('/api/install/about'));
  expect(about.tablets.find(tablet => tablet.name === 'Old tablet').revokedAt).toBeTruthy();
  expect(about.tablets.find(tablet => tablet.name === 'Line tablet')).toMatchObject({ place: 'Packer 1', revokedAt: null });
});
