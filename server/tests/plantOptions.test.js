// tests/plantOptions.test.js
// Two plant-wide choices, both off unless an admin turns them on: safety reports without
// signing in and per-person activity stats for admins.

const request = require('supertest');
const { startTestApp, stopTestApp, createAdminAgent } = require('./helpers/testApp');
const { expectStatus } = require('./helpers/fixtures');

let app;
let admin;
const setOptions = options => admin.put('/api/plant-settings/options').send({ options });
const report = () => request(app).post('/api/safety/incidents').field('incidentData', JSON.stringify({ reporterName: 'Someone', description: 'Wet floor by Line 2', location: 'Line 2', incidentTypes: ['near_miss'], dateOccurred: new Date().toISOString() }));

beforeAll(async () => {
  app = await startTestApp();
  admin = await createAdminAgent(app);
  await expectStatus(await admin.put('/api/plant-settings/modules').send({ modules: { safety: true } }), 200);
});
afterAll(stopTestApp);

test('each is off on a new install, and unknown choices are refused', async () => {
  const { settings } = (await admin.get('/api/plant-settings')).body.data;
  expect(settings.options).toEqual({ anonymousSafetyReports: false, activityStats: false, apiTokens: false });
  await expectStatus(await setOptions({ somethingElse: true }), 400);
});

test('a safety report needs a sign-in unless the plant allows anonymous ones; those take no photos', async () => {
  expect((await report()).status).toBe(401);
  await expectStatus(await setOptions({ anonymousSafetyReports: true }), 200);
  const text = await report();
  expect([401, 403]).not.toContain(text.status);
  const withPhoto = await report().attach('photos', Buffer.from('fake'), 'photo.jpg');
  expect(withPhoto.status).toBe(400);
});

test('per-person activity for admins only when switched on; heartbeats work either way', async () => {
  expect((await admin.get('/api/activity/admin/summary')).status).toBe(403);
  expect((await admin.get('/api/user-stats/team-stats')).status).toBe(403);
  expect((await admin.post('/api/activity/heartbeat')).status).toBeLessThan(300);
  await expectStatus(await setOptions({ activityStats: true }), 200);
  expect((await admin.get('/api/activity/admin/summary')).status).toBe(200);
});
