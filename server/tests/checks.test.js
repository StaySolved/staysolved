// tests/checks.test.js
// Checks: a plan of the plant's questions at a
// place, and a check done with it: answered by several people, confirmed by a second person
// where the plan asks, finished with how many answers failed.

const { startTestApp, stopTestApp, createAdminAgent, createAgentWithPermissions, starter } = require('./helpers/testApp');
const { expectStatus, createLine, createProduct } = require('./helpers/fixtures');
const mongoose = require('mongoose');

let app;
let admin;
let technician;
let operator;
let line;
let plan;
const data = res => res.body.data;
const fields = [
  { name: 'Guard in place', type: 'pass_fail', required: true, group: 'Safety' },
  { name: 'Oven zone 2', type: 'reading', unit: 'C', min: 180, max: 200, required: true },
  { name: 'Belt tension', type: 'score', max: 5 },
  { name: 'Notes', type: 'text' }
];
const start = (agent, id = plan._id) => agent.post(`/api/checks/plans/${id}/start`).send({});

beforeAll(async () => {
  app = await startTestApp();
  admin = await createAdminAgent(app);
  technician = await createAgentWithPermissions(app, starter('technician'), { email: 'check-tech@test.local', roleKey: 'check_technician' });
  operator = await createAgentWithPermissions(app, starter('operator'), { email: 'check-op@test.local', roleKey: 'check_operator' });
  line = await createLine(admin, 'Check Line');
});
afterAll(stopTestApp);

test('a plan is a kind of check at a place with the plant\'s questions; whoever manages checks writes it', async () => {
  const kinds = data(await expectStatus(await admin.get('/api/lists'), 200)).lists.find(list => list.key === 'check_kinds');
  expect(kinds.entries.map(entry => entry.key)).toEqual(['pm', 'audit', 'changeover', 'inspection', 'calibration']);
  const sent = { name: 'Start-of-shift oven check', kind: 'inspection', place: String(line._id), fields, secondPerson: true };
  await expectStatus(await technician.post('/api/checks/plans').send(sent), 403);
  await expectStatus(await admin.post('/api/checks/plans').send({ ...sent, kind: 'guess' }), 400);
  await expectStatus(await admin.post('/api/checks/plans').send({ ...sent, fields: [] }), 400);
  await expectStatus(await admin.post('/api/checks/plans').send({ ...sent, place: 'a'.repeat(24) }), 400);
  plan = data(await expectStatus(await admin.post('/api/checks/plans').send(sent), 201));
  expect(plan).toMatchObject({ name: 'Start-of-shift oven check', kind: 'inspection', place: { name: 'Check Line' }, secondPerson: true });
  expect(plan.fields.map(field => [field.key, field.type, field.group])).toEqual([
    ['guard_in_place', 'pass_fail', 'Safety'], ['oven_zone_2', 'reading', undefined], ['belt_tension', 'score', undefined], ['notes', 'text', undefined]
  ]);
  // Anyone who sees checks reads the plans, by place too; a plan at no place is allowed
  const nowhere = data(await expectStatus(await admin.post('/api/checks/plans').send({ name: 'Fire exits clear', kind: 'audit', fields: [{ name: 'Clear', type: 'yes_no' }] }), 201));
  expect(nowhere.place).toMatchObject({ item: null });
  expect(data(await expectStatus(await operator.get(`/api/checks/plans?place=${line._id}`), 200)).plans.map(one => one.name)).toEqual(['Start-of-shift oven check']);
  expect(data(await expectStatus(await operator.get('/api/checks/plans'), 200)).plans).toHaveLength(2);
});

test('a check keeps who answered what, stays open for the next person, and is finished once it is all there', async () => {
  const check = data(await expectStatus(await start(operator), 200));
  expect(check).toMatchObject({ name: 'Start-of-shift oven check', state: 'open', startedBy: { name: expect.any(String) }, secondPerson: { needed: true } });
  expect(check.asked).toHaveLength(4);
  const answers = body => operator.put(`/api/checks/${check._id}/answers`).send({ answers: body });
  await expectStatus(await answers({ oven_zone_2: 'hot' }), 400);
  await expectStatus(await answers({ belt_tension: 9 }), 400);
  await expectStatus(await answers({ no_such: 1 }), 400);
  // The operator answers one question and goes off shift
  const first = data(await expectStatus(await answers({ guard_in_place: 'pass' }), 200));
  expect(first.answers.map(one => [one.field, one.value, one.ok])).toEqual([['guard_in_place', 'pass', true]]);
  // Not done while a needed answer is missing
  await expectStatus(await operator.post(`/api/checks/${check._id}/finish`).send({}), 400);
  // The technician starts the same plan and gets the open check, not a second one
  const carried = data(await expectStatus(await start(technician), 200));
  expect(carried._id).toBe(check._id);
  const more = data(await expectStatus(await technician.put(`/api/checks/${check._id}/answers`).send({ answers: { oven_zone_2: 212, belt_tension: 4 } }), 200));
  const by = Object.fromEntries(more.answers.map(one => [one.field, String(one.by)]));
  expect(by.guard_in_place).not.toBe(by.oven_zone_2);
  expect(more.answers.find(one => one.field === 'oven_zone_2')).toMatchObject({ value: 212, unit: 'C', min: 180, max: 200, ok: false });

  // A second person confirms it: not someone who answered
  expect((await technician.post(`/api/checks/${check._id}/finish`).send({})).body.message).toContain('second person');
  await expectStatus(await operator.post(`/api/checks/${check._id}/confirm`).send({}), 403);
  await expectStatus(await technician.post(`/api/checks/${check._id}/confirm`).send({}), 403);
  await expectStatus(await admin.post(`/api/checks/${check._id}/confirm`).send({}), 200);
  const done = data(await expectStatus(await technician.post(`/api/checks/${check._id}/finish`).send({ answers: { notes: 'Zone 2 runs hot' } }), 200));
  expect(done).toMatchObject({ state: 'done', doneBy: { name: expect.any(String) }, secondPerson: { by: { name: expect.any(String) } }, result: { judged: 2, failed: 1 } });
  // Done is done; the next start is a new check
  await expectStatus(await technician.put(`/api/checks/${check._id}/answers`).send({ answers: { belt_tension: 5 } }), 409);
  expect(data(await expectStatus(await start(operator), 200))._id).not.toBe(check._id);
});

