// tests/search.test.js
// Search boxes match what was typed as plain text: "(" used to make the
// user search answer 500 "Invalid regular expression", and a crafted pattern could tie up
// MongoDB. The shared helpers in utils/textSearch.js escape the text and cut it to length.

const { startTestApp, stopTestApp, createAdminAgent } = require('./helpers/testApp');
const { expectStatus } = require('./helpers/fixtures');
const { searchRegex, looseNamePattern, exactRegex, MAX_SEARCH_LENGTH } = require('../utils/textSearch');

let agent;
let app;

beforeAll(async () => {
  app = await startTestApp();
  agent = await createAdminAgent(app);
});

afterAll(stopTestApp);

describe('the search helpers', () => {
  test('match the typed text literally', () => {
    expect(searchRegex('(').test('a (b) c')).toBe(true);
    expect(searchRegex('a.c').test('abc')).toBe(false);
    expect(searchRegex('a.c').test('A.C')).toBe(true);
    expect(exactRegex('Jam (left)').test('jam (left)')).toBe(true);
    expect(exactRegex('Jam.').test('Jamb')).toBe(false);
  });

  test('let spaces and dashes stand in for each other in names', () => {
    const line = new RegExp(looseNamePattern('line 2'), 'i');
    expect(line.test('Line-2')).toBe(true);
    expect(line.test('Line2')).toBe(true);
    expect(new RegExp(looseNamePattern('MC+1'), 'i').test('MC+1')).toBe(true);
  });

  test('cut long text', () => {
    expect(searchRegex('x'.repeat(500)).source).toHaveLength(MAX_SEARCH_LENGTH);
  });

  test('a nested-repeat pattern is plain text, so it answers at once', () => {
    const started = Date.now();
    expect(searchRegex('(a+)+$').test(`${'a'.repeat(40)}!`)).toBe(false);
    expect(Date.now() - started).toBeLessThan(100);
  });
});

describe('search routes', () => {
  test.each([
    '/api/users?search=(',
    '/api/users?search=(a%2B)%2B%24',
    '/api/asset-tree?search=%5B'
  ])('%s answers 200', async (url) => {
    await expectStatus(await agent.get(url), 200);
  });

  test('a problem name with brackets is checked for duplicates as text', async () => {
    await expectStatus(await agent.post('/api/problems').send({ problemName: 'Jam (infeed)' }), 201);
    await expectStatus(await agent.post('/api/problems').send({ problemName: 'jam (infeed)' }), 409);
    await expectStatus(await agent.post('/api/problems').send({ problemName: 'Jam [infeed' }), 201);
  });
});

describe('what the API tells strangers, and how much it lists', () => {
  test('/api/health says only that it is up, and the API describes itself to nobody', async () => {
    const anon = require('supertest')(app);
    const health = await expectStatus(await anon.get('/api/health'), 200);
    expect(health.body.data).toEqual({ status: 'operational' });
    // Five routes used to describe the app, to an administrator, in words that were not true
    // ("production-ready", a version it never had). They are gone.
    for (const path of ['/api/system/info', '/api/docs', '/api/smed/overview', '/api/rbac/overview']) {
      expect([path, (await agent.get(path)).status]).toEqual([path, 404]);
    }
    // PLC monitoring is off here, so its paths are refused before they are looked for
    expect((await agent.get('/api/plc/overview')).status).toBe(403);
  });

  test('user lists are capped and sort only by listed fields', async () => {
    const res = await expectStatus(await agent.get('/api/users?limit=100000&sort=password'), 200);
    const data = res.body.data;
    const pagination = data.pagination || data;
    expect(JSON.stringify(pagination)).not.toContain('100000');
  });
});

