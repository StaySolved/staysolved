// tests/problemSolving.test.js
// Problem solving: a record is offered once a problem has come back as
// often as the plant says, opened with that problem's calls, worked (contained by a temporary
// fix, its cause said, what was changed, waiting on an answer), closed only when its actions
// are done and someone other than its owner says the fix held; a new call joins it while it
// is open and opens it again after it closed. Its kinds carry their questions and step days.

const mongoose = require('mongoose');
const { startTestApp, stopTestApp, createAdminAgent, createAgentWithPermissions } = require('./helpers/testApp');
const { createLine, reportIssue } = require('./helpers/fixtures');

let app;
let admin;
let owner;
let other;
let viewer;
let line;
let problem;
const PROBLEM = 'Seal jaw too hot';
const data = res => res.body.data;
// A problem comes back: each call is reported after the one before it was closed
const report = async () => {
  const sent = await reportIssue(admin, line._id, { description: PROBLEM });
  await mongoose.model('Issue').updateMany({ description: PROBLEM, status: { $ne: 'resolved' } }, { $set: { status: 'resolved', resolvedAt: new Date() } });
  return sent;
};

beforeAll(async () => {
  app = await startTestApp();
  admin = await createAdminAgent(app);
  await admin.put('/api/plant-settings/modules').send({ modules: { problem_solving: true } });
  line = await createLine(admin, 'Line Solve');
  for (let n = 0; n < 3; n += 1) await report();
  problem = await mongoose.model('Problem').findOne({ problemName: PROBLEM }).lean();
  const works = ['VIEW_PROBLEM_SOLVING', 'OPEN_PROBLEM_SOLVING', 'VIEW_LINES', 'VIEW_ACTIONS'];
  owner = await createAgentWithPermissions(app, works, { email: 'ps.owner@test.local', roleKey: 'ps_owner' });
  other = await createAgentWithPermissions(app, works, { email: 'ps.other@test.local', roleKey: 'ps_other' });
  viewer = await createAgentWithPermissions(app, ['VIEW_PROBLEM_SOLVING'], { email: 'ps.viewer@test.local', roleKey: 'ps_viewer' });
});
afterAll(stopTestApp);

let record;

test('its kinds are the plant\'s list, each with its questions and the days of each step', async () => {
  const lists = data(await admin.get('/api/lists')).lists;
  const kinds = lists.find(one => one.key === 'problem_solving_kinds');
  expect(kinds.entries.map(entry => entry.key)).toEqual(['five_whys', 'eight_d', 'complaint']);
  expect(kinds.entries[0].extra).toEqual({ fields: [], days: { contain: 1, cause: 7, close: 30 } });
  const id = kinds.entries[0]._id;
  expect((await admin.put(`/api/lists/problem_solving_kinds/entries/${id}`).send({ extra: { days: { cause: 400 } } })).status).toBe(400);
  const changed = await admin.put(`/api/lists/problem_solving_kinds/entries/${id}`).send({ extra: { fields: [{ name: 'Where was it seen', type: 'text' }], days: { cause: 5 } } });
  expect(changed.status).toBe(200);
  expect(data(changed).extra).toMatchObject({ days: { contain: 1, cause: 5, close: 30 }, fields: [expect.objectContaining({ name: 'Where was it seen' })] });
});

test('is offered once a problem has come back as often as the plant says, and opened with its calls', async () => {
  expect(data(await owner.get('/api/problem-solving/offer').query({ problem: String(problem._id), line: String(line._id) }))).toMatchObject({ offered: true, count: 3, times: 3 });
  expect((await viewer.post('/api/problem-solving').send({ kind: 'five_whys', title: 'x' })).status).toBe(403);
  expect((await owner.post('/api/problem-solving').send({ kind: 'no_such', title: 'x' })).status).toBe(400);
  const opened = await owner.post('/api/problem-solving').send({ kind: 'five_whys', title: 'Seal jaw runs hot on Line Solve', problem: String(problem._id), line: String(line._id), answers: { where_was_it_seen: 'Left jaw' } });
  expect(opened.status).toBe(201);
  record = data(opened);
  expect(record.number).toMatch(/^PS\d{4}-\d{4}$/);
  expect(record.calls).toHaveLength(3);
  expect(record.answers).toEqual([expect.objectContaining({ field: 'where_was_it_seen', value: 'Left jaw' })]);
  expect(record.steps.contain.due).toEqual(expect.any(String));
  expect(new Date(record.steps.cause.due) - new Date(record.steps.contain.due)).toBe(4 * 24 * 3600 * 1000);
  expect(data(await owner.get('/api/problem-solving/offer').query({ problem: String(problem._id), line: String(line._id) }))).toMatchObject({ offered: false, open: expect.objectContaining({ number: record.number }) });
  // A call of the problem says the record is open against it
  const call = await mongoose.model('Issue').findOne({ problem: problem._id }).sort({ createdAt: -1 }).lean();
  const against = data(await admin.get(`/api/lines/${line._id}/issues/${call._id}/seen-before`)).openAgainst;
  expect(against).toEqual(expect.arrayContaining([expect.objectContaining({ kind: 'problem_solving', what: expect.stringContaining(record.number) })]));
  // A new call of the problem joins it while it is open
  await report();
  expect(data(await owner.get(`/api/problem-solving/${record._id}`)).calls).toHaveLength(4);
});