test('a check done keeps its questions as they read; a plan switched off is not started', async () => {
  const before = data(await expectStatus(await admin.get(`/api/checks?state=done&plan=${plan._id}`), 200)).checks[0];
  const renamed = plan.fields.map(field => (field.key === 'oven_zone_2' ? { ...field, name: 'Oven zone 2 (rear)', min: 170 } : field));
  const saved = data(await expectStatus(await admin.put(`/api/checks/plans/${plan._id}`).send({ ...plan, place: String(line._id), fields: renamed }), 200));
  expect(saved.fields.find(field => field.key === 'oven_zone_2')).toMatchObject({ name: 'Oven zone 2 (rear)', min: 170 });
  const after = data(await expectStatus(await admin.get(`/api/checks/${before._id}`), 200));
  expect(after.asked.find(field => field.key === 'oven_zone_2')).toMatchObject({ name: 'Oven zone 2', min: 180 });
  expect(after.answers.find(one => one.field === 'oven_zone_2')).toMatchObject({ name: 'Oven zone 2', min: 180, ok: false });

  // The lists: open ones at a place, done ones of a kind
  expect(data(await expectStatus(await operator.get(`/api/checks?state=open&place=${line._id}`), 200)).checks).toHaveLength(1);
  expect(data(await expectStatus(await operator.get('/api/checks?state=done&kind=inspection'), 200)).checks).toHaveLength(1);
  const plain = await createAgentWithPermissions(app, ['VIEW_LINES'], { email: 'check-none@test.local', roleKey: 'check_none' });
  await expectStatus(await plain.get('/api/checks'), 403);

  await expectStatus(await admin.put(`/api/checks/plans/${plan._id}`).send({ ...saved, place: String(line._id), isActive: false }), 200);
  await expectStatus(await start(operator), 404);
  expect(data(await expectStatus(await operator.get('/api/checks/plans'), 200)).plans.map(one => one.name)).toEqual(['Fire exits clear']);
  expect(data(await expectStatus(await admin.get('/api/checks/plans?all=true'), 200)).plans).toHaveLength(2);
});

