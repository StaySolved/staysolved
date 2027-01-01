// tests/tell.test.js
// Who is told: the rules the plant writes, who a
// rule reaches, what a person is told in the app, and the list of what was sent.

const { startTestApp, stopTestApp, createAdminAgent, createAgentWithPermissions, starter } = require('./helpers/testApp');
const { expectStatus, createLine, reportIssue } = require('./helpers/fixtures');

let app;
let admin;
let technician;
let operator;
let line;
let other;
const data = res => res.body.data;
const User = require('../models/User');
const Notice = require('../models/Notice');
const idOf = async email => String((await User.findOne({ email }).lean())._id);
const roleOf = async email => String((await User.findOne({ email }).lean()).dynamicRole);
/** What was sent settles in the background: wait for so many notices of an event */
async function sent(event, count) {
  for (let i = 0; i < 100 && await Notice.countDocuments({ event }) < count; i++) await new Promise(resolve => setTimeout(resolve, 50));
  return Notice.find({ event }).sort({ at: 1 }).lean();
}

beforeAll(async () => {
  app = await startTestApp();
  admin = await createAdminAgent(app);
  technician = await createAgentWithPermissions(app, starter('technician'), { email: 'tell-tech@test.local', roleKey: 'tell_technician' });
  operator = await createAgentWithPermissions(app, starter('operator'), { email: 'tell-op@test.local', roleKey: 'tell_operator' });
  line = await createLine(admin, 'Tell Line');
  other = await createLine(admin, 'Other Line');
});
afterAll(stopTestApp);

test('a rule is written by whoever manages them: an event, who is told, and how', async () => {
  const listed = data(await expectStatus(await admin.get('/api/tell/rules'), 200));
  expect(listed.rules).toEqual([]);
  expect(listed.events.map(event => event.key)).toEqual(['call.reported', 'call.back', 'hold.placed', 'check.failed', 'action.passed_up', 'purchase.asked', 'purchase.approved', 'call.waiting', 'action.late', 'hold.open', 'tempfix.in_place', 'check.not_done', 'purchase.late', 'problem.step_late', 'leave.unanswered']);
  await expectStatus(await technician.get('/api/tell/rules'), 403);
  const rule = { name: 'Technicians hear of calls', event: 'call.reported', roles: [await roleOf('tell-tech@test.local')], channels: ['app'] };
  await expectStatus(await technician.post('/api/tell/rules').send(rule), 403);
  await expectStatus(await admin.post('/api/tell/rules').send({ ...rule, event: 'the weather' }), 400);
  await expectStatus(await admin.post('/api/tell/rules').send({ ...rule, roles: [] }), 400);
  await expectStatus(await admin.post('/api/tell/rules').send({ ...rule, channels: ['pigeon'] }), 400);
  await expectStatus(await admin.post('/api/tell/rules').send({ ...rule, area: 'a'.repeat(24) }), 400);
  await expectStatus(await admin.post('/api/tell/rules').send(rule), 201);
  const [kept] = data(await admin.get('/api/tell/rules')).rules;
  expect(kept).toMatchObject({ name: 'Technicians hear of calls', event: 'call.reported', channels: ['app'], reaches: 1, isActive: true });
});

test('a call is reported: the people the rule names are told in the app, once, and the one who is not named is not', async () => {
  await expectStatus(await reportIssue(operator, line._id, { description: 'Wrapper jam', additionalComments: 'Film torn' }), 201);
  const notices = await sent('call.reported', 1);
  expect(notices).toEqual([expect.objectContaining({ channel: 'app', title: 'Tell Line: Wrapper jam', body: 'Film torn', link: '/dashboard', state: 'sent', to: expect.objectContaining({ name: expect.any(String) }) })]);

  const mine = data(await expectStatus(await technician.get('/api/tell/mine'), 200));
  expect(mine).toMatchObject({ unread: 1, notices: [expect.objectContaining({ title: 'Tell Line: Wrapper jam' })] });
  expect(data(await operator.get('/api/tell/mine'))).toMatchObject({ unread: 0, notices: [] });
  await expectStatus(await technician.post('/api/tell/mine/seen').send({}), 200);
  expect(data(await technician.get('/api/tell/mine')).unread).toBe(0);
});

