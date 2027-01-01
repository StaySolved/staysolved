// tests/views.test.js
// Views (services/viewService.js): how a person left a page, their own saved views by
// name, and the view a role opens a page on.

const { startTestApp, stopTestApp, createAdminAgent, createAgentWithPermissions, starter } = require('./helpers/testApp');
const { expectStatus } = require('./helpers/fixtures');

let app;
let admin;
let technician;
let other;
const data = res => res.body.data;
const PAGE = '/issue-analytics';
const views = async (agent, page = PAGE) => data(await expectStatus(await agent.get('/api/views').query({ page }), 200));

beforeAll(async () => {
  app = await startTestApp();
  admin = await createAdminAgent(app);
  technician = await createAgentWithPermissions(app, starter('technician'), { email: 'view-tech@test.local', roleKey: 'view_technician' });
  other = await createAgentWithPermissions(app, starter('operator'), { email: 'view-op@test.local', roleKey: 'view_operator' });
});
afterAll(stopTestApp);

test('a page remembers how a person left it, each person their own', async () => {
  expect(await views(technician)).toEqual({ named: [], last: null, roleDefault: null });
  await expectStatus(await technician.put('/api/views/last').send({ page: '/not-a-page', query: 'range=90' }), 400);
  await expectStatus(await technician.put('/api/views/last').send({ page: '/changeovers/templates/:id', query: '' }), 400);
  await expectStatus(await technician.put('/api/views/last').send({ page: PAGE, query: 'x'.repeat(1001) }), 400);
  await expectStatus(await technician.put('/api/views/last').send({ page: PAGE, query: '?shift=second&range=90' }), 200);
  // (kept in a steady order, without the "?")
  expect((await views(technician)).last).toBe('range=90&shift=second');
  expect((await views(other)).last).toBeNull();
  // Left with nothing narrowed: that is remembered too
  await expectStatus(await technician.put('/api/views/last').send({ page: PAGE, query: '' }), 200);
  expect((await views(technician)).last).toBe('');
});

test('a person keeps views of their own by name: saved, saved again under the same name, removed', async () => {
  await expectStatus(await technician.post('/api/views').send({ page: PAGE, name: '', query: 'range=30' }), 400);
  const first = data(await expectStatus(await technician.post('/api/views').send({ page: PAGE, name: 'Nights, 3 months', query: 'range=90&shift=third' }), 201));
  await expectStatus(await technician.post('/api/views').send({ page: PAGE, name: 'Line 3', query: 'line=abc' }), 201);
  await expectStatus(await technician.post('/api/views').send({ page: PAGE, name: 'Nights, 3 months', query: 'range=30&shift=third' }), 201);
  expect((await views(technician)).named.map(view => [view.name, view.query])).toEqual([['Line 3', 'line=abc'], ['Nights, 3 months', 'range=30&shift=third']]);
  // Nobody else sees them, or removes them
  expect((await views(other)).named).toEqual([]);
  await expectStatus(await other.delete(`/api/views/${first._id}`), 404);
  await expectStatus(await technician.delete(`/api/views/${first._id}`), 200);
  expect((await views(technician)).named.map(view => view.name)).toEqual(['Line 3']);
  // A view belongs to its page
  expect((await views(technician, '/timeline')).named).toEqual([]);
});

test('a role opens a page on a view: set by whoever manages roles, read by the people of that role', async () => {
  const role = String((await require('../models/User').findOne({ email: 'view-tech@test.local' }).lean()).dynamicRole);
  await expectStatus(await technician.put('/api/views/roles').send({ page: PAGE, role, query: 'range=7' }), 403);
  await expectStatus(await admin.put('/api/views/roles').send({ page: PAGE, role: 'a'.repeat(24), query: 'range=7' }), 400);
  await expectStatus(await admin.put('/api/views/roles').send({ page: PAGE, role, query: 'range=7' }), 200);
  expect((await views(technician)).roleDefault).toBe('range=7');
  expect((await views(other)).roleDefault).toBeNull();
  expect(data(await expectStatus(await admin.get('/api/views/roles').query({ page: PAGE }), 200)).defaults).toEqual([expect.objectContaining({ query: 'range=7', role: expect.objectContaining({ name: expect.any(String) }) })]);
  // Taken away again
  await expectStatus(await admin.put('/api/views/roles').send({ page: PAGE, role, query: null }), 200);
  expect((await views(technician)).roleDefault).toBeNull();
});

test('a view of one\'s own is sent on a schedule: at its hour, once a day, to its owner, with the numbers in it', async () => {
  const moment = require('moment-timezone');
  const { getFacilityTimezone } = require('../config/timezone.config');
  const viewService = require('../services/viewService');
  const Notice = require('../models/Notice');
  const view = data(await expectStatus(await admin.post('/api/views').send({ page: '/numbers', name: 'The week', query: 'days=7' }), 201));
  await expectStatus(await admin.put(`/api/views/${view._id}/schedule`).send({ every: 'hourly' }), 400);
  await expectStatus(await admin.put(`/api/views/${view._id}/schedule`).send({ every: 'day', hour: 30 }), 400);
  // Nobody else sets it
  await expectStatus(await technician.put(`/api/views/${view._id}/schedule`).send({ every: 'day', hour: 7 }), 404);
  const kept = data(await expectStatus(await admin.put(`/api/views/${view._id}/schedule`).send({ every: 'week', weekday: 1, hour: 7 }), 200));
  expect(kept.send).toMatchObject({ every: 'week', weekday: 1, hour: 7 });
  expect((await views(admin, '/numbers')).named[0].send).toMatchObject({ every: 'week', weekday: 1, hour: 7 });

  // A Monday at 7 by the plant's clock: sent. An hour early, or on a Tuesday: not.
  const monday = moment.tz('2026-11-30 07:10', getFacilityTimezone());
  expect(await viewService.sendDue(monday.clone().subtract(1, 'hour').toDate())).toBe(0);
  expect(await viewService.sendDue(monday.clone().add(1, 'day').toDate())).toBe(0);
  expect(await viewService.sendDue(monday.toDate())).toBe(1);
  // Once that day
  expect(await viewService.sendDue(monday.clone().add(20, 'minutes').toDate())).toBe(0);
  const [notice] = await Notice.find({ event: 'view.scheduled' }).lean();
  expect(notice).toMatchObject({ title: 'The week', link: '/numbers?days=7', channel: 'app' });
  expect(notice.body).toContain('Problems open now: 0');
  // The next Monday it goes again; switched off, it does not
  expect(await viewService.sendDue(monday.clone().add(7, 'days').toDate())).toBe(1);
  await expectStatus(await admin.put(`/api/views/${view._id}/schedule`).send({ every: null }), 200);
  expect(await viewService.sendDue(monday.clone().add(14, 'days').toDate())).toBe(0);
  // It is a person's own: no rule can be written for it
  expect(data(await admin.get('/api/tell/rules')).events.map(event => event.key)).not.toContain('view.scheduled');
  await expectStatus(await admin.post('/api/tell/rules').send({ name: 'x', event: 'view.scheduled', channels: ['plant'] }), 400);
});

