// tests/changeovers.test.js
// A changeover from schedule to completion, and what it changes on the line. A changeover
// names the toolings themselves: what it goes to is given by id, and what it came from is
// what the plant's tree has in the line.

const { startTestApp, stopTestApp, createAdminAgent } = require('./helpers/testApp');
const { createLine, createTooling, createProduct, reportIssue } = require('./helpers/fixtures');

const PASSWORD = 'Test-Pass-123!';

let agent;
let line;
let dieX;
let app;

beforeAll(async () => {
  app = await startTestApp();
  agent = await createAdminAgent(app, { password: PASSWORD });
  line = await createLine(agent, 'Line Changeover');
  dieX = await createTooling(agent, 'Die X', [line._id]);
});

afterAll(stopTestApp);

const path = id => `/api/changeovers/${encodeURIComponent(id)}`;

async function schedule(toToolings, more = {}) {
  return agent.post('/api/changeovers').send({
    lineId: line._id,
    toToolingIds: toToolings.map(tooling => tooling._id),
    scheduledStart: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
    ...more
  });
}
const inLine = async () => (await agent.get(`/api/changeovers/lines/${line._id}/current-tooling`)).body.data.currentToolings.map(tooling => tooling.name);
const kinds = async () => (await agent.get('/api/changeovers/kinds')).body.data.kinds;

