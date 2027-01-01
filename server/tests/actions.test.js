// tests/actions.test.js
// Actions: one record with an owner, a date or an occasion, and a state,
// hung on anything or standing alone (models/Action.js, services/actionService.js).

const { startTestApp, stopTestApp, createAdminAgent, createAgentWithPermissions, starter } = require('./helpers/testApp');
const { expectStatus, createLine, reportIssue } = require('./helpers/fixtures');
const tz = require('../config/timezone.config');
const User = require('../models/User');
const Action = require('../models/Action');

let app;
let admin;
let supervisor;
let technician;
let operator;
let people;
let line;
const data = res => res.body.data;
const day = offset => tz.plantToday(new Date(Date.now() + offset * 24 * 3600e3));
const add = (agent, body) => agent.post('/api/actions').send(body);
const list = async (agent, which, query = '') => data(await expectStatus(await agent.get(`/api/actions?list=${which}${query}`), 200)).actions;
const says = actions => actions.map(action => action.what);

beforeAll(async () => {
  app = await startTestApp();
  admin = await createAdminAgent(app);
  supervisor = await createAgentWithPermissions(app, starter('supervisor'), { email: 'act-sup@test.local', roleKey: 'act_supervisor' });
  technician = await createAgentWithPermissions(app, starter('technician'), { email: 'act-tech@test.local', roleKey: 'act_technician' });
  operator = await createAgentWithPermissions(app, starter('operator'), { email: 'act-op@test.local', roleKey: 'act_operator' });
  people = Object.fromEntries((await User.find({ email: /^act-/ }).lean()).map(person => [person.email.split('@')[0], person]));
  line = await createLine(admin, 'Action Line');
});
afterAll(stopTestApp);

test('anyone adds an action for themselves; one for another person takes the right to manage actions', async () => {
  const mine = data(await expectStatus(await add(technician, { what: 'Order a spare guide', due: { date: day(3) } }), 201));
  expect(mine).toMatchObject({ what: 'Order a spare guide', state: 'open', moves: 0, owner: { name: people['act-tech'].name }, due: { date: day(3) }, firstDue: { date: day(3) } });
  await expectStatus(await add(technician, { what: 'Do my job for me', owner: String(people['act-op']._id) }), 403);
  await expectStatus(await add(technician, { what: '' }), 400);
  await expectStatus(await add(technician, { what: 'x', due: { date: 'soon' } }), 400);
  await expectStatus(await add(technician, { what: 'x', due: { date: day(1), occasion: 'the next shutdown' } }), 400);

  const given = data(await expectStatus(await add(supervisor, { what: 'Check the guard interlock', owner: String(people['act-tech']._id), due: { occasion: 'the next shutdown' }, note: 'Raised at the morning meeting' }), 201));
  expect(given).toMatchObject({ owner: { name: people['act-tech'].name }, createdBy: { name: people['act-sup'].name }, due: { date: null, occasion: 'the next shutdown' } });
  expect(given.notes.map(note => note.text)).toEqual(['Raised at the morning meeting']);
  expect(says(await list(technician, 'mine')).sort()).toEqual(['Check the guard interlock', 'Order a spare guide']);
});

test('it hangs on an issue or a line, named as it was, or stands alone', async () => {
  const issue = data(await expectStatus(await reportIssue(admin, line._id, { description: 'Guide worn' }), 201));
  const onIssue = data(await expectStatus(await add(supervisor, { what: 'Replace the guide for good', about: { kind: 'issue', item: issue._id } }), 201));
  expect(onIssue.about).toMatchObject({ kind: 'issue', name: 'Guide worn, Action Line' });
  expect(String(onIssue.about.line)).toBe(String(line._id));
  const onLine = data(await expectStatus(await add(supervisor, { what: 'Repaint the floor markings', about: { kind: 'line', item: line._id } }), 201));
  expect(onLine.about).toMatchObject({ kind: 'line', name: 'Action Line' });
  await expectStatus(await add(supervisor, { what: 'x', about: { kind: 'issue', item: String(line._id) } }), 400);
  await expectStatus(await add(supervisor, { what: 'x', about: { kind: 'planet', item: String(line._id) } }), 400);
  // What hangs on one record
  expect(says(await list(supervisor, 'all', `&aboutKind=issue&aboutItem=${issue._id}`))).toEqual(['Replace the guide for good']);
});