test('is worked by its owner and team: contained by a temporary fix, its cause, what changed, a wait', async () => {
  const fix = await mongoose.model('Issue').findOne({ problem: problem._id }).sort({ createdAt: 1 });
  fix.status = 'resolved';
  fix.resolution = { ...(fix.resolution || {}), temporary: { isTemporary: true, needs: 'A new heater' } };
  await fix.save({ validateBeforeSave: false });
  expect((await other.put(`/api/problem-solving/${record._id}`).send({ waitingOn: 'Heater maker' })).status).toBe(403);
  expect((await owner.put(`/api/problem-solving/${record._id}`).send({ containment: { kind: 'temporary_fix', item: String(line._id) } })).status).toBe(404);
  const worked = data(await owner.put(`/api/problem-solving/${record._id}`).send({
    containment: { kind: 'temporary_fix', item: String(fix._id), says: 'Lowered the set point' },
    cause: { says: 'The thermocouple sat loose and read low' },
    changed: [{ kind: 'setting', says: 'Seal temperature limit' }, { kind: 'document', says: 'Heater check in the PM' }],
    waitingOn: 'An answer from the heater maker',
    team: [String((await mongoose.model('User').findOne({ email: 'ps.other@test.local' }).lean())._id)]
  }));
  expect(worked.steps.contain.doneAt).toEqual(expect.any(String));
  expect(worked.steps.cause.doneAt).toEqual(expect.any(String));
  expect(worked).toMatchObject({ containment: { kind: 'temporary_fix', says: 'Lowered the set point' }, waitingOn: { what: 'An answer from the heater maker' }, changed: [expect.objectContaining({ kind: 'setting' }), expect.objectContaining({ kind: 'document' })] });
  expect(worked.team.map(member => member.name)).toHaveLength(1);
  expect(worked.history.map(line => line.says)).toEqual(expect.arrayContaining(['Opened', 'Contained', 'The cause is said']));
  // Its cause stands beside the causes its calls were closed with
  expect(worked.callsShown).toHaveLength(4);
});

test('closes only when its actions are done and someone other than its owner says the fix held', async () => {
  const action = data(await owner.post('/api/actions').send({ what: 'Fit a clip to the thermocouple', about: { kind: 'problem_solving', item: record._id } }));
  expect(action.about).toMatchObject({ kind: 'problem_solving', name: expect.stringContaining(record.number) });
  expect((await owner.post(`/api/problem-solving/${record._id}/close`).send({})).status).toBe(403);
  const early = await other.post(`/api/problem-solving/${record._id}/close`).send({});
  expect([early.status, early.body.details?.reason]).toEqual([409, 'ACTIONS_OPEN']);
  expect((await owner.post(`/api/actions/${action._id}/done`).send({})).status).toBe(200);
  const closed = data(await other.post(`/api/problem-solving/${record._id}/close`).send({ note: 'Two weeks without it' }));
  expect(closed).toMatchObject({ state: 'closed', cameBack: 0, closed: { note: 'Two weeks without it' } });
  expect(closed.actions).toHaveLength(1);
  // It comes back: the record opens again, with what it was
  await report();
  const again = data(await owner.get(`/api/problem-solving/${record._id}`));
  expect(again.state).toBe('open');
  expect(again.reopened).toHaveLength(1);
  expect(again.history.at(-1).says).toMatch(/came back/);
  expect(again.calls).toHaveLength(5);
});

test('a step past its day is told of', async () => {
  const service = require('../services/problemCaseService');
  const now = new Date();
  const fresh = await service.open({ kind: 'complaint', title: 'Customer found a torn seal', source: 'customer', from: 'Acme Foods' }, { id: (await mongoose.model('User').findOne({ email: 'ps.owner@test.local' }).lean())._id, name: 'Owner' }, now);
  const late = await service.lateSteps(now, new Date(now.getTime() + 2 * 24 * 3600 * 1000));
  expect(late.map(one => one.item)).toContain(`${fresh._id}:contain`);
  expect(late.find(one => one.item === `${fresh._id}:contain`)).toMatchObject({ link: `/problem-solving/${fresh._id}` });
  const listed = data(await viewer.get('/api/problem-solving')).records;
  expect(listed.map(one => one.number)).toEqual(expect.arrayContaining([fresh.number]));
});