describe('when a check is due', () => {
  const Check = require('../models/Check');
  const CheckPlan = require('../models/CheckPlan');
  const checkService = require('../services/checkService');
  const question = [{ name: 'Chain greased', type: 'pass_fail', required: true }];
  const planned = async name => data(await expectStatus(await operator.get('/api/checks/plans'), 200)).plans.find(one => one.name === name);
  const add = body => admin.post('/api/checks/plans').send({ kind: 'pm', fields: question, ...body });

  test('a period is a shift, a day, a week, a month or so many hours, in the plant\'s time', () => {
    const at = new Date('2026-11-27T15:30:00Z');
    const of = when => checkService.periodAt({ when }, at);
    expect(of({ every: null })).toBeNull();
    expect(of({ every: 'day', count: 1 })).toMatchObject({ every: 'day', date: '2026-11-27' });
    expect(of({ every: 'month', count: 1 })).toMatchObject({ date: '2026-11-01' });
    expect(of({ every: 'month', count: 3 })).toMatchObject({ date: '2026-10-01' });
    expect(of({ every: 'hours', count: 4 })).toMatchObject({ toHour: of({ every: 'hours', count: 4 }).fromHour + 4 });
    // Two moments an hour apart are in the same day and week; a day apart, not the same day
    const later = when => checkService.periodAt({ when }, new Date(at.getTime() + 24 * 3600e3));
    expect(later({ every: 'day', count: 1 }).key).not.toBe(of({ every: 'day', count: 1 }).key);
    expect(checkService.periodBefore({ when: { every: 'day', count: 1 } }, at)).toMatchObject({ date: '2026-11-26' });
    expect(checkService.periodBefore({ when: { every: 'week', count: 1 } }, at).key).not.toBe(of({ every: 'week', count: 1 }).key);
  });

  test('a plan says how often; it is due until a check is started in the period', async () => {
    await expectStatus(await add({ name: 'Yearly thing', when: { every: 'year' } }), 400);
    await expectStatus(await add({ name: 'Too far apart', when: { every: 'week', count: 100 } }), 400);
    const daily = data(await expectStatus(await add({ name: 'Daily greasing', place: String(line._id), when: { every: 'day' } }), 201));
    expect(daily.when).toMatchObject({ every: 'day', count: 1, whileRunning: false });
    expect(await planned('Daily greasing')).toMatchObject({ due: { every: 'day' }, missed: null });
    // By hand: never due
    expect(await planned('Fire exits clear')).toMatchObject({ due: null, missed: null });
    const check = data(await expectStatus(await start(operator, daily._id), 200));
    expect(check.period).toMatchObject({ every: 'day', key: (await checkService.periodAt(daily)).key });
    expect((await planned('Daily greasing')).due).toBeNull();
    await expectStatus(await operator.post(`/api/checks/${check._id}/finish`).send({ answers: { chain_greased: 'pass' } }), 200);
    expect((await Check.findById(check._id).lean()).late).toBe(false);
  });

  test('finished after its period, a check is late and says why', async () => {
    const weekly = data(await expectStatus(await add({ name: 'Weekly belt check', when: { every: 'week' } }), 201));
    const check = data(await expectStatus(await start(operator, weekly._id), 200));
    // (as if it had been started last week)
    await Check.updateOne({ _id: check._id }, { $set: { 'period.key': 'week:1:0' } });
    const refused = await operator.post(`/api/checks/${check._id}/finish`).send({ answers: { chain_greased: 'pass' } });
    expect(refused.status).toBe(409);
    expect(refused.body.message).toBe('This check is late: say why');
    const done = data(await expectStatus(await operator.post(`/api/checks/${check._id}/finish`).send({ answers: { chain_greased: 'pass' }, lateReason: 'Line was down all week' }), 200));
    expect(done).toMatchObject({ state: 'done', late: true, lateReason: 'Line was down all week' });
  });

  test('a period nobody did it in shows as missed until someone says why', async () => {
    const shiftly = data(await expectStatus(await add({ name: 'Daily scale check', when: { every: 'day' } }), 201));
    // New today: yesterday was never missed
    expect((await planned('Daily scale check')).missed).toBeNull();
    await CheckPlan.updateOne({ _id: shiftly._id }, { $set: { 'when.since': new Date(Date.now() - 3 * 24 * 3600e3) } });
    const stands = await planned('Daily scale check');
    expect(stands.missed).toMatchObject({ every: 'day' });
    expect(stands.missed.key).not.toBe(stands.due.key);
    await expectStatus(await operator.post(`/api/checks/plans/${shiftly._id}/missed`).send({}), 400);
    const kept = data(await expectStatus(await operator.post(`/api/checks/plans/${shiftly._id}/missed`).send({ reason: 'Scale was out for calibration' }), 201));
    expect(kept).toMatchObject({ state: 'missed', missedReason: 'Scale was out for calibration', period: { key: stands.missed.key } });
    expect((await planned('Daily scale check')).missed).toBeNull();
    await expectStatus(await operator.post(`/api/checks/plans/${shiftly._id}/missed`).send({ reason: 'Again' }), 409);
    // Today's is still due
    expect((await planned('Daily scale check')).due).toMatchObject({ every: 'day' });
  });

  test('a check that is due only while its line runs is not due while nothing runs there', async () => {
    await expectStatus(await add({ name: 'Hourly weight check', place: String(line._id), when: { every: 'hours', count: 1, whileRunning: true } }), 201);
    expect(await planned('Hourly weight check')).toMatchObject({ due: null, missed: null });
    await expectStatus(await admin.post('/api/runs').send({ lineId: line._id, number: 'R-1' }), 201);
    expect((await planned('Hourly weight check')).due).toMatchObject({ every: 'hours' });
  });
});