test('the first date is kept and each move is counted, with why', async () => {
  const action = data(await expectStatus(await add(technician, { what: 'Calibrate the scale', due: { date: day(2) } }), 201));
  const moved = data(await expectStatus(await technician.put(`/api/actions/${action._id}`).send({ due: { date: day(9) }, reason: 'Weights are out for certification' }), 200));
  expect(moved).toMatchObject({ moves: 1, due: { date: day(9) }, firstDue: { date: day(2) } });
  expect(moved.notes[moved.notes.length - 1].text).toBe(`Moved from ${day(2)} to ${day(9)}. Weights are out for certification`);
  const again = data(await expectStatus(await technician.put(`/api/actions/${action._id}`).send({ due: { occasion: 'when the weights are back' } }), 200));
  expect(again).toMatchObject({ moves: 2, due: { date: null, occasion: 'when the weights are back' }, firstDue: { date: day(2) } });
  // The same date again is no move; an action that had no date gets its first one without a move
  expect(data(await expectStatus(await technician.put(`/api/actions/${action._id}`).send({ due: { occasion: 'when the weights are back' } }), 200)).moves).toBe(2);
  const undated = data(await expectStatus(await add(technician, { what: 'Tidy the tool crib' }), 201));
  expect(data(await expectStatus(await technician.put(`/api/actions/${undated._id}`).send({ due: { date: day(5) } }), 200))).toMatchObject({ moves: 0, firstDue: { date: day(5) } });
});

test('only its owner, or someone who manages actions, changes an action; the owner is changed by someone who manages them', async () => {
  const action = (await Action.findOne({ what: 'Order a spare guide' }).lean());
  await expectStatus(await operator.put(`/api/actions/${action._id}`).send({ what: 'Mine now' }), 403);
  await expectStatus(await technician.put(`/api/actions/${action._id}`).send({ owner: String(people['act-op']._id) }), 403);
  const given = data(await expectStatus(await supervisor.put(`/api/actions/${action._id}`).send({ owner: String(people['act-op']._id) }), 200));
  expect(given.owner.name).toBe(people['act-op'].name);
  expect(given.notes[given.notes.length - 1].text).toContain('Owner changed from');
  // It is the operator's now: they see it, note on it and close it
  expect(says(await list(operator, 'mine'))).toEqual(['Order a spare guide']);
  await expectStatus(await operator.post(`/api/actions/${action._id}/notes`).send({ text: 'Ordered, due Friday' }), 200);
  const done = data(await expectStatus(await operator.post(`/api/actions/${action._id}/done`).send({ note: 'Arrived and on the shelf' }), 200));
  expect(done).toMatchObject({ state: 'done', doneBy: { name: people['act-op'].name } });
  await expectStatus(await operator.post(`/api/actions/${action._id}/done`).send({}), 409);
  await expectStatus(await operator.put(`/api/actions/${action._id}`).send({ what: 'Changed after' }), 409);
  expect(says(await list(operator, 'mine'))).toEqual([]);
  expect(says(await list(operator, 'closed'))).toEqual(['Order a spare guide']);
  expect(data(await expectStatus(await operator.post(`/api/actions/${action._id}/reopen`).send({}), 200)).state).toBe('open');
});

