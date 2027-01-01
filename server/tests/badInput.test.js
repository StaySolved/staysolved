// tests/badInput.test.js
// Malformed input is the caller's mistake, not a server error. 62 routes declared input
// rules they never checked, and routes with no id rule answered a bad id with a 500.

const { startTestApp, stopTestApp, createAdminAgent } = require('./helpers/testApp');
const { createLine, reportIssue } = require('./helpers/fixtures');

let admin;
beforeAll(async () => { admin = await createAdminAgent(await startTestApp()); });
afterAll(stopTestApp);

test('an id that isn\'t one answers 400, with or without the route\'s own check', async () => {
  // Routes that declare an id rule
  expect((await admin.get('/api/rbac/roles/not-an-id')).status).toBe(400);
  expect((await admin.delete('/api/long-term-reasons/not-an-id')).status).toBe(400);
  expect((await admin.delete('/api/resolution/root-causes/not-an-id')).status).toBe(400);
  // A route with no rule of its own: the failed cast is answered as 400
  expect((await admin.get('/api/users/not-an-id')).status).toBe(400);
});

test('a well-formed id for something that isn\'t there is still 404', async () => {
  expect((await admin.get('/api/lines/000000000000000000000000')).status).toBe(404);
});

test('the app\'s own requests still fit the rules that are now checked', async () => {
  // The asset pickers ask for the whole tree
  expect((await admin.get('/api/asset-tree?limit=500')).status).toBe(200);
  // Lists send empty filters to mean "no filter"
  expect((await admin.get('/api/asset-tree?search=&status=&criticality=')).status).toBe(200);
  expect((await admin.get('/api/help/admin/articles?category=&published=')).status).toBe(200);
  expect((await admin.get('/api/quality/analytics/recent-dispositions?limit=10')).status).toBe(200);
});

// A note sent as an object was saved as the words "[object Object]", and one sent as a list
// answered with the code's own error, "value.match is not a function"
test('free text has to be text: an object or a list is refused, not saved as junk', async () => {
  const line = await createLine(admin, 'Line Bad Input');
  const created = await reportIssue(admin, line._id, { description: 'Conveyor jam' });
  const id = (created.body.data.issue || created.body.data)._id;
  const notes = `/api/lines/${line._id}/issues/${id}/work-notes`;
  for (const text of [{ $gt: '' }, { a: 1 }, ['a', 'b'], []]) {
    const res = await admin.post(notes).send({ text });
    expect(res.status).toBe(400);
    expect(res.body.message).toContain('Must be text');
    expect(JSON.stringify(res.body)).not.toContain('is not a function');
  }
  // The same rule on the report's comment
  expect((await admin.put(`/api/lines/${line._id}/issues/${id}/edit`).send({ additionalComments: { a: 1 } })).status).toBe(400);
  const Issue = require('../models/Issue');
  const issue = await Issue.findById(id).lean();
  expect(JSON.stringify(issue)).not.toContain('[object Object]');
  // Ordinary text, and a number where text is expected, are taken as before
  expect((await admin.post(notes).send({ text: 'Checked the belt' })).status).toBe(200);
  expect((await admin.post(notes).send({ text: 42 })).status).toBe(200);
});

// A 2 MB note was refused with a 2 MB answer
test('a refused request says what is wrong without sending the value back', async () => {
  const line = await createLine(admin, 'Line Echo');
  const created = await reportIssue(admin, line._id, { description: 'Sensor fault' });
  const id = (created.body.data.issue || created.body.data)._id;
  const long = 'x'.repeat(5000);
  const res = await admin.post(`/api/lines/${line._id}/issues/${id}/work-notes`).send({ text: long });
  expect(res.status).toBe(400);
  expect(res.body.message).toContain('between 1 and 500 characters');
  expect(res.body.details.fields[0]).toMatchObject({ path: 'text' });
  expect(JSON.stringify(res.body).length).toBeLessThan(1000);
});

// The body is cleaned of database operators once it is read; before,
// only the address and its query were, and a body of {"email": {"$ne": null}} reached the route
test('a body carries no database operators: a key starting with "$" is taken out', async () => {
  const { cleanBody } = require('../middleware/cleanBody');
  const pass = (url, body) => { const req = { originalUrl: url, body }; cleanBody(req, {}, () => {}); return req.body; };
  expect(pass('/api/auth/login', { email: { $ne: null }, password: 'x' })).toEqual({ email: {}, password: 'x' });
  expect(pass('/api/lines', { list: [{ name: 'A', where: { $gt: '' } }] })).toEqual({ list: [{ name: 'A', where: {} }] });
  // A key with a dot is not an operator: forms send them
  expect(pass('/api/forms/x', { 'names.es': 'Línea' })).toEqual({ 'names.es': 'Línea' });
  // The Claude connector's filters use operators on purpose, and checks them itself
  expect(pass('/api/mcp?x=1', { params: { arguments: { filters: { createdAt: { $gte: '2026-01-01' } } } } }).params.arguments.filters.createdAt).toEqual({ $gte: '2026-01-01' });
  // Through the app: a sign-in with an operator for an email signs nobody in
  const request = require('supertest');
  const res = await request(require('../app')).post('/api/auth/login').send({ email: { $ne: null }, password: { $ne: null } });
  expect([400, 401]).toContain(res.status);
});