describe('a check asked for by an event', () => {
  const { reportIssue } = require('./helpers/fixtures');
  const question = [{ name: 'Locked out', type: 'yes_no', required: true }];
  const openAt = async place => data(await expectStatus(await operator.get(`/api/checks?state=open&place=${place._id}`), 200)).checks;
  let other;

  test('a plan is due at a frequency or on an event, not both', async () => {
    const add = body => admin.post('/api/checks/plans').send({ name: 'Bad plan', kind: 'pm', fields: question, ...body });
    await expectStatus(await add({ when: { event: 'earthquake' } }), 400);
    await expectStatus(await add({ when: { event: 'before_work', every: 'day' } }), 400);
  });

  test('work starting on a call asks for the check; a fix asks for the one after it', async () => {
    other = await createLine(admin, 'Event Line');
    // One at this line, one at no place in particular (it is done wherever the event is)
    await expectStatus(await admin.post('/api/checks/plans').send({ name: 'Lockout before work', kind: 'inspection', place: String(other._id), fields: question, when: { event: 'before_work' } }), 201);
    await expectStatus(await admin.post('/api/checks/plans').send({ name: 'Guards back on', kind: 'inspection', fields: question, when: { event: 'after_fix' } }), 201);
    expect(await openAt(other)).toEqual([]);

    const id = (await expectStatus(await reportIssue(admin, other._id, { description: 'Jam at the cutter' }), 201)).body.data;
    const issueId = (id.issue || id)._id;
    expect(await openAt(other)).toEqual([]);
    await expectStatus(await technician.put(`/api/lines/${other._id}/issues/${issueId}`).send({ status: 'in_progress' }), 200);
    const asked = await openAt(other);
    expect(asked.map(check => [check.name, check.askedBy.event, check.askedBy.says, check.place.name])).toEqual([['Lockout before work', 'before_work', 'Jam at the cutter', 'Event Line']]);
    expect(asked[0].startedBy.name).toBeTruthy();
    // It is an ordinary check from here: answered and finished
    await expectStatus(await technician.post(`/api/checks/${asked[0]._id}/finish`).send({ answers: { locked_out: true } }), 200);

    // The line this plan is not at is not asked
    const elsewhere = (await expectStatus(await reportIssue(admin, line._id, { description: 'Jam at the cutter' }), 201)).body.data;
    await expectStatus(await technician.put(`/api/lines/${line._id}/issues/${(elsewhere.issue || elsewhere)._id}`).send({ status: 'in_progress' }), 200);
    expect((await openAt(line)).some(check => check.name === 'Lockout before work')).toBe(false);

    const options = await require('./helpers/fixtures').createResolutionOptions(admin);
    await expectStatus(await technician.put(`/api/lines/${other._id}/issues/${issueId}`).send({ status: 'resolved', resolution: { rootCause: options.rootCause, actionsTaken: [options.actionTaken] } }), 200);
    expect((await openAt(other)).map(check => [check.name, check.askedBy.event])).toEqual([['Guards back on', 'after_fix']]);
  });

  test('a run that starts asks for the check at the start of a run, once while it is open', async () => {
    await expectStatus(await admin.post('/api/checks/plans').send({ name: 'First-off approval', kind: 'inspection', place: String(other._id), fields: question, when: { event: 'run_start' } }), 201);
    await expectStatus(await admin.post('/api/runs').send({ lineId: other._id, number: 'R-77' }), 201);
    const asked = (await openAt(other)).filter(check => check.name === 'First-off approval');
    expect(asked).toHaveLength(1);
    expect(asked[0].askedBy).toMatchObject({ event: 'run_start', says: 'R-77' });
    // The next run starts while that check is still open: it is not asked for twice
    await expectStatus(await admin.post('/api/runs').send({ lineId: other._id, number: 'R-78' }), 201);
    expect((await openAt(other)).filter(check => check.name === 'First-off approval')).toHaveLength(1);
  });
});

describe('what a failed answer does', () => {
  const question = [{ name: 'Seal intact', type: 'pass_fail', required: true }, { name: 'Zone', type: 'reading', unit: 'C', min: 10, max: 20 }];
  const doIt = async (name, answers) => {
    const plan = data(await expectStatus(await operator.get('/api/checks/plans'), 200)).plans.find(one => one.name === name);
    const check = data(await expectStatus(await start(operator, plan._id), 200));
    return data(await expectStatus(await operator.post(`/api/checks/${check._id}/finish`).send({ answers }), 200));
  };

  test('nothing unless the plan says; an action for the person who finished it; a call on the line', async () => {
    const add = body => admin.post('/api/checks/plans').send({ kind: 'inspection', place: String(line._id), fields: question, ...body });
    await expectStatus(await add({ name: 'Bad fail', onFail: 'panic' }), 400);
    await expectStatus(await add({ name: 'Quiet check' }), 201);
    await expectStatus(await add({ name: 'Action check', onFail: 'action' }), 201);
    await expectStatus(await add({ name: 'Call check', onFail: 'call' }), 201);
    await expectStatus(await admin.post('/api/checks/plans').send({ name: 'Call with no line', kind: 'audit', fields: question, onFail: 'call' }), 201);

    expect((await doIt('Quiet check', { seal_intact: 'fail' })).raised).toBeUndefined();
    // A check that passes raises nothing
    expect((await doIt('Action check', { seal_intact: 'pass', zone: 15 })).raised).toBeUndefined();

    const actioned = await doIt('Action check', { seal_intact: 'fail', zone: 25 });
    expect(actioned.raised.kind).toBe('action');
    const mine = data(await expectStatus(await operator.get('/api/actions?list=mine'), 200)).actions.find(action => String(action._id) === String(actioned.raised.item));
    expect(mine.what).toBe('Check failed. Action check: Seal intact fail; Zone 25 C');
    expect(mine.about).toMatchObject({ kind: 'asset', name: 'Check Line' });

    const called = await doIt('Call check', { seal_intact: 'fail' });
    expect(called.raised.kind).toBe('call');
    const issues = data(await expectStatus(await admin.get(`/api/lines/${line._id}/issues`), 200)).issues;
    const issue = issues.find(one => String(one._id) === String(called.raised.item));
    expect(issue).toMatchObject({ status: 'open', description: 'Call check: Seal intact fail', isProblem: true, unlisted: { words: 'Call check: Seal intact fail' } });
    // It waits for whoever keeps the problem list to name it
    expect(data(await expectStatus(await admin.get('/api/problems/unlisted'), 200)).reports.some(report => String(report._id) === String(issue._id))).toBe(true);

    // With no line to call on, a call becomes an action
    expect((await doIt('Call with no line', { seal_intact: 'fail' })).raised.kind).toBe('action');
  });
});

test('a check takes a photo as an answer: the file is stored and its address is the answer', async () => {
  const plan9 = data(await expectStatus(await admin.post('/api/checks/plans').send({ name: 'Label check', kind: 'inspection', fields: [{ name: 'Photo of the label', type: 'photo', required: true }] }), 201));
  const check = data(await expectStatus(await start(operator, plan9._id), 200));
  await expectStatus(await operator.post(`/api/checks/${check._id}/photos`), 400);
  // A 1x1 PNG
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
  const stored = data(await expectStatus(await operator.post(`/api/checks/${check._id}/photos`).attach('photo', png, 'label.png'), 200));
  expect(stored.path).toMatch(/staysolved-checks/);
  const done = data(await expectStatus(await operator.post(`/api/checks/${check._id}/finish`).send({ answers: { photo_of_the_label: stored.path } }), 200));
  expect(done.answers[0]).toMatchObject({ type: 'photo', value: stored.path });
});