test('overdue is an open action whose day has passed: the plant\'s for those who see them, a person\'s own otherwise', async () => {
  const late = data(await expectStatus(await add(technician, { what: 'Grease the chain', due: { date: day(-2) } }), 201));
  await expectStatus(await add(operator, { what: 'Sweep under the conveyor', due: { date: day(-1) } }), 201);
  await expectStatus(await add(operator, { what: 'An occasion is never late', due: { occasion: 'the next shutdown' } }), 201);
  expect(says(await list(supervisor, 'overdue'))).toEqual(['Grease the chain', 'Sweep under the conveyor']);
  expect(says(await list(operator, 'overdue'))).toEqual(['Sweep under the conveyor']);
  expect((await list(supervisor, 'overdue'))[0].overdue).toBe(true);
  // Parked, it is not overdue: it has a reason and a day to look again
  await expectStatus(await technician.post(`/api/actions/${late._id}/park`).send({ reason: 'Grease on order' }), 400);
  const parked = data(await expectStatus(await technician.post(`/api/actions/${late._id}/park`).send({ reason: 'Grease on order', lookAgainOn: day(7) }), 200));
  expect(parked).toMatchObject({ state: 'parked', parked: { reason: 'Grease on order', lookAgainOn: day(7) } });
  expect(says(await list(supervisor, 'overdue'))).toEqual(['Sweep under the conveyor']);
  expect(says(await list(supervisor, 'parked'))).toEqual(['Grease the chain']);
  expect(says(await list(technician, 'mine'))).toContain('Grease the chain');
  const counts = data(await expectStatus(await operator.get('/api/actions/counts'), 200));
  expect(counts).toMatchObject({ overdue: 1, passedUp: 0 });
});

test('passed up, the sender sees that it was opened', async () => {
  const action = data(await expectStatus(await add(technician, { what: 'We need a second torque wrench' }), 201));
  await expectStatus(await operator.post(`/api/actions/${action._id}/pass-up`).send({ to: String(people['act-sup']._id) }), 403);
  await expectStatus(await technician.post(`/api/actions/${action._id}/pass-up`).send({ to: String(people['act-tech']._id) }), 400);
  const passed = data(await expectStatus(await technician.post(`/api/actions/${action._id}/pass-up`).send({ to: String(people['act-sup']._id), note: 'Not in my budget' }), 200));
  expect(passed.passedUp).toMatchObject({ to: { name: people['act-sup'].name }, by: { name: people['act-tech'].name } });
  expect(passed.passedUp.openedAt).toBeUndefined();
  expect(says(await list(supervisor, 'passed_up'))).toEqual(['We need a second torque wrench']);
  expect(says(await list(technician, 'passed_up'))).toEqual(['We need a second torque wrench']);
  // The sender looking at it is not the person it went to opening it
  expect(data(await expectStatus(await technician.get(`/api/actions/${action._id}`), 200)).passedUp.openedAt).toBeUndefined();
  expect(data(await expectStatus(await supervisor.get(`/api/actions/${action._id}`), 200)).passedUp.openedAt).toBeTruthy();
  expect((await list(technician, 'passed_up'))[0].passedUp.openedAt).toBeTruthy();
});

test('an action that is not a person\'s to see is not shown to them; dropped needs a reason', async () => {
  const theirs = await Action.findOne({ what: 'We need a second torque wrench' }).lean();
  await expectStatus(await operator.get(`/api/actions/${theirs._id}`), 403);
  expect(says(await list(operator, 'all'))).not.toContain('We need a second torque wrench');
  await expectStatus(await technician.post(`/api/actions/${theirs._id}/drop`).send({}), 400);
  const dropped = data(await expectStatus(await technician.post(`/api/actions/${theirs._id}/drop`).send({ reason: 'Borrowing the one from Line 2' }), 200));
  expect(dropped).toMatchObject({ state: 'dropped', droppedReason: 'Borrowing the one from Line 2' });
  await expectStatus(await operator.get('/api/actions?list=nonsense'), 400);
  await expectStatus(await operator.get('/api/actions/not-an-id'), 404);
});

