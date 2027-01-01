// tests/noSignIn.test.js
// A person on record with no sign-in: a temp, a contractor, an outside firm.
// They can be named on a fix and hold no permissions; nothing lets them in. And an account
// can have a last day: from the day after, sign-in is refused and open sessions stop.

const request = require('supertest');
const { startTestApp, stopTestApp, createAdminAgent, createAgentWithPermissions, starter } = require('./helpers/testApp');
const { createLine, reportIssue, createResolutionOptions, expectStatus } = require('./helpers/fixtures');
const tz = require('../config/timezone.config');
const User = require('../models/User');
const Role = require('../models/Role');

let app;
let admin;
let line;
let options;
const listed = async name => (await admin.get('/api/users').query({ limit: 100 })).body.data.users.find(user => user.name === name);
const day = offset => { const d = new Date(`${tz.plantToday()}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + offset); return d.toISOString().slice(0, 10); };

beforeAll(async () => {
  app = await startTestApp();
  admin = await createAdminAgent(app);
  line = await createLine(admin, 'Line Contractors');
  options = await createResolutionOptions(admin);
});
afterAll(stopTestApp);

describe('a person on record with no sign-in', () => {
  let acme;

  test('is added with a name and nothing to sign in with', async () => {
    const made = await expectStatus(await admin.post('/api/auth/register').send({ name: 'Acme Electric', noSignIn: true }), 201);
    expect(made.body.data.user).toMatchObject({ name: 'Acme Electric', noSignIn: true });
    acme = await User.findOne({ name: 'Acme Electric' }).select('+password').lean();
    expect([acme.email, acme.badgeNumber, acme.password]).toEqual([undefined, undefined, undefined]);
    expect(await listed('Acme Electric')).toMatchObject({ noSignIn: true, primaryRole: null });
    // An email, a badge number or a password says they do sign in: one or the other
    await expectStatus(await admin.post('/api/auth/register').send({ name: 'Half And Half', noSignIn: true, email: 'half@test.local' }), 400);
    await expectStatus(await admin.post('/api/auth/register').send({ name: 'Half And Half', noSignIn: true, password: 'Strong-Pass-123!' }), 400);
    // Two contractors of the same name are two people: nothing has to be unique
    await expectStatus(await admin.post('/api/auth/register').send({ name: 'Temp Worker', noSignIn: true }), 201);
    await expectStatus(await admin.post('/api/auth/register').send({ name: 'Temp Worker', noSignIn: true }), 201);
  });

  test('holds no role, and nothing lets them in', async () => {
    const role = await Role.findOne({});
    const given = await expectStatus(await admin.post(`/api/rbac/users/${acme._id}/roles`).send({ roleId: String(role._id), isPrimary: true }), 400);
    expect(given.body.message).toBe('A person with no sign-in holds no role');
    // Nothing to type that finds them
    expect((await request(app).post('/api/auth/login').send({ email: 'Acme Electric', password: 'anything-at-all' })).status).not.toBe(200);
  });

  test('can be named on a fix beside the person who records it', async () => {
    const technician = await createAgentWithPermissions(app, starter('technician'), { email: 'fixer@test.local', roleKey: 'nosign_tech' });
    // The resolve form offers the plant's people, the ones with no sign-in among them, and not the asker
    const offered = (await expectStatus(await technician.get('/api/lines/fixers'), 200)).body.data.people;
    expect(offered.find(one => one.name === 'Acme Electric')).toMatchObject({ noSignIn: true });
    expect(offered.some(one => one.name === 'nosign_tech')).toBe(false);
    // Someone who may not resolve issues is not handed the list of people
    const onlooker = await createAgentWithPermissions(app, ['VIEW_LINES'], { email: 'looks@test.local', roleKey: 'nosign_looker' });
    expect((await onlooker.get('/api/lines/fixers')).status).toBe(403);
    const id = (r => (r.body.data.issue || r.body.data)._id)(await expectStatus(await reportIssue(admin, line._id, { description: 'Panel tripped' }), 201));
    // Someone who is not one of the plant's people is refused, and nothing is resolved
    const stranger = await technician.put(`/api/lines/${line._id}/issues/${id}`).send({
      status: 'resolved', resolution: { rootCause: options.rootCause, actionsTaken: [options.actionTaken] }, alsoFixedBy: ['6b0000000000000000000001']
    });
    expect(stranger.status).toBe(400);
    await expectStatus(await technician.put(`/api/lines/${line._id}/issues/${id}`).send({
      status: 'resolved', resolution: { rootCause: options.rootCause, actionsTaken: [options.actionTaken] }, alsoFixedBy: [String(acme._id)]
    }), 200);
    const issue = (await admin.get(`/api/lines/${line._id}/issues`)).body.data.issues.find(one => one._id === id);
    expect(issue.resolvedBy.map(person => person.name).sort()).toEqual(['Acme Electric', 'nosign_tech']);
  });

  test('can be the person someone reports to, or their stand-in', async () => {
    const person = await User.findOne({ email: 'fixer@test.local' });
    await expectStatus(await admin.put(`/api/users/${person._id}`).send({ standIn: String(acme._id) }), 200);
    expect((await listed('nosign_tech')).standIn).toMatchObject({ name: 'Acme Electric' });
  });
});

describe('an account with a last day', () => {
  const temp = { email: 'temp@test.local', password: 'Test-Pass-123!' };
  let agent;
  let id;

  beforeAll(async () => {
    agent = await createAgentWithPermissions(app, ['VIEW_LINES'], { email: temp.email, roleKey: 'ending_temp' });
    id = (await User.findOne({ email: temp.email }))._id;
  });

  test('works through its last day', async () => {
    await expectStatus(await admin.put(`/api/users/${id}`).send({ endsOn: day(0) }), 200);
    expect(await listed('ending_temp')).toMatchObject({ endsOn: day(0), ended: false });
    expect((await agent.get('/api/lines')).status).toBe(200);
    expect((await request(app).post('/api/auth/login').send(temp)).status).toBe(200);
  });

  test('from the day after: the open session stops, it is not renewed, and sign-in is refused in words', async () => {
    await expectStatus(await admin.put(`/api/users/${id}`).send({ endsOn: day(-1) }), 200);
    expect(await listed('ending_temp')).toMatchObject({ endsOn: day(-1), ended: true });
    expect((await agent.get('/api/lines')).status).toBe(401);
    expect((await agent.post('/api/auth/refresh-token')).status).toBe(401);
    const refused = await request(app).post('/api/auth/login').send(temp);
    expect(refused.status).toBe(403);
    expect(refused.body.message).toBe('This account ended. Ask an administrator if you still need it.');
    // A wrong password learns nothing about the account
    const wrong = await request(app).post('/api/auth/login').send({ ...temp, password: 'Wrong-Pass-123!' });
    expect(wrong.status).not.toBe(403);
    expect(wrong.body.message).not.toMatch(/ended/);
  });

  test('an administrator gives it more days, or takes the end away', async () => {
    await expectStatus(await admin.put(`/api/users/${id}`).send({ endsOn: day(30) }), 200);
    expect((await request(app).post('/api/auth/login').send(temp)).status).toBe(200);
    await expectStatus(await admin.put(`/api/users/${id}`).send({ endsOn: '' }), 200);
    expect(await listed('ending_temp')).toMatchObject({ endsOn: null, ended: false });
    await expectStatus(await admin.put(`/api/users/${id}`).send({ endsOn: 'next week' }), 400);
    await expectStatus(await admin.put(`/api/users/${id}`).send({ endsOn: '2026-02-31' }), 400);
  });

  test('a person can be added with a last day', async () => {
    await expectStatus(await admin.post('/api/auth/register').send({ name: 'Summer Temp', email: 'summer@test.local', password: 'Strong-Pass-123!', endsOn: day(60) }), 201);
    expect(await listed('Summer Temp')).toMatchObject({ endsOn: day(60), ended: false, noSignIn: false });
  });
});