test('a plan says whose it is and what to bring; the trends count what was done on time, late and not done', async () => {
  const Role = require('../models/Role');
  const Check = require('../models/Check');
  const techRole = await Role.findOne({ key: 'check_technician' });
  const sent = { name: 'Gearbox oil level', kind: 'pm', fields: [{ name: 'Level between the marks', type: 'pass_fail', required: true, help: 'Sight glass on the drive side. '.repeat(20).trim() }], when: { every: 'week' } };
  await expectStatus(await admin.post('/api/checks/plans').send({ ...sent, roles: ['a'.repeat(24)] }), 400);
  const made = data(await expectStatus(await admin.post('/api/checks/plans').send({ ...sent, roles: [String(techRole._id)], needs: 'ISO 220 oil, a funnel, rags' }), 201));
  expect(made).toMatchObject({ needs: 'ISO 220 oil, a funnel, rags' });
  expect(made.roles.map(String)).toEqual([String(techRole._id)]);
  // It is the technician's, not the operator's; a plan that names no role is everyone's
  const seenBy = async agent => Object.fromEntries(data(await expectStatus(await agent.get('/api/checks/plans?kind=pm'), 200)).plans.map(plan => [plan.name, plan.forMe]));
  expect((await seenBy(technician))['Gearbox oil level']).toBe(true);
  expect((await seenBy(operator))['Gearbox oil level']).toBe(false);
  expect((await seenBy(operator))['Daily greasing']).toBe(true);

  // What to bring goes with the check as it was started
  const check = data(await expectStatus(await start(technician, made._id), 200));
  expect(check.needs).toBe('ISO 220 oil, a funnel, rags');
  await expectStatus(await technician.post(`/api/checks/${check._id}/finish`).send({ answers: { level_between_the_marks: 'pass' } }), 200);

  const trends = data(await expectStatus(await operator.get('/api/checks/trends?kind=pm&weeks=4'), 200));
  expect(trends.weeks).toHaveLength(4);
  // Above: the daily greasing and this one on time, the weekly belt check late, and the scale
  // check not done twice: yesterday, when someone said why, and the day before, when nothing
  // was done and nobody said why. Each plan counts for the days it was due (PM
  // compliance as industry counts it), never for the day it was planned part way through.
  expect(trends).toMatchObject({ onTime: 2, late: 1, missed: 2, rate: 40 });
  expect(trends.weeks.reduce((sum, week) => sum + week.missed, 0)).toBe(2);
  // A check planned today changes none of it
  await expectStatus(await admin.post('/api/checks/plans').send({ kind: 'pm', name: 'Planned today', fields: [{ name: 'Done', type: 'pass_fail' }], when: { every: 'day' } }), 201);
  expect(data(await expectStatus(await operator.get('/api/checks/trends?kind=pm&weeks=4'), 200))).toMatchObject({ onTime: 2, late: 1, missed: 2, rate: 40 });
  expect(trends.plans.map(plan => [plan.name, plan.onTime, plan.late, plan.missed])).toEqual(expect.arrayContaining([['Weekly belt check', 0, 1, 0], ['Daily scale check', 0, 0, 2], ['Gearbox oil level', 1, 0, 0]]));
  expect(await Check.countDocuments({ kind: 'pm' })).toBe(4);
});

test('an audit scores: a note beside an answer, a score for the check and under each heading, against its target', async () => {
  const fields5 = [
    { name: 'Only what is needed is here', type: 'score', max: 5, required: true, group: 'Sort' },
    { name: 'Aisles are clear', type: 'score', max: 5, required: true, group: 'Sort' },
    { name: 'Floors are clean', type: 'score', max: 5, required: true, group: 'Shine' },
    { name: 'What to improve', type: 'text' }
  ];
  await expectStatus(await admin.post('/api/checks/plans').send({ name: 'Packing audit', kind: 'audit', fields: fields5, target: 140 }), 400);
  const audit = data(await expectStatus(await admin.post('/api/checks/plans').send({ name: 'Packing audit', kind: 'audit', fields: fields5, target: 80, when: { every: 'month' } }), 201));
  expect(audit.target).toBe(80);
  const check = data(await expectStatus(await start(operator, audit._id), 200));
  await expectStatus(await operator.put(`/api/checks/${check._id}/answers`).send({ answers: { aisles_are_clear: 2 }, notes: { aisles_are_clear: 'x'.repeat(501) } }), 400);
  const noted = data(await expectStatus(await operator.put(`/api/checks/${check._id}/answers`).send({ answers: { aisles_are_clear: 2 }, notes: { aisles_are_clear: 'Pallets in aisle 3' } }), 200));
  expect(noted.answers[0]).toMatchObject({ value: 2, note: 'Pallets in aisle 3' });
  const done = data(await expectStatus(await operator.post(`/api/checks/${check._id}/finish`).send({ answers: { only_what_is_needed_is_here: 4, floors_are_clean: 5, what_to_improve: 'Mark the aisles' } }), 200));
  // (4 + 2 + 5) of 15 is 73%; Sort 60%, Shine 100%
  expect(done.result).toMatchObject({ score: 73, scores: { Sort: 60, Shine: 100 } });
  expect(done.target).toBe(80);
  expect(done.answers.find(one => one.field === 'aisles_are_clear').note).toBe('Pallets in aisle 3');

  const scores = data(await expectStatus(await operator.get('/api/checks/scores?kind=audit'), 200));
  expect(scores.plans).toEqual([expect.objectContaining({ name: 'Packing audit', target: 80, checks: [expect.objectContaining({ score: 73, scores: { Sort: 60, Shine: 100 } })] })]);
  expect(scores.headings).toEqual({ Sort: 60, Shine: 100 });
});