test('an issue set aside carries an action: the plan, whose it is and by when; fixed, the action is done', async () => {
  const made = await expectStatus(await admin.post('/api/long-term-reasons').send({ key: 'act_parts', label: 'Waiting for parts' }), 201);
  const reason = made.body.data.reason || made.body.data;
  const issue = data(await expectStatus(await reportIssue(operator, line._id, { description: 'Gearbox noise' }), 201));
  const url = step => `/api/lines/${line._id}/issues/${issue._id}${step}`;
  const plan = { reason: String(reason._id), plannedAction: 'Fit the new gearbox at the weekend', targetDate: day(5) };
  await expectStatus(await technician.put(url('')).send({ status: 'in_progress' }), 200);
  expect((await technician.post(url('/work-notes')).send({ text: 'Bearing is gone' })).status).toBeLessThan(300);
  await expectStatus(await technician.post(url('/defer')).send({ ...plan, targetDate: 'next week' }), 400);
  // Naming another owner takes the right to manage actions
  await expectStatus(await technician.post(url('/defer')).send({ ...plan, owner: String(people['act-op']._id) }), 403);

  const deferred = data(await expectStatus(await technician.post(url('/defer')).send(plan), 200));
  expect(deferred.deferral).toMatchObject({
    reasonLabel: 'Waiting for parts',
    action: { what: 'Fit the new gearbox at the weekend', due: { date: day(5) }, owner: { name: people['act-tech'].name }, state: 'open' }
  });
  // It is in the technician's list, about the issue, and the plan is stored nowhere else
  const mine = (await list(technician, 'mine')).find(action => action.what === plan.plannedAction);
  expect(mine.about).toMatchObject({ kind: 'issue', name: 'Gearbox noise, Action Line' });
  const stored = (await require('../models/Issue').findById(issue._id).lean()).deferral;
  expect(Object.keys(stored).sort()).toEqual(['action', 'deferredAt', 'deferredBy', 'history', 'reason', 'reasonLabel']);
  // The list of the line's issues and the board carry it too
  const listed = data(await expectStatus(await technician.get(`/api/lines/${line._id}/issues`), 200)).issues.find(one => one._id === issue._id);
  expect(listed.deferral.action).toMatchObject({ what: plan.plannedAction, due: { date: day(5) } });
  const board = data(await expectStatus(await technician.get('/api/dashboard/lines'), 200));
  const card = (board.lines || board).find(one => String(one._id) === String(line._id));
  expect(card.longTermIssues.find(one => String(one._id) === issue._id).deferral.action).toMatchObject({ what: plan.plannedAction, owner: { name: people['act-tech'].name } });

  // Moving the day is done on the action, and the issue says the new day
  await expectStatus(await technician.put(`/api/actions/${mine._id}`).send({ due: { date: day(12) }, reason: 'Gearbox is late' }), 200);
  const again = data(await expectStatus(await technician.get(`/api/lines/${line._id}/issues`), 200)).issues.find(one => one._id === issue._id);
  expect(again.deferral.action).toMatchObject({ due: { date: day(12) }, firstDue: { date: day(5) }, moves: 1 });

  // Picked up again and set aside with a new plan: the earlier one gives way
  await expectStatus(await technician.post(url('/resume')).send({}), 200);
  expect((await Action.findById(mine._id).lean()).state).toBe('open');
  const second = data(await expectStatus(await technician.post(url('/defer')).send({ ...plan, plannedAction: 'Fit a rebuilt gearbox instead' }), 200));
  expect(await Action.findById(mine._id).lean()).toMatchObject({ state: 'dropped', droppedReason: 'The issue was set aside again with a new plan' });
  expect(second.deferral.action.what).toBe('Fit a rebuilt gearbox instead');

  // Fixed: the action it was set aside with is done, by the person who fixed it
  await expectStatus(await technician.post(url('/resume')).send({}), 200);
  await require('../models/Issue').updateOne({ _id: issue._id }, { $set: { isProblem: false, 'kind.asksFix': false } });
  await expectStatus(await technician.post(url('/close')).send({}), 200);
  const closed = await Action.findById(second.deferral.action._id).lean();
  expect(closed).toMatchObject({ state: 'done', doneBy: { name: people['act-tech'].name } });
  expect(closed.notes.pop().text).toBe('The issue was resolved');
});