describe('changeovers', () => {
  test('schedule, start and complete; the machine then runs the new tooling, and its settings are that tooling\'s sheet', async () => {
    const scheduled = await schedule([dieX]);
    expect(scheduled.status).toBe(201);
    const id = scheduled.body.data.changeover.changeoverId;
    // It keeps the tooling itself with its name as it was; the line held nothing yet
    expect(scheduled.body.data.changeover.toToolings).toEqual([{ tooling: dieX._id, name: 'Die X' }]);
    expect(scheduled.body.data.changeover.fromToolings).toEqual([]);

    expect((await agent.post(`${path(id)}/start`).send({})).status).toBe(200);
    // Started twice is refused in words, not with a server error
    expect((await agent.post(`${path(id)}/start`).send({})).status).toBe(400);

    const done = await agent.post(`${path(id)}/complete`).send({ signature_password: PASSWORD, signature_reason: 'Test' });
    expect(done.status).toBe(200);

    // No sheet is made by a changeover: the line is on the sheet of what is in it
    const sheet = await agent.get(`/api/lines/${line._id}/setup-sheet`);
    expect(sheet.status).toBe(200);
    expect(sheet.body.data.for.isNow).toBe(true);
    expect(sheet.body.data.sheetId).toBeNull();
  });

  test('completing needs the electronic signature', async () => {
    const scheduled = await schedule([dieX]);
    const id = scheduled.body.data.changeover.changeoverId;
    await agent.post(`${path(id)}/start`).send({});

    const noSignature = await agent.post(`${path(id)}/complete`).send({});
    expect(noSignature.status).toBeGreaterThanOrEqual(400);
    expect(noSignature.status).toBeLessThan(500);

    const wrongPassword = await agent.post(`${path(id)}/complete`).send({ signature_password: 'wrong-password' });
    expect(wrongPassword.status).toBeGreaterThanOrEqual(400);
    expect(wrongPassword.status).toBeLessThan(500);
  });

  test('IDs use the plant\'s date and a web-safe machine name, and count up on the same day', async () => {
    const moment = require('moment-timezone');
    const { getFacilityTimezone } = require('../config/timezone.config');
    const press = await createLine(agent, "Bob's Press 3");
    const dieP = await createTooling(agent, 'Die P', [press._id]);
    // Late evening in the plant is already the next day in UTC
    const day = moment.tz(getFacilityTimezone()).add(2, 'days').startOf('day');
    const at = hour => agent.post('/api/changeovers').send({
      lineId: press._id, toToolingIds: [dieP._id], scheduledStart: day.clone().hour(hour).minute(30).toISOString()
    });

    const ids = [];
    for (const hour of [23, 12, 6]) {
      const res = await at(hour);
      expect(res.status).toBe(201);
      ids.push(res.body.data.changeover.changeoverId);
    }
    const base = `CHG-${day.format('YYYYMMDD')}-BOB-S-PRESS-3`;
    expect(ids).toEqual([base, `${base}-2`, `${base}-3`]);
    expect((await agent.get(path(ids[0]))).status).toBe(200);
  });

  test('changeover times per week, by tooling change', async () => {
    const res = await agent.get('/api/changeovers/analytics/times').query({ days: 30 });
    expect(res.status).toBe(200);
    // The changeover completed in the first test (from nothing to Die X)
    expect(res.body.data.types).toEqual([
      expect.objectContaining({ type: 'New Setup \u2192 Die X', count: 1, weeks: [expect.objectContaining({ count: 1 })] })
    ]);
    expect((await agent.get('/api/changeovers/analytics/times').query({ days: 3 })).status).toBe(400);
  });

  // What a changeover across midnight counts as
  test('a changeover that starts before midnight and ends after it: its real minutes, in the week it started', async () => {
    const moment = require('moment-timezone');
    const { getFacilityTimezone } = require('../config/timezone.config');
    const ChangeoverExecution = require('../models/ChangeoverExecution');
    const dieY = await createTooling(agent, 'Die Y', [line._id]);
    const scheduled = (await schedule([dieY])).body.data.changeover;
    const id = scheduled.changeoverId;
    // What it comes from is what is in the line: Die X, put there by the first changeover
    expect(scheduled.fromToolings.map(kept => kept.name)).toEqual(['Die X']);
    await agent.post(`${path(id)}/start`).send({});
    expect((await agent.post(`${path(id)}/complete`).send({ signature_password: PASSWORD, signature_reason: 'Test' })).status).toBe(200);

    // Sunday 11:40 PM to Monday 12:15 AM in plant time: across midnight, and across the week
    const monday = moment.tz(getFacilityTimezone()).startOf('isoWeek');
    await ChangeoverExecution.updateOne({ changeoverId: id }, {
      $set: { actualStart: monday.clone().subtract(20, 'minutes').toDate(), actualCompletion: monday.clone().add(15, 'minutes').toDate() }
    });

    expect((await ChangeoverExecution.findOne({ changeoverId: id })).actualDuration).toBe(35);
    const { types } = (await agent.get('/api/changeovers/analytics/times').query({ days: 30 })).body.data;
    const acrossMidnight = types.find(type => type.type === 'Die X \u2192 Die Y');
    expect(acrossMidnight).toMatchObject({ count: 1, medianMin: 35 });
    expect(acrossMidnight.weeks).toEqual([{ week: monday.clone().subtract(1, 'week').format('YYYY-MM-DD'), count: 1, medianMin: 35 }]);
  });

  // A changeover's checklist is a check it asks for as it starts (services/checkService.js)
  test('worked from its checklist: starting it asks for the check, a step waits for the one before, and it is not completed while the check is open', async () => {
    const sign = { signature_password: PASSWORD };
    const steps = [
      { uid: 'a', name: 'Stop the line and lock it out', type: 'pass_fail', required: true, minutes: 5 },
      { uid: 'b', name: 'Swap the die', type: 'pass_fail', required: true, minutes: 20, after: ['a'] }
    ];
    // Writing a changeover's checklist is signed (the plant's rule)
    expect((await agent.post('/api/checks/plans').send({ name: 'Die change', kind: 'changeover', fields: steps, when: { event: 'changeover' } })).status).toBe(400);
    const plan = (await agent.post('/api/checks/plans').send({ name: 'Die change', kind: 'changeover', fields: steps, when: { event: 'changeover' }, ...sign })).body.data;
    expect(plan.fields.map(step => [step.key, step.minutes, step.after])).toEqual([['stop_the_line_and_lock_it_out', 5, undefined], ['swap_the_die', 20, ['stop_the_line_and_lock_it_out']]]);

    const dieZ = await createTooling(agent, 'Die Z', [line._id]);
    const id = (await schedule([dieZ])).body.data.changeover.changeoverId;
    const read = async () => (await agent.get(path(id))).body.data.changeover;
    expect((await read()).checks).toEqual([]);
    expect((await agent.post(`${path(id)}/start`).send({})).status).toBe(200);
    let [check] = (await read()).checks;
    expect(check).toMatchObject({ name: 'Die change', state: 'open', asks: 2, answered: 0 });
    // The step that waits is not started or answered
    expect((await agent.post(`/api/checks/${check._id}/steps/swap_the_die/start`).send({})).status).toBe(409);
    expect((await agent.put(`/api/checks/${check._id}/answers`).send({ answers: { swap_the_die: 'pass' } })).status).toBe(409);
    // The first step is started, then done: its start is kept
    const started = (await agent.post(`/api/checks/${check._id}/steps/stop_the_line_and_lock_it_out/start`).send({})).body.data;
    expect(started.started.stop_the_line_and_lock_it_out).toMatchObject({ at: expect.any(String), by: { name: expect.any(String) } });
    expect((await agent.put(`/api/checks/${check._id}/answers`).send({ answers: { stop_the_line_and_lock_it_out: 'pass' } })).status).toBe(200);
    [check] = (await read()).checks;
    expect(check).toMatchObject({ asks: 2, answered: 1 });

    // Not completed while its check is open (a second person would be refused; an administrator may)
    const { createAgentWithPermissions } = require('./helpers/testApp');
    const technician = await createAgentWithPermissions(app, ['EXECUTE_SMED', 'VIEW_CHECKS', 'DO_CHECKS'], { email: 'co-tech@test.local', roleKey: 'co_tech' });
    const refused = await technician.post(`${path(id)}/complete`).send(sign);
    expect(refused.status).toBe(409);
    expect(refused.body.details).toMatchObject({ reason: 'CHECKS_OPEN' });
    // The check finished, the changeover is completed and its tooling is in the line
    expect((await technician.post(`/api/checks/${check._id}/finish`).send({ answers: { swap_the_die: 'pass' } })).status).toBe(200);
    expect((await technician.post(`${path(id)}/complete`).send(sign)).status).toBe(200);
    expect((await read()).status).toBe('completed');
    const inside = (await agent.get('/api/tooling')).body.data.toolings.filter(tooling => tooling.installedIn?.name === 'Line Changeover');
    expect(inside.map(tooling => tooling.name)).toEqual(['Die Z']);

    // A second changeover gets a check of its own; abandoned, its open check is not done and says why
    const dieW = await createTooling(agent, 'Die W', [line._id]);
    const next = (await schedule([dieW], { scheduledStart: new Date(Date.now() + 30 * 3600000).toISOString() })).body.data.changeover.changeoverId;
    expect((await agent.post(`${path(next)}/start`).send({})).status).toBe(200);
    expect((await agent.post(`${path(next)}/abandon`).send({ reason: 'Wrong die delivered' })).status).toBe(200);
    const closed = (await agent.get(path(next))).body.data.changeover.checks;
    expect(closed).toEqual([expect.objectContaining({ name: 'Die change', state: 'missed' })]);
    // (switched off, so the tests after this one start and complete as before)
    await agent.put(`/api/checks/plans/${plan._id}`).send({ ...plan, place: null, isActive: false, ...sign });
  });

  test('a checklist for one kind of changeover is asked for by that kind only', async () => {
    const sign = { signature_password: PASSWORD };
    const [first, ...others] = await kinds();
    const other = others[0] || (await agent.post('/api/changeovers/kinds').send({ name: 'Wash-down', kind: 'inside' })).body.data;
    const plan = (await agent.post('/api/checks/plans').send({ name: 'Only for the other kind', kind: 'changeover', fields: [{ name: 'Rinse', type: 'pass_fail' }], when: { event: 'changeover', changeoverKind: other._id }, ...sign })).body.data;
    expect(String(plan.when.changeoverKind)).toBe(String(other._id));
    const dieV = await createTooling(agent, 'Die V', [line._id]);
    const id = (await schedule([dieV], { kindId: first._id, scheduledStart: new Date(Date.now() + 60 * 3600000).toISOString() })).body.data.changeover.changeoverId;
    expect((await agent.post(`${path(id)}/start`).send({})).status).toBe(200);
    expect((await agent.get(path(id))).body.data.changeover.checks).toEqual([]);
    expect((await agent.post(`${path(id)}/abandon`).send({ reason: 'Only a test of the kind' })).status).toBe(200);
    await agent.put(`/api/checks/plans/${plan._id}`).send({ ...plan, place: null, isActive: false, ...sign });
  });

  test('a changeover takes its toolings by id: a name, an unknown tooling or a retired one is refused', async () => {
    expect((await agent.post('/api/changeovers').send({ lineId: line._id, toToolings: ['Die X'], scheduledStart: new Date().toISOString() })).status).toBe(400);
    expect((await schedule([{ _id: '6b07f68f8c431ba72929651f' }])).status).toBe(400);
    const old = await createTooling(agent, 'Die Old', [line._id]);
    expect((await agent.post(`/api/tooling/${old._id}/retire`)).status).toBe(200);
    expect((await schedule([old])).status).toBe(400);
  });

  test('a changeover keeps its toolings\' names as they were when a tooling is renamed later', async () => {
    const dieR = await createTooling(agent, 'Die R', [line._id]);
    const id = (await schedule([dieR])).body.data.changeover.changeoverId;
    expect((await agent.put(`/api/tooling/${dieR._id}`).send({ name: 'Die R2', associatedLines: [line._id] })).status).toBe(200);
    expect((await agent.get(path(id))).body.data.changeover.toToolings).toEqual([{ tooling: dieR._id, name: 'Die R' }]);
    // Completed, it puts that tooling in the line, whatever it is called now
    await agent.post(`${path(id)}/start`).send({});
    expect((await agent.post(`${path(id)}/complete`).send({ signature_password: PASSWORD, signature_reason: 'Test' })).status).toBe(200);
    expect((await agent.get(`/api/changeovers/lines/${line._id}/current-tooling`)).body.data.currentToolings.map(tooling => tooling.name)).toEqual(['Die R2']);
  });

  // Kinds, a target time, abandoning
  test('the plant names its kinds of changeover; each says whether it is between two runs or inside one', async () => {
    expect((await kinds()).map(kind => [kind.name, kind.kind, kind.targetMinutes])).toEqual([['Changeover', 'between', null], ['Cleaning', 'inside', null]]);
    const made = await agent.post('/api/changeovers/kinds').send({ name: 'Coil change', kind: 'inside', targetMinutes: 15, names: { es: 'Cambio de bobina' } });
    expect(made.status).toBe(201);
    expect((await agent.post('/api/changeovers/kinds').send({ name: 'coil CHANGE', kind: 'inside' })).status).toBe(409);
    expect((await agent.post('/api/changeovers/kinds').send({ name: 'Purge', kind: 'sometimes' })).status).toBe(400);
    expect((await agent.post('/api/changeovers/kinds').send({ name: 'Purge', kind: 'inside', targetMinutes: 0 })).status).toBe(400);
    expect((await kinds()).map(kind => kind.name)).toEqual(['Changeover', 'Cleaning', 'Coil change']);
  });

  test('with no kind said it is the plant\'s changeover to the next run; a kind gives its name, its meaning and its target', async () => {
    const plain = (await schedule([dieX])).body.data.changeover;
    expect(plain.kind).toMatchObject({ name: 'Changeover', inside: false });
    expect(plain.targetMinutes).toBeNull();
    const coil = (await kinds()).find(kind => kind.name === 'Coil change');
    const timed = (await schedule([], { kindId: coil._id, scheduledStart: new Date(Date.now() + 3 * 3600000).toISOString() })).body.data.changeover;
    expect(timed.kind).toMatchObject({ item: coil._id, name: 'Coil change', names: { es: 'Cambio de bobina' }, inside: true });
    expect(timed.targetMinutes).toBe(15);
    // A target of its own, and changed while it is scheduled
    const own = (await schedule([], { kindId: coil._id, targetMinutes: 20, scheduledStart: new Date(Date.now() + 6 * 3600000).toISOString() })).body.data.changeover;
    expect(own.targetMinutes).toBe(20);
    expect((await agent.put(path(own.changeoverId)).send({ targetMinutes: 25 })).body.data.changeover.targetMinutes).toBe(25);
    expect((await schedule([], { kindId: '6b07f68f8c431ba72929651f', scheduledStart: new Date(Date.now() + 9 * 3600000).toISOString() })).status).toBe(400);
    // The kind renamed, then removed: the changeover keeps what it was called
    expect((await agent.put(`/api/changeovers/kinds/${coil._id}`).send({ name: 'Coil swap', kind: 'inside' })).status).toBe(200);
    expect((await kinds()).find(kind => kind.name === 'Coil swap').changeovers).toBe(2);
    expect((await agent.delete(`/api/changeovers/kinds/${coil._id}`)).status).toBe(200);
    expect((await agent.get(path(timed.changeoverId))).body.data.changeover.kind).toMatchObject({ name: 'Coil change', inside: true });
    // Cancelled, the three keep their ids: the next one scheduled that day gets a new one
    for (const one of [plain, own, timed]) {
      expect((await agent.delete(path(one.changeoverId)).send({ signature_password: PASSWORD, signature_reason: 'Test' })).status).toBe(200);
    }
    const next = await schedule([dieX], { scheduledStart: new Date(Date.now() + 3 * 3600000).toISOString() });
    expect(next.status).toBe(201);
    expect([plain, own, timed].map(one => one.changeoverId)).not.toContain(next.body.data.changeover.changeoverId);
    await agent.delete(path(next.body.data.changeover.changeoverId)).send({ signature_password: PASSWORD, signature_reason: 'Test' });
  });

  test('a changeover that names no tooling leaves the toolings in the line as they are', async () => {
    const before = await inLine();
    expect(before.length).toBeGreaterThan(0);
    const cleaning = (await kinds()).find(kind => kind.name === 'Cleaning');
    const scheduled = (await schedule([], { kindId: cleaning._id, scheduledStart: new Date(Date.now() + 12 * 3600000).toISOString() })).body.data.changeover;
    expect(scheduled.toToolings).toEqual([]);
    await agent.post(`${path(scheduled.changeoverId)}/start`).send({});
    expect((await agent.post(`${path(scheduled.changeoverId)}/complete`).send({ signature_password: PASSWORD, signature_reason: 'Test' })).status).toBe(200);
    expect(await inLine()).toEqual(before);
    // The times chart knows it by its kind
    const { types } = (await agent.get('/api/changeovers/analytics/times').query({ days: 30, top: 20 })).body.data;
    expect(types.map(type => type.type)).toContain('Cleaning');
  });

  test('a changeover that was started can be abandoned with a reason; nothing changes on the line', async () => {
    const before = await inLine();
    const dieQ = await createTooling(agent, 'Die Q', [line._id]);
    const id = (await schedule([dieQ], { scheduledStart: new Date(Date.now() + 15 * 3600000).toISOString() })).body.data.changeover.changeoverId;
    // Not started: it is cancelled, not abandoned
    const early = await agent.post(`${path(id)}/abandon`).send({ reason: 'Wrong die brought' });
    expect(early.status).toBe(409);
    expect(early.body.details.reason).toBe('CHANGEOVER_NOT_IN_PROGRESS');
    await agent.post(`${path(id)}/start`).send({});
    expect((await agent.post(`${path(id)}/abandon`).send({})).status).toBe(400);
    const abandoned = await agent.post(`${path(id)}/abandon`).send({ reason: 'Wrong die brought' });
    expect(abandoned.status).toBe(200);
    expect(abandoned.body.data.changeover).toMatchObject({ status: 'abandoned', abandonReason: 'Wrong die brought' });
    expect(abandoned.body.data.changeover.abandonedAt).toBeTruthy();
    expect(await inLine()).toEqual(before);
    // It is over: it cannot be completed, started or abandoned again
    expect((await agent.post(`${path(id)}/complete`).send({ signature_password: PASSWORD, signature_reason: 'Test' })).status).toBe(400);
    expect((await agent.post(`${path(id)}/start`).send({})).status).toBe(400);
    expect((await agent.post(`${path(id)}/abandon`).send({ reason: 'Again' })).status).toBe(409);
    // The line's timeline says so, with the reason
    const { events } = (await agent.get('/api/timeline').query({ lineId: String(line._id), limit: 100 })).body.data;
    expect(events.find(event => event.eventType === 'changeover_abandoned')).toMatchObject({ titleKey: 'changeoverAbandoned', description: 'Wrong die brought' });
  });
});