test('steps: the minutes a step is expected to take and what comes first are kept; a circle, or a step after one that is not there, is refused', async () => {
  const steps = [
    { uid: 'one', name: 'Drain the tank', type: 'pass_fail', minutes: 10 },
    { uid: 'two', name: 'Open the hatch', type: 'pass_fail', after: ['one'] },
    { uid: 'three', name: 'Inspect the seal', type: 'pass_fail', after: ['one', 'two'] }
  ];
  const send = fields => admin.post('/api/checks/plans').send({ name: 'Tank entry', kind: 'inspection', fields });
  await expectStatus(await send([{ ...steps[0], after: ['two'] }, steps[1]]), 400);
  await expectStatus(await send([{ ...steps[0], after: ['nobody'] }]), 400);
  await expectStatus(await send([{ ...steps[0], minutes: 5000 }]), 400);
  const plan = data(await expectStatus(await send(steps), 201));
  expect(plan.fields.map(step => [step.minutes, step.after])).toEqual([[10, undefined], [undefined, ['drain_the_tank']], [undefined, ['drain_the_tank', 'open_the_hatch']]]);

  const check = data(await expectStatus(await start(operator, plan._id), 200));
  // Sent together, in order, they are taken; a later one alone is not
  await expectStatus(await operator.put(`/api/checks/${check._id}/answers`).send({ answers: { inspect_the_seal: 'pass' } }), 409);
  await expectStatus(await operator.put(`/api/checks/${check._id}/answers`).send({ answers: { drain_the_tank: 'pass', open_the_hatch: 'pass' } }), 200);
  // A step taken out of the checklist frees the ones that waited for it
  const changed = data(await expectStatus(await admin.put(`/api/checks/plans/${plan._id}`).send({ ...plan, place: null, fields: plan.fields.slice(1) }), 200));
  expect(changed.fields.filter(step => !step.retired).map(step => step.after)).toEqual([undefined, ['open_the_hatch']]);
});

