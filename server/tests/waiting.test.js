// tests/waiting.test.js
// "Waiting for me" (services/waitingService.js): what is a person's to do, from what their
// role may see and what is switched on.

const { startTestApp, stopTestApp, createAdminAgent, createAgentWithPermissions, starter } = require('./helpers/testApp');
const { expectStatus, createLine, reportIssue } = require('./helpers/fixtures');

let app;
let admin;
let technician;
let operator;
let line;
const data = res => res.body.data;
const User = require('../models/User');
const idOf = async email => String((await User.findOne({ email }).lean())._id);
const waiting = async agent => data(await expectStatus(await agent.get('/api/waiting'), 200));

beforeAll(async () => {
  app = await startTestApp();
  admin = await createAdminAgent(app);
  technician = await createAgentWithPermissions(app, starter('technician'), { email: 'wait-tech@test.local', roleKey: 'wait_technician' });
  operator = await createAgentWithPermissions(app, starter('operator'), { email: 'wait-op@test.local', roleKey: 'wait_operator' });
  line = await createLine(admin, 'Wait Line');
});
afterAll(stopTestApp);

test('nothing waits for someone new: every part their role may see is there, and empty', async () => {
  const mine = await waiting(technician);
  expect(mine).toMatchObject({ total: 0, calls: { asked: [], mine: [] }, actions: { mine: [], passedUp: [] }, checks: { due: [], open: [] }, notices: { unread: 0 } });
  // (a technician does not answer quality holds)
  expect(mine.holds).toBeUndefined();
});

test('a call that asks for them, and the call they are on', async () => {
  const techId = await idOf('wait-tech@test.local');
  const asked = await reportIssue(operator, line._id, { description: 'Sensor fault', askForPerson: techId, urgent: 'true' });
  expect(asked.status).toBe(201);
  await expectStatus(await reportIssue(operator, line._id, { description: 'Belt slipping' }), 201);
  let mine = await waiting(technician);
  expect(mine.calls.asked).toEqual([expect.objectContaining({ description: 'Sensor fault', urgent: true, line: expect.objectContaining({ name: 'Wait Line' }) })]);
  expect(mine.calls.mine).toEqual([]);
  // The operator who reported them has nothing waiting
  expect((await waiting(operator)).calls).toEqual({ asked: [], mine: [] });

  const id = (asked.body.data.issue || asked.body.data)._id;
  await expectStatus(await technician.put(`/api/lines/${line._id}/issues/${id}`).send({ status: 'in_progress' }), 200);
  mine = await waiting(technician);
  expect(mine.calls.asked).toEqual([]);
  expect(mine.calls.mine.map(call => call.description)).toEqual(['Sensor fault']);
  expect(mine.total).toBe(1);
});

test('their open actions, late first, and what was passed up to them and not opened', async () => {
  const techId = await idOf('wait-tech@test.local');
  const { plantToday } = require('../config/timezone.config');
  const Action = require('../models/Action');
  await expectStatus(await technician.post('/api/actions').send({ what: 'Order belts', due: { date: plantToday() } }), 201);
  const late = data(await expectStatus(await technician.post('/api/actions').send({ what: 'Fix the guard', due: { date: plantToday() } }), 201));
  await Action.updateOne({ _id: late._id }, { $set: { 'due.date': '2026-01-05' } });
  const up = data(await expectStatus(await operator.post('/api/actions').send({ what: 'New scale needed' }), 201));
  await expectStatus(await operator.post(`/api/actions/${up._id}/pass-up`).send({ to: techId }), 200);

  let mine = await waiting(technician);
  expect(mine.actions.mine.map(action => [action.what, action.overdue])).toEqual([['Fix the guard', true], ['Order belts', false]]);
  expect(mine.actions.passedUp.map(action => action.what)).toEqual(['New scale needed']);
  expect(mine.notices.unread).toBe(1);
  // Opened, it is no longer waiting to be looked at
  await expectStatus(await technician.get(`/api/actions/${up._id}`), 200);
  mine = await waiting(technician);
  expect(mine.actions.passedUp).toEqual([]);
});

test('checks due for their role, and the one they started; the hold questions go to whoever answers them', async () => {
  const fields = [{ name: 'Guard in place', type: 'pass_fail', required: true }];
  const role = String((await User.findOne({ email: 'wait-tech@test.local' }).lean()).dynamicRole);
  const forTech = data(await expectStatus(await admin.post('/api/checks/plans').send({ name: 'Technician round', kind: 'pm', fields, when: { every: 'day' }, roles: [role] }), 201));
  await expectStatus(await admin.post('/api/checks/plans').send({ name: 'By hand only', kind: 'pm', fields }), 201);
  let mine = await waiting(technician);
  expect(mine.checks.due.map(check => check.name)).toEqual(['Technician round']);
  // (not the operator's: it is for the technicians)
  expect((await waiting(operator)).checks.due).toEqual([]);
  await expectStatus(await technician.post(`/api/checks/plans/${forTech._id}/start`).send({}), 200);
  mine = await waiting(technician);
  expect(mine.checks.open.map(check => check.name)).toEqual(['Technician round']);

  // A quality problem waits for hold information: for whoever answers holds, not for the technician
  await expectStatus(await reportIssue(operator, line._id, { description: 'Wrong label', isQualityRelated: 'true' }), 201);
  const quality = await createAgentWithPermissions(app, starter('quality_tech'), { email: 'wait-q@test.local', roleKey: 'wait_quality' });
  expect((await waiting(quality)).holds.needAnswer.map(row => row.description)).toEqual(['Wrong label']);
  expect((await waiting(technician)).holds).toBeUndefined();
});