// A changeover to the next run ends what the line was making when
// it starts and starts what it goes to when it is completed. One inside a run leaves the
// run open. Abandoned, the run it ended carries on.
describe('the changeover and the run', () => {
  const Run = require('../models/Run');
  const Issue = require('../models/Issue');
  let press;
  let dieA;
  let dieB;
  let bar;
  let mini;
  let hour = 30;
  const making = async () => (await agent.get(`/api/runs/line/${press._id}`)).body.data;
  const startRun = body => agent.post('/api/runs').send({ lineId: press._id, ...body });
  // Each changeover of this block is scheduled well apart from the last
  const plan = (more = {}) => agent.post('/api/changeovers').send({
    lineId: press._id, scheduledStart: new Date(Date.now() + (hour += 6) * 3600000).toISOString(), ...more
  });
  const sign = { signature_password: PASSWORD, signature_reason: 'Test' };
  const issueId = res => (res.body.data.issue || res.body.data)._id;

  beforeAll(async () => {
    press = await createLine(agent, 'Line Next');
    dieA = await createTooling(agent, 'Die NA', [press._id]);
    dieB = await createTooling(agent, 'Die NB', [press._id]);
    bar = await createProduct(agent, 'Nut Bar', [], [press._id]);
    mini = await createProduct(agent, 'Nut Bar Mini', [], [press._id]);
  });

  test('to the next run: starting it ends what the line was making, completing it starts what it goes to', async () => {
    const first = (await startRun({ number: 'WO-1', productIds: [bar._id] })).body.data;
    const scheduled = await plan({ toToolingIds: [dieB._id], next: { number: 'WO-2', productIds: [mini._id] } });
    expect(scheduled.status).toBe(201);
    const { changeoverId, nextRun } = scheduled.body.data.changeover;
    expect(nextRun).toMatchObject({ number: 'WO-2', products: [{ name: 'Nut Bar Mini' }], trial: false });
    // Scheduled only: the line makes what it made
    expect((await making()).run.number).toBe('WO-1');

    expect((await agent.post(`${path(changeoverId)}/start`).send({})).status).toBe(200);
    const started = (await agent.get(path(changeoverId))).body.data.changeover;
    expect(started.fromRun).toBe(first._id);
    const ended = await Run.findById(first._id).lean();
    expect(ended.state).toBe('ended');
    expect(ended.endedAt.getTime()).toBe(new Date(started.actualStart).getTime());
    expect((await making()).run).toBeNull();
    // A problem reported during the changeover was reported in no run
    const during = await reportIssue(agent, press._id, { description: 'Guard loose' });
    expect((await Issue.findById(issueId(during)).lean()).run).toBeNull();

    expect((await agent.post(`${path(changeoverId)}/complete`).send(sign)).status).toBe(200);
    const done = (await agent.get(path(changeoverId))).body.data.changeover;
    const now = (await making()).run;
    expect(now).toMatchObject({ number: 'WO-2', state: 'open', trial: false });
    expect(now.products.map(product => product.name)).toEqual(['Nut Bar Mini']);
    // It copied the tooling the changeover put in the line, and started as the changeover was completed
    expect(now.toolings.map(tooling => tooling.name)).toEqual(['Die NB']);
    expect(done.toRun).toBe(now._id);
    expect(new Date(now.startedAt).getTime()).toBe(new Date(done.actualCompletion).getTime());
  });

  test('with nothing said about what is next, completing it starts nothing: a line needs no run', async () => {
    const { changeoverId } = (await plan({ toToolingIds: [dieA._id] })).body.data.changeover;
    await agent.post(`${path(changeoverId)}/start`).send({});
    expect((await making()).run).toBeNull();
    expect((await agent.post(`${path(changeoverId)}/complete`).send(sign)).status).toBe(200);
    expect((await making()).run).toBeNull();
    expect((await agent.get(path(changeoverId))).body.data.changeover.toRun).toBeNull();
  });

  test('inside a run: the run stays open from its start to its end, and it cannot say what is next', async () => {
    const run = (await startRun({ number: 'WO-3' })).body.data;
    const cleaning = (await kinds()).find(kind => kind.kind === 'inside');
    expect((await plan({ kindId: cleaning._id, next: { number: 'WO-4' } })).status).toBe(400);
    const { changeoverId } = (await plan({ kindId: cleaning._id })).body.data.changeover;
    await agent.post(`${path(changeoverId)}/start`).send({});
    expect((await making()).run._id).toBe(run._id);
    expect((await agent.post(`${path(changeoverId)}/complete`).send(sign)).status).toBe(200);
    expect((await making()).run).toMatchObject({ _id: run._id, state: 'open' });
    expect((await agent.get(path(changeoverId))).body.data.changeover).toMatchObject({ fromRun: null, toRun: null });
  });

  test('abandoned, the run it ended carries on, with what was reported meanwhile; unless something else ran since', async () => {
    const run = (await making()).run;
    const first = (await plan({ toToolingIds: [dieB._id], next: { number: 'WO-5' } })).body.data.changeover.changeoverId;
    await agent.post(`${path(first)}/start`).send({});
    expect((await making()).run).toBeNull();
    const during = await reportIssue(agent, press._id, { description: 'Oil on floor' });
    expect((await agent.post(`${path(first)}/abandon`).send({ reason: 'Die not ready' })).status).toBe(200);
    const back = (await making()).run;
    expect(back).toMatchObject({ _id: run._id, number: 'WO-3', state: 'open', endedAt: null });
    expect(String((await Issue.findById(issueId(during)).lean()).run)).toBe(run._id);
    // Nothing was started by the abandoned changeover
    expect(await Run.countDocuments({ line: press._id, number: 'WO-5' })).toBe(0);

    // Another one: this time someone starts a run by hand before it is abandoned
    const second = (await plan({ toToolingIds: [dieB._id] })).body.data.changeover.changeoverId;
    await agent.post(`${path(second)}/start`).send({});
    const byHand = (await startRun({ number: 'WO-6' })).body.data;
    expect((await agent.post(`${path(second)}/abandon`).send({ reason: 'Not needed' })).status).toBe(200);
    expect((await making()).run._id).toBe(byHand._id);
    expect((await Run.findById(run._id).lean()).state).toBe('ended');
  });

  test('a tooling or a product that is still being introduced runs as a trial run, through a changeover too', async () => {
    const introducing = (await agent.get('/api/products/stages')).body.data.stages.find(stage => stage.kind === 'introducing');
    const dieNew = await createTooling(agent, 'Die New', [press._id]);
    expect((await agent.put(`/api/tooling/${dieNew._id}`).send({ name: 'Die New', associatedLines: [press._id], stage: introducing._id })).status).toBe(200);
    expect((await agent.put(`/api/products/${mini._id}`).send({ productName: 'Nut Bar Mini', associatedLines: [press._id], stage: introducing._id })).status).toBe(200);

    // What it goes on to make is a trial run, or it is refused
    const noTrial = await plan({ toToolingIds: [dieNew._id], next: { number: 'WO-7' } });
    expect([noTrial.status, noTrial.body.details?.reason]).toEqual([409, 'RUN_NEEDS_TRIAL']);
    const product = await plan({ toToolingIds: [dieA._id], next: { productIds: [mini._id] } });
    expect([product.status, product.body.details?.reason]).toEqual([409, 'RUN_NEEDS_TRIAL']);
    const scheduled = await plan({ toToolingIds: [dieNew._id], next: { number: 'TRY-1', productIds: [mini._id], trial: true } });
    expect(scheduled.status).toBe(201);
    const id = scheduled.body.data.changeover.changeoverId;
    await agent.post(`${path(id)}/start`).send({});
    expect((await agent.post(`${path(id)}/complete`).send(sign)).status).toBe(200);
    const now = await making();
    expect(now.run).toMatchObject({ number: 'TRY-1', trial: true });
    expect(now.introducing.map(tooling => tooling.name)).toEqual(['Die New']);

    // By two taps too: with that tooling in the line, a run is a trial run
    await agent.post(`/api/runs/${now.run._id}/end`);
    const plain = await startRun({ number: 'WO-8' });
    expect([plain.status, plain.body.details?.reason]).toEqual([409, 'RUN_NEEDS_TRIAL']);
    expect((await startRun({ number: 'TRY-2', trial: true })).status).toBe(201);
  });

  test('a first piece: accepted only by whoever may; one that fails is asked again, and the changeover waits for one that passes', async () => {
    const sign = { signature_password: PASSWORD };
    const plan = (await agent.post('/api/checks/plans').send({ name: 'First piece', kind: 'inspection', fields: [{ name: 'Piece good', type: 'pass_fail', required: true }], when: { event: 'changeover' }, firstPiece: true, ...sign })).body.data;
    expect(plan.firstPiece).toBe(true);
    const dieF = await createTooling(agent, 'Die F', [line._id]);
    const id = (await schedule([dieF], { scheduledStart: new Date(Date.now() + 60 * 3600000).toISOString() })).body.data.changeover.changeoverId;
    expect((await agent.post(`${path(id)}/start`).send({})).status).toBe(200);
    const read = async () => (await agent.get(path(id))).body.data.changeover;
    let [check] = (await read()).checks.filter(one => one.name === 'First piece');
    const { createAgentWithPermissions } = require('./helpers/testApp');
    const operator = await createAgentWithPermissions(app, ['EXECUTE_SMED', 'VIEW_CHECKS', 'DO_CHECKS'], { email: 'fp-op@test.local', roleKey: 'fp_operator' });
    const accepter = await createAgentWithPermissions(app, ['EXECUTE_SMED', 'VIEW_CHECKS', 'DO_CHECKS', 'ACCEPT_FIRST_PIECE'], { email: 'fp-qa@test.local', roleKey: 'fp_quality' });
    // Someone who may do checks but not accept a first piece
    expect((await operator.post(`/api/checks/${check._id}/finish`).send({ answers: { piece_good: 'pass' } })).status).toBe(403);
    // It fails: the changeover waits, and the next piece is asked for
    expect((await accepter.post(`/api/checks/${check._id}/finish`).send({ answers: { piece_good: 'fail' } })).status).toBe(200);
    const after = (await read()).checks.filter(one => one.name === 'First piece');
    expect(after.map(one => one.state)).toEqual(['done', 'open']);
    expect((await accepter.post(`${path(id)}/complete`).send(sign)).status).toBe(409);
    // The next one passes: the changeover completes
    check = after.find(one => one.state === 'open');
    expect((await accepter.post(`/api/checks/${check._id}/finish`).send({ answers: { piece_good: 'pass' } })).status).toBe(200);
    expect((await accepter.post(`${path(id)}/complete`).send(sign)).status).toBe(200);
    await agent.put(`/api/checks/plans/${plan._id}`).send({ ...plan, place: null, isActive: false, ...sign });
  });
});