test('a rule can be for one place and for urgent calls only; a person can say no to notices', async () => {
  const [first] = data(await admin.get('/api/tell/rules')).rules;
  const roles = first.roles.map(role => role._id);
  // Only the other line, and only urgent calls
  await expectStatus(await admin.put(`/api/tell/rules/${first._id}`).send({ name: first.name, event: first.event, roles, channels: ['app'], area: String(other._id), urgentOnly: true }), 200);
  await expectStatus(await reportIssue(operator, line._id, { description: 'Scale drift' }), 201);
  await expectStatus(await reportIssue(operator, other._id, { description: 'Scale drift' }), 201);
  await new Promise(resolve => setTimeout(resolve, 400));
  expect(await Notice.countDocuments({ event: 'call.reported' })).toBe(1);
  await expectStatus(await reportIssue(operator, other._id, { description: 'Guard open', urgent: 'true' }), 201);
  expect((await sent('call.reported', 2)).map(notice => notice.title)).toEqual(['Tell Line: Wrapper jam', 'Other Line: Guard open']);

  // The technician says no to notices in the app: the next one is not sent to them
  expect(data(await expectStatus(await technician.put('/api/tell/mine/choice').send({ app: false }), 200)).tell).toEqual({ app: false, email: true });
  await expectStatus(await reportIssue(operator, other._id, { description: 'Belt off', urgent: 'true' }), 201);
  await new Promise(resolve => setTimeout(resolve, 400));
  expect(await Notice.countDocuments({ event: 'call.reported' })).toBe(2);
  await technician.put('/api/tell/mine/choice').send({ app: true });
});

test('by email: a notice whose email is given up says so', async () => {
  const emailService = require('../services/emailService');
  const handedOver = [];
  const queue = jest.spyOn(emailService, 'queue').mockImplementation((message, onGivenUp) => { handedOver.push({ message, onGivenUp }); return true; });
  emailService.isEnabled = true;
  try {
    expect(await require('../services/tellService').direct(await idOf('tell-tech@test.local'), 'action.given', { title: 'Order the belt' }, { email: true })).toBeTruthy();
    const byEmail = () => Notice.findOne({ channel: 'email', title: 'Order the belt' }).lean();
    expect((await byEmail()).state).toBe('sent');
    await handedOver[0].onGivenUp(new Error('Invalid login: 535 wrong password'));
    expect(await byEmail()).toMatchObject({ state: 'failed', error: 'Invalid login: 535 wrong password' });
  } finally {
    await Notice.deleteMany({ title: 'Order the belt' });
    emailService.isEnabled = false;
    queue.mockRestore();
  }
});

test('by email: kept as failed, with why, where email is not set up or the person has no address', async () => {
  const [first] = data(await admin.get('/api/tell/rules')).rules;
  await expectStatus(await admin.put(`/api/tell/rules/${first._id}`).send({ name: first.name, event: first.event, people: [await idOf('tell-tech@test.local')], channels: ['email'] }), 200);
  await expectStatus(await reportIssue(operator, line._id, { description: 'Oven fault' }), 201);
  const failed = data(await expectStatus(await admin.get('/api/tell/sent?failed=true'), 200)).notices;
  // (it settles in the background)
  for (let i = 0; i < 40 && !(await Notice.countDocuments({ state: 'failed' })); i++) await new Promise(resolve => setTimeout(resolve, 50));
  const kept = await Notice.findOne({ state: 'failed' }).lean();
  expect(kept).toMatchObject({ channel: 'email', error: 'Email is not set up', title: 'Tell Line: Oven fault' });
  expect(Array.isArray(failed)).toBe(true);
  await expectStatus(await technician.get('/api/tell/sent'), 403);
});

test('a rule that is switched off tells nobody; removed, the event goes back to the plant\'s own channels (none here)', async () => {
  const [first] = data(await admin.get('/api/tell/rules')).rules;
  const body = { name: first.name, event: first.event, roles: [await roleOf('tell-tech@test.local')], channels: ['app'] };
  await expectStatus(await admin.put(`/api/tell/rules/${first._id}`).send({ ...body, isActive: false }), 200);
  const before = await Notice.countDocuments({});
  await expectStatus(await reportIssue(operator, line._id, { description: 'Label skew' }), 201);
  await new Promise(resolve => setTimeout(resolve, 400));
  expect(await Notice.countDocuments({})).toBe(before);
  await expectStatus(await admin.delete(`/api/tell/rules/${first._id}`), 200);
  expect(data(await admin.get('/api/tell/rules')).rules).toEqual([]);
});