describe('an inspection check', () => {
  let weigh;
  let bar;
  let mini;
  let scale;

  test('a product holds its limits once; a limit is checked as it is written', async () => {
    scale = await createLine(admin, 'Weigh Line');
    bar = await createProduct(admin, 'Nut Bar', [], [scale._id]);
    mini = await createProduct(admin, 'Nut Bar Mini', [], [scale._id]);
    const put = (product, limits) => admin.put(`/api/products/${product._id}/limits`).send({ limits });
    await expectStatus(await put(bar, [{ name: 'Weight', min: 50, max: 40 }]), 400);
    await expectStatus(await put(bar, [{ name: 'Weight', unit: 'g', min: 48, max: 52, warnMin: 47 }]), 400);
    await expectStatus(await put(bar, [{ name: 'Weight' }]), 400);
    await expectStatus(await operator.put(`/api/products/${bar._id}/limits`).send({ limits: [] }), 403);
    const kept = data(await expectStatus(await put(bar, [{ name: 'Weight', unit: 'g', min: 48, max: 52, warnMin: 49, warnMax: 51 }]), 200)).limits;
    expect(kept).toEqual([expect.objectContaining({ key: 'weight', name: 'Weight', unit: 'g', min: 48, max: 52, warnMin: 49, warnMax: 51 })]);
    await expectStatus(await put(mini, [{ name: 'Weight', unit: 'g', min: 23, max: 27 }]), 200);
    // The same limit on both products, by its name
    expect(data(await expectStatus(await admin.get('/api/products/limits'), 200)).limits).toEqual([{ key: 'weight', name: 'Weight', unit: 'g', products: 2 }]);
  });

  test('its reading follows the product that is running: one check serves every product, and holds no copy', async () => {
    const question = { name: 'Weight of 3 pieces', type: 'reading', required: true, pieces: 3, watch: 'product:weight', unit: 'g', min: 0, max: 1000 };
    await expectStatus(await admin.post('/api/checks/plans').send({ name: 'Bad', kind: 'inspection', fields: [{ ...question, pieces: 40 }] }), 400);
    await expectStatus(await admin.post('/api/checks/plans').send({ name: 'Bad', kind: 'inspection', fields: [{ ...question, watch: 'the weight' }] }), 400);
    weigh = data(await expectStatus(await admin.post('/api/checks/plans').send({ name: 'Weight check', kind: 'inspection', place: String(scale._id), fields: [question], onFail: 'hold' }), 201));
    expect(weigh.fields[0]).toMatchObject({ pieces: 3, watch: 'product:weight', min: 0, max: 1000 });

    // Nothing running: the question's own limits
    let check = data(await expectStatus(await start(operator, weigh._id), 200));
    expect(check.asked[0]).toMatchObject({ min: 0, max: 1000 });
    expect(check.asked[0].limitsOf).toBeUndefined();
    await expectStatus(await operator.post(`/api/checks/${check._id}/finish`).send({ answers: { weight_of_3_pieces: [50, 50, 50] } }), 200);

    // The bar runs: its limits, and whose they are
    await expectStatus(await admin.post('/api/runs').send({ lineId: scale._id, productIds: [bar._id] }), 201);
    check = data(await expectStatus(await start(operator, weigh._id), 200));
    expect(check.asked[0]).toMatchObject({ min: 48, max: 52, warnMin: 49, warnMax: 51, unit: 'g', limitsOf: 'Nut Bar' });
  });

  test('a sample is every piece; a try that fails is kept under the next; inside the warning limit asks for an adjustment and raises nothing', async () => {
    const check = data(await expectStatus(await start(operator, weigh._id), 200));
    const answer = values => operator.put(`/api/checks/${check._id}/answers`).send({ answers: { weight_of_3_pieces: values } });
    await expectStatus(await answer([50, 50]), 400);
    await expectStatus(await answer(50), 400);
    // One piece out: the sample fails
    let kept = data(await expectStatus(await answer([50, 53.5, 50]), 200)).answers[0];
    expect(kept).toMatchObject({ value: [50, 53.5, 50], ok: false, min: 48, max: 52 });
    // Adjusted and checked again: it passes close to the limit, and the first try is kept
    kept = data(await expectStatus(await answer([50, 51.6, 50]), 200)).answers[0];
    expect(kept).toMatchObject({ value: [50, 51.6, 50], ok: true, warn: true });
    expect(kept.tries).toEqual([expect.objectContaining({ value: [50, 53.5, 50], ok: false })]);
    const done = data(await expectStatus(await operator.post(`/api/checks/${check._id}/finish`).send({}), 200));
    expect(done.result).toMatchObject({ judged: 1, failed: 0, warned: 1 });
    expect(done.raised).toBeUndefined();
  });

  test('a failed check opens a hold on what is running, and says since when', async () => {
    const check = data(await expectStatus(await start(operator, weigh._id), 200));
    const done = data(await expectStatus(await operator.post(`/api/checks/${check._id}/finish`).send({ answers: { weight_of_3_pieces: [45, 50, 50] } }), 200));
    expect(done.result).toMatchObject({ failed: 1 });
    expect(done.raised.kind).toBe('hold');
    const hold = await require('../models/Hold').findById(done.raised.item).lean();
    expect(hold).toMatchObject({ source: 'check', productOnHold: 'yes', affectedProductNames: ['Nut Bar'], cleanPointIdentified: 'yes' });
    expect(hold.title).toContain('Weight check');
    expect(hold.cleanPointDescription).toMatch(/^Since the last good check: 20/);
    expect(String(hold.line)).toBe(String(scale._id));
  });

  test('the next product has its own limits on the same check', async () => {
    const run = (await admin.get(`/api/runs/line/${scale._id}`)).body.data.run;
    await expectStatus(await admin.post(`/api/runs/${run._id}/end`), 200);
    await expectStatus(await admin.post('/api/runs').send({ lineId: scale._id, productIds: [mini._id] }), 201);
    const check = data(await expectStatus(await start(operator, weigh._id), 200));
    expect(check.asked[0]).toMatchObject({ min: 23, max: 27, limitsOf: 'Nut Bar Mini' });
    expect(check.asked[0].warnMin).toBeUndefined();
  });
});

