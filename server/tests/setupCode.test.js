// tests/setupCode.test.js
// A new install asks for the setup code from the server's log before it makes the first
// administrator, unless the plant switched that off. And names take
// letters of any language.

const request = require('supertest');
const { startTestApp, stopTestApp } = require('./helpers/testApp');
const { searchWords } = require('../utils/textSearch');

let app;
const admin = { name: 'Ana Núñez', email: 'ana@plant.example', password: 'Strong-Pass-123!' };
beforeAll(async () => { app = await startTestApp(); });
afterAll(async () => { process.env.SETUP_CODE = 'off'; await stopTestApp(); });

test('with a code set: the form is told to ask, a wrong code is refused, the right one works', async () => {
  process.env.SETUP_CODE = 'plant-2026';
  expect((await request(app).get('/api/setup/status')).body.data).toEqual({ needsFirstAdmin: true, setupCodeRequired: true });
  expect((await request(app).post('/api/setup/first-admin').send(admin)).status).toBe(403);
  expect((await request(app).post('/api/setup/first-admin').send({ ...admin, setupCode: 'nope' })).status).toBe(403);
  expect((await request(app).post('/api/setup/first-admin').send({ ...admin, setupCode: 'PLANT-2026' })).status).toBe(201);
  expect((await request(app).get('/api/setup/status')).body.data.setupCodeRequired).toBe(false);
});

test('with no code set, one is made up at start and still required', () => {
  delete process.env.SETUP_CODE;
  const { setupCode, setupCodeMatches } = require('../services/setupService');
  expect(setupCode()).toMatch(/^[0-9A-F]{8}$/);
  expect(setupCodeMatches('')).toBe(false);
  expect(setupCodeMatches(setupCode().toLowerCase())).toBe(true);
});

test('lines and products can be named in any language, and found by those words', async () => {
  const agent = request.agent(app);
  expect((await agent.post('/api/auth/login').send({ email: admin.email, password: admin.password })).status).toBe(200);
  for (const lineName of ['Línea 2', 'Fräse 3', '2号线']) {
    const res = await agent.post('/api/lines').send({ name: lineName });
    expect(res.status).toBe(201);
  }
  expect((await agent.post('/api/lines').send({ name: 'Line <2>' })).status).toBe(400);
  expect(searchWords('Atasco en la línea de galletas')).toEqual(['atasco', 'línea', 'galleta']);
});