test('an action passed up tells the person it went to, with no rule written', async () => {
  const action = data(await expectStatus(await operator.post('/api/actions').send({ what: 'Order a new scale' }), 201));
  await expectStatus(await operator.post(`/api/actions/${action._id}/pass-up`).send({ to: await idOf('tell-tech@test.local'), note: 'Needs a purchase' }), 200);
  const [notice] = await sent('action.passed_up', 1);
  expect(notice).toMatchObject({ channel: 'app', title: 'Passed up to you: Order a new scale', body: 'Needs a purchase', link: '/actions' });
  expect(data(await technician.get('/api/tell/mine')).notices[0].title).toBe('Passed up to you: Order a new scale');
});

describe('something that has been in a state this long', () => {
  const tellService = require('../services/tellService');
  const later = minutes => new Date(Date.now() + minutes * 60000);
  let techId;
  let opId;

  test('a call nobody started: told once after the rule\'s wait, and again further up after a longer one', async () => {
    techId = await idOf('tell-tech@test.local');
    opId = await idOf('tell-op@test.local');
    const events = data(await admin.get('/api/tell/rules')).events;
    expect(events.find(event => event.key === 'call.waiting')).toMatchObject({ state: true, usual: 15 });
    await expectStatus(await admin.post('/api/tell/rules').send({ name: 'Waiting 15', event: 'call.waiting', people: [techId], after: -5 }), 400);
    // (left out, the wait is the usual one)
    const first = data(await expectStatus(await admin.post('/api/tell/rules').send({ name: 'Waiting 15', event: 'call.waiting', people: [techId] }), 201));
    expect(first.after).toBe(15);
    await expectStatus(await admin.post('/api/tell/rules').send({ name: 'Waiting 45', event: 'call.waiting', people: [opId], after: 45 }), 201);

    await expectStatus(await reportIssue(operator, line._id, { description: 'Feeder empty' }), 201);
    const about = notices => notices.filter(notice => notice.title === 'Tell Line: Feeder empty').map(notice => notice.to.name);
    expect(about(await tellService.sweep(later(10)))).toEqual([]);
    const told = await tellService.sweep(later(16));
    expect(about(told)).toHaveLength(1);
    expect(told.find(notice => notice.title === 'Tell Line: Feeder empty')).toMatchObject({ event: 'call.waiting', channel: 'app', link: '/dashboard' });
    // Once: the next look tells nobody of it again
    expect(about(await tellService.sweep(later(20)))).toEqual([]);
    // Still waiting at 45 minutes: the second rule tells the next person
    expect(about(await tellService.sweep(later(46)))).toHaveLength(1);
    expect(about(await tellService.sweep(later(60)))).toEqual([]);
  });

  test('a call someone started is no longer waiting; one that waited before the rule was written is left alone', async () => {
    const issues = require('../models/Issue');
    const started = await reportIssue(operator, line._id, { description: 'Cutter dull' });
    const id = (started.body.data.issue || started.body.data)._id;
    await expectStatus(await technician.put(`/api/lines/${line._id}/issues/${id}`).send({ status: 'in_progress' }), 200);
    const titles = (await tellService.sweep(later(120))).map(notice => notice.title);
    expect(titles).not.toContain('Tell Line: Cutter dull');
    // An old open call: reported two hours before any rule for it
    const old = await reportIssue(operator, other._id, { description: 'Old jam' });
    await issues.updateOne({ _id: (old.body.data.issue || old.body.data)._id }, { $set: { createdAt: new Date(Date.now() - 2 * 3600000) } }, { timestamps: false });
    expect((await tellService.sweep(later(1))).map(notice => notice.title)).not.toContain('Other Line: Old jam');
  });

  test('a wait longer than a month still tells: the look back counts from the end of the wait', async () => {
    const DAYS = 24 * 60;
    const rule = data(await expectStatus(await admin.post('/api/tell/rules').send({ name: 'Waiting 40 days', event: 'call.waiting', people: [techId], after: 40 * DAYS }), 201));
    await expectStatus(await reportIssue(operator, line._id, { description: 'Hopper cracked' }), 201);
    const about = notices => notices.filter(notice => notice.title === 'Tell Line: Hopper cracked');
    // (the shorter rules above tell of it first; then, after 40 days, this one)
    await tellService.sweep(later(39 * DAYS));
    expect(about(await tellService.sweep(later(40 * DAYS + 1)))).toHaveLength(1);
    await expectStatus(await admin.delete(`/api/tell/rules/${rule._id}`), 200);
  });

  test('an action past its day, and a hold still open, are told of after their waits', async () => {
    await expectStatus(await admin.post('/api/tell/rules').send({ name: 'Late actions', event: 'action.late', people: [techId] }), 201);
    await expectStatus(await admin.post('/api/tell/rules').send({ name: 'Holds open a day', event: 'hold.open', people: [techId], after: 1440 }), 201);
    const today = require('../config/timezone.config').plantToday();
    await expectStatus(await operator.post('/api/actions').send({ what: 'Replace the guard', due: { date: today } }), 201);
    await expectStatus(await admin.post('/api/quality/holds').send({ title: 'Pallet 12: wrong label', source: 'stock', location: 'Dock 2' }), 201);
    expect((await tellService.sweep(later(5))).map(notice => notice.title).filter(title => /guard|Pallet/.test(title))).toEqual([]);
    // Two days on: the action's day has passed, and the hold has been open over a day
    const titles = (await tellService.sweep(later(2 * 1440))).map(notice => notice.title);
    expect(titles).toEqual(expect.arrayContaining(['Late: Replace the guard', 'Still on hold: Pallet 12: wrong label']));
  });
});