describe('a gauge, its calibration, and a check that names it', () => {
  test('a gauge is a thing with a calibration check; a check that uses it says when its calibration is overdue', async () => {
    const type = await require('../models/AssetType').findOne({ role: 'station' }).lean();
    const gauge = data(await expectStatus(await admin.post('/api/asset-tree').send({ name: 'Scale 3', key: 'scale_3', assetType: String(type._id), parent: String(line._id) }), 201));
    const gaugeId = String((gauge.asset || gauge)._id);
    const calibration = data(await expectStatus(await admin.post('/api/checks/plans').send({ name: 'Scale 3 calibration', kind: 'calibration', place: gaugeId, fields: [{ key: 'in_spec', name: 'Within 1 g', type: 'pass_fail' }], when: { every: 'month' } }), 201));
    const planId = String((calibration.plan || calibration)._id);
    // It has been due for months and was never done
    await require('../models/CheckPlan').updateOne({ _id: planId }, { $set: { 'when.since': new Date(Date.now() - 100 * 24 * 3600 * 1000) } });
    const listed = data(await expectStatus(await admin.get('/api/checks/gauges'), 200)).gauges;
    expect(listed).toEqual([expect.objectContaining({ name: 'Scale 3', calibrated: true, overdue: true, lastCalibrated: null })]);
    // An inspection check that uses it keeps that its calibration was overdue
    const weigh = data(await expectStatus(await admin.post('/api/checks/plans').send({ name: 'Pack weight', kind: 'inspection', place: String(line._id), fields: [{ key: 'weight', name: 'Weight', type: 'number' }] }), 201));
    const open = data(await expectStatus(await admin.post(`/api/checks/plans/${(weigh.plan || weigh)._id}/start`), 200));
    const checkId = String((open.check || open)._id);
    await expectStatus(await admin.put(`/api/checks/${checkId}/gauge`).send({ gauge: '000000000000000000000001' }), 400);
    const used = data(await expectStatus(await admin.put(`/api/checks/${checkId}/gauge`).send({ gauge: gaugeId }), 200));
    expect(used.gauge).toMatchObject({ name: 'Scale 3', overdue: true });
    // Calibrated now: no longer overdue
    const cal = data(await expectStatus(await admin.post(`/api/checks/plans/${planId}/start`), 200));
    await expectStatus(await admin.post(`/api/checks/${(cal.check || cal)._id}/finish`).send({ answers: { in_spec: 'pass' } }), 200);
    const after = data(await admin.get('/api/checks/gauges')).gauges[0];
    expect(after).toMatchObject({ overdue: false, lastCalibrated: expect.any(String) });
    expect(data(await admin.put(`/api/checks/${checkId}/gauge`).send({ gauge: gaugeId })).gauge.overdue).toBe(false);
    // Its calibration switched off, it is no longer a gauge
    await expectStatus(await admin.put(`/api/checks/plans/${planId}`).send({ name: 'Scale 3 calibration', kind: 'calibration', place: gaugeId, fields: [{ key: 'in_spec', name: 'Within 1 g', type: 'pass_fail' }], when: { every: 'month' }, isActive: false }), 200);
    expect(data(await admin.get('/api/checks/gauges')).gauges).toEqual([]);
  });

  test('two people finishing the same check at once: it is done once, the second is refused', async () => {
    const plan = data(await expectStatus(await admin.post('/api/checks/plans').send({ name: 'Race check', kind: 'inspection', place: String(line._id), fields: [{ key: 'ok', name: 'Guard on', type: 'pass_fail' }] }), 201));
    const open = data(await expectStatus(await admin.post(`/api/checks/plans/${(plan.plan || plan)._id}/start`), 200));
    const id = String((open.check || open)._id);
    const both = await Promise.all([1, 2].map(() => admin.post(`/api/checks/${id}/finish`).send({ answers: { ok: 'fail' } })));
    expect(both.map(res => res.status).sort()).toEqual([200, 409]);
  });

  test('two people starting the same check at once get the same one', async () => {
    const plan = data(await expectStatus(await admin.post('/api/checks/plans').send({ name: 'Start race check', kind: 'inspection', place: String(line._id), fields: [{ key: 'ok', name: 'Guard on', type: 'pass_fail' }] }), 201));
    const planId = (plan.plan || plan)._id;
    const both = await Promise.all([1, 2, 3].map(() => admin.post(`/api/checks/plans/${planId}/start`)));
    expect(both.map(res => res.status)).toEqual([200, 200, 200]);
    expect(new Set(both.map(res => String((data(res).check || data(res))._id))).size).toBe(1);
    expect(await mongoose.model('Check').countDocuments({ plan: planId, state: 'open' })).toBe(1);
    // The database itself keeps it to one: a second open one at the same place is refused
    const Check = mongoose.model('Check');
    await Check.init();
    const first = await Check.findOne({ plan: planId, state: 'open' }).lean();
    await expect(Check.create({ plan: planId, name: first.name, kind: first.kind, place: first.place, asked: [] })).rejects.toMatchObject({ code: 11000 });
  });
});

describe('a wrong answer on a check that is done', () => {
  test('is corrected with why, by whoever did it or manages checks; the original is kept and the result counted again', async () => {
    const plan = data(await expectStatus(await admin.post('/api/checks/plans').send({ name: 'Seal check', kind: 'inspection', place: String(line._id), fields: [{ key: 'seal', name: 'Seal good', type: 'pass_fail' }, { key: 'temp', name: 'Jaw temperature', type: 'number' }] }), 201));
    const open = data(await expectStatus(await admin.post(`/api/checks/plans/${(plan.plan || plan)._id}/start`), 200));
    const id = String((open.check || open)._id);
    const correct = (who, sent) => who.post(`/api/checks/${id}/corrections`).send(sent);
    // Open: answered again, not corrected
    expect((await correct(admin, { field: 'seal', value: 'pass', reason: 'Typo' })).status).toBe(409);
    const done = data(await expectStatus(await admin.post(`/api/checks/${id}/finish`).send({ answers: { seal: 'fail', temp: 180 } }), 200));
    expect(done.result).toMatchObject({ judged: 1, failed: 1 });
    expect((await correct(admin, { field: 'seal', value: 'pass', reason: '' })).status).toBe(400);
    expect((await correct(admin, { field: 'colour', value: 'red', reason: 'Wrong one' })).status).toBe(400);
    // Someone who neither did it nor manages checks
    expect((await correct(technician, { field: 'seal', value: 'pass', reason: 'Tapped fail by mistake' })).status).toBe(403);
    const fixed = data(await expectStatus(await correct(admin, { field: 'seal', value: 'pass', reason: 'Tapped fail by mistake' }), 200));
    expect(fixed.answers.find(one => one.field === 'seal')).toMatchObject({ value: 'pass', ok: true });
    expect(fixed.corrections).toEqual([expect.objectContaining({ field: 'seal', name: 'Seal good', was: expect.any(String), now: expect.any(String), reason: 'Tapped fail by mistake', by: expect.objectContaining({ name: expect.any(String) }) })]);
    expect(fixed.corrections[0].was).not.toBe(fixed.corrections[0].now);
    expect(fixed.result).toMatchObject({ judged: 1, failed: 0 });
  });
});