describe('on call', () => {
  test('a supervisor says who is on call for a trade this week; a rule for whoever is on call reaches that person', async () => {
    const Trade = require('../models/Trade');
    const trade = await Trade.create({ name: 'Electrical' });
    const supervisor = await createAgentWithPermissions(app, ['VIEW_DASHBOARD', 'MANAGE_ON_CALL'], { email: 'tell-sup@test.local', roleKey: 'tell_supervisor' });
    const techId = await idOf('tell-tech@test.local');
    const seen = data(await expectStatus(await operator.get('/api/tell/on-call'), 200));
    expect(seen.weeks).toHaveLength(2);
    expect(seen.trades.find(one => one.name === 'Electrical').onCall).toEqual({});
    // (the list of people is for whoever sets it)
    expect(seen.people).toEqual([]);
    const [week, next] = seen.weeks;
    await expectStatus(await operator.put('/api/tell/on-call').send({ trade: String(trade._id), week, person: techId }), 403);
    await expectStatus(await supervisor.put('/api/tell/on-call').send({ trade: String(trade._id), week: '2020-01-06', person: techId }), 400);
    const set = data(await expectStatus(await supervisor.put('/api/tell/on-call').send({ trade: String(trade._id), week, person: techId }), 200));
    expect(set.trades.find(one => one.name === 'Electrical').onCall[week]).toMatchObject({ name: expect.any(String) });
    expect(set.trades.find(one => one.name === 'Electrical').onCall[next]).toBeUndefined();

    // A rule that tells whoever is on call for the electricians
    const rule = data(await expectStatus(await admin.post('/api/tell/rules').send({ name: 'Holds to the electrician on call', event: 'hold.placed', onCall: [String(trade._id)] }), 201));
    expect(data(await admin.get('/api/tell/rules')).rules.find(one => one._id === String(rule._id))).toMatchObject({ reaches: 1, onCall: [expect.objectContaining({ name: 'Electrical' })] });
    await expectStatus(await admin.post('/api/quality/holds').send({ title: 'Burnt connector lot', source: 'supplier', location: 'Stores' }), 201);
    const [notice] = await sent('hold.placed', 1);
    expect(notice).toMatchObject({ title: 'On hold: Burnt connector lot', channel: 'app' });
    expect(String(notice.to.person)).toBe(techId);

    // Nobody on call: the rule reaches nobody, and says so
    await expectStatus(await supervisor.put('/api/tell/on-call').send({ trade: String(trade._id), week, person: null }), 200);
    expect(data(await admin.get('/api/tell/rules')).rules.find(one => one._id === String(rule._id)).reaches).toBe(0);
  });
});

