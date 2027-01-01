// tests/runs.test.js
// The run: what a line is making, since when. One open run
// per line, started and ended in two taps, with the toolings of the line copied onto it,
// each new issue stamped with it, and a correction that keeps what it said before.

const request = require('supertest');
const { startTestApp, stopTestApp, createAdminAgent, createAgentWithPermissions } = require('./helpers/testApp');
const { createLine, createTooling, createProduct, reportIssue } = require('./helpers/fixtures');

const Run = require('../models/Run');
const Issue = require('../models/Issue');

let app;
let admin;
let line;
let other;
let cookie;
let wafer;

beforeAll(async () => {
  app = await startTestApp();
  admin = await createAdminAgent(app);
  line = await createLine(admin, 'Line Run');
  other = await createLine(admin, 'Line Quiet');
  cookie = await createProduct(admin, 'Oat Cookie', [], [line._id]);
  wafer = await createProduct(admin, 'Wafer', [], [line._id]);
  await admin.put(`/api/products/${cookie._id}`).send({ productName: 'Oat Cookie', associatedLines: [line._id], revision: 'B', names: { es: 'Galleta de avena' } });
});

afterAll(stopTestApp);

const start = (body, agent = admin) => agent.post('/api/runs').send({ lineId: line._id, ...body });
const now = async (which = line) => (await admin.get(`/api/runs/line/${which._id}`)).body.data;
const board = async () => (await admin.get('/api/dashboard/lines')).body.data.lines;
const issueId = res => (res.body.data.issue || res.body.data)._id;

describe('what a line is making', () => {
  let first;

  test('a line needs no run: nothing is open, and a report is stamped with none', async () => {
    expect(await now()).toMatchObject({ run: null, held: null, next: null, past: [] });
    const report = await reportIssue(admin, line._id, { description: 'Belt slip' });
    expect(report.status).toBe(201);
    expect((await Issue.findById(issueId(report)).lean()).run).toBeNull();
    expect((await board()).find(l => l.name === 'Line Run')).toMatchObject({ run: null, nextRun: null });
  });

  test('a run names a product, a number, or both, and keeps the product\'s name and revision', async () => {
    expect((await start({})).status).toBe(400);
    const started = await start({ number: 'WO-881', productIds: [cookie._id] });
    expect(started.status).toBe(201);
    first = started.body.data;
    expect(first).toMatchObject({ state: 'open', number: 'WO-881', products: [{ name: 'Oat Cookie', revision: 'B' }], toolings: [] });
    expect(first.startedAt).toBeTruthy();
    const making = (await now()).run;
    expect([making.number, making.products[0].name, making.startedBy.name]).toEqual(['WO-881', 'Oat Cookie', expect.any(String)]);
    // The board and the list of lines say so, with the product's name in each language it has one
    expect(making.products[0].names).toEqual({ es: 'Galleta de avena' });
    expect((await board()).find(l => l.name === 'Line Run').run).toMatchObject({ number: 'WO-881', products: [{ name: 'Oat Cookie', names: { es: 'Galleta de avena' }, revision: 'B' }] });
    expect((await admin.get('/api/lines')).body.data.lines.find(l => l.name === 'Line Run').run.number).toBe('WO-881');
    expect((await board()).find(l => l.name === 'Line Quiet').run).toBeNull();
  });

  test('two starts in the same instant leave one open run, and whoever lost is told in words', async () => {
    const quiet = body => admin.post('/api/runs').send({ lineId: other._id, ...body });
    const both = await Promise.all([quiet({ number: 'A-1' }), quiet({ number: 'A-2' })]);
    for (const res of both) {
      expect([201, 409]).toContain(res.status);
      if (res.status === 409) {
        expect(res.body.details.reason).toBe('RUN_JUST_STARTED');
        expect(res.body.message).not.toMatch(/[0-9a-f]{24}/);
      }
    }
    expect(both.some(res => res.status === 201)).toBe(true);
    expect(await Run.countDocuments({ line: other._id, state: 'open' })).toBe(1);
    // Line Quiet goes back to making nothing, as the next tests expect
    await admin.post(`/api/runs/${(await now(other)).run._id}/end`);
    await Run.deleteMany({ line: other._id });
  });

  test('a job shop runs a number and no product; a family mould runs two products at once', async () => {
    const job = await admin.post('/api/runs').send({ lineId: other._id, number: 'JOB 17' });
    expect(job.status).toBe(201);
    expect(job.body.data.products).toEqual([]);
    const two = await admin.post('/api/runs').send({ lineId: other._id, productIds: [cookie._id, wafer._id] });
    expect(two.body.data.products.map(p => p.name)).toEqual(['Oat Cookie', 'Wafer']);
    expect((await admin.post('/api/runs').send({ lineId: other._id, productIds: ['507f1f77bcf86cd799439011'] })).status).toBe(400);
  });

  test('each issue reported while it is open is stamped with it, and says what the line was making', async () => {
    const report = await reportIssue(admin, line._id, { description: 'Product jam' });
    expect(String((await Issue.findById(issueId(report)).lean()).run)).toBe(String(first._id));
    const listed = (await admin.get(`/api/lines/${line._id}/issues`)).body.data.issues.find(i => i.description === 'Product jam');
    expect(listed.run).toMatchObject({ number: 'WO-881', products: [{ name: 'Oat Cookie' }] });
    // The issue reported before the run started has none
    expect((await admin.get(`/api/lines/${line._id}/issues`)).body.data.issues.find(i => i.description === 'Belt slip').run).toBeNull();
  });

  test('a new coil or lot is noted on the open run', async () => {
    const noted = await admin.post(`/api/runs/${first._id}/lots`).send({ note: 'Flour lot 4471' });
    expect(noted.status).toBe(200);
    expect((await now()).run.lots.map(l => l.note)).toEqual(['Flour lot 4471']);
    expect((await admin.post(`/api/runs/${first._id}/lots`).send({ note: '' })).status).toBe(400);
    expect((await admin.post(`/api/runs/${first._id}/lots`).send({ note: ['a'] })).status).toBe(400);
  });

  test('the toolings in the line are copied onto the run when they change, never the other way', async () => {
    const die = await createTooling(admin, 'Die R1', [line._id]);
    expect((await admin.post(`/api/tooling/${die._id}/install`).send({ lineId: line._id })).status).toBe(200);
    expect((await now()).run.toolings.map(t => t.name)).toEqual(['Die R1']);
    expect((await admin.post(`/api/tooling/${die._id}/take-out`).send({})).status).toBe(200);
    expect((await now()).run.toolings).toEqual([]);
    await admin.post(`/api/tooling/${die._id}/install`).send({ lineId: line._id });
  });

  test('starting the next run ends the one that is open, at the same instant; there is one open run per line', async () => {
    const second = await start({ productIds: [wafer._id] });
    expect(second.status).toBe(201);
    expect(second.body.data.toolings.map(t => t.name)).toEqual(['Die R1']);
    const ended = await Run.findById(first._id).lean();
    expect(ended.state).toBe('ended');
    expect(new Date(ended.endedAt).getTime()).toBe(new Date(second.body.data.startedAt).getTime());
    expect(await Run.countDocuments({ line: line._id, state: 'open' })).toBe(1);
    const state = await now();
    expect(state.run.products[0].name).toBe('Wafer');
    expect(state.past.map(r => r.number)).toEqual(['WO-881']);
    // A lot is not noted on a run that has ended
    expect((await admin.post(`/api/runs/${first._id}/lots`).send({ note: 'late' })).status).toBe(409);
  });

  test('what is next can be planned, replaced, dropped, and started when its time comes', async () => {
    const planned = await start({ productIds: [cookie._id], number: 'WO-882', planned: true });
    expect(planned.status).toBe(201);
    expect(planned.body.data.state).toBe('next');
    expect((await now()).next.number).toBe('WO-882');
    expect((await board()).find(l => l.name === 'Line Run').nextRun.number).toBe('WO-882');
    // Planning again replaces it: a line has one "next"
    const again = await start({ number: 'WO-883', planned: true });
    expect(await Run.countDocuments({ line: line._id, state: 'next' })).toBe(1);
    expect((await admin.delete(`/api/runs/${first._id}`)).status).toBe(409);
    const begun = await admin.post(`/api/runs/${again.body.data._id}/start`);
    expect(begun.status).toBe(200);
    const state = await now();
    expect([state.run.number, state.next]).toEqual(['WO-883', null]);
    expect(await Run.countDocuments({ line: line._id, state: 'open' })).toBe(1);
    const dropped = await start({ number: 'WO-884', planned: true });
    expect((await admin.delete(`/api/runs/${dropped.body.data._id}`)).status).toBe(200);
    expect((await now()).next).toBeNull();
  });

  test('ending a run leaves the line making nothing', async () => {
    const open = (await now()).run;
    expect((await admin.post(`/api/runs/${open._id}/end`)).status).toBe(200);
    expect((await now()).run).toBeNull();
    expect((await admin.post(`/api/runs/${open._id}/end`)).status).toBe(409);
    expect((await board()).find(l => l.name === 'Line Run').run).toBeNull();
  });

  test('a run is corrected with a reason, and what it said before is kept', async () => {
    expect((await admin.put(`/api/runs/${first._id}`).send({ number: 'WO-0881' })).status).toBe(400);
    const corrected = await admin.put(`/api/runs/${first._id}`).send({ number: 'WO-0881', productIds: [wafer._id], reason: 'Wrong work order typed' });
    expect(corrected.status).toBe(200);
    expect(corrected.body.data).toMatchObject({ number: 'WO-0881', products: [{ name: 'Wafer' }] });
    expect(corrected.body.data.corrections).toHaveLength(1);
    expect(corrected.body.data.corrections[0]).toMatchObject({ reason: 'Wrong work order typed', before: { number: 'WO-881', products: [{ name: 'Oat Cookie', revision: 'B' }] } });
    // Its issue still points at it: it says the corrected thing now
    const listed = (await admin.get(`/api/lines/${line._id}/issues`)).body.data.issues.find(i => i.description === 'Product jam');
    expect(listed.run).toMatchObject({ number: 'WO-0881', products: [{ name: 'Wafer' }] });
  });

  test('a run whose times are corrected takes the issues of its new span with it, and cannot reach into another run', async () => {
    const early = (await Issue.findOne({ line: line._id, description: 'Belt slip' }).lean());
    expect(early.run).toBeNull();
    const earlier = new Date(new Date(early.createdAt).getTime() - 60000).toISOString();
    const moved = await admin.put(`/api/runs/${first._id}`).send({ startedAt: earlier, reason: 'It started before the first report' });
    expect(moved.status).toBe(200);
    expect(String((await Issue.findById(early._id).lean()).run)).toBe(String(first._id));
    // Back again: the issue is outside the span and loses the stamp
    const original = moved.body.data.corrections[1].before.startedAt;
    expect((await admin.put(`/api/runs/${first._id}`).send({ startedAt: original, reason: 'Put back' })).status).toBe(200);
    expect((await Issue.findById(early._id).lean()).run).toBeNull();
    const later = await Run.findOne({ line: line._id, state: 'ended', number: '' }).lean();
    const into = await admin.put(`/api/runs/${first._id}`).send({ endedAt: new Date(new Date(later.endedAt).getTime() - 1).toISOString(), reason: 'Too long' });
    expect(into.status).toBe(409);
    expect(JSON.stringify(into.body)).toContain('RUN_OVERLAPS');
    expect((await admin.put(`/api/runs/${first._id}`).send({ startedAt: new Date(Date.now() + 3600000).toISOString(), reason: 'x' })).status).toBe(400);
  });

  test('nothing runs on a retired line, and a retired product is not started', async () => {
    const gone = await createLine(admin, 'Line Gone');
    await admin.post(`/api/lines/${gone._id}/retire`);
    expect((await admin.post('/api/runs').send({ lineId: gone._id, number: 'X1' })).status).toBe(409);
    const old = await createProduct(admin, 'Old Cookie', [], [line._id]);
    await admin.post(`/api/products/${old._id}/retire`);
    expect((await start({ productIds: [old._id] })).status).toBe(400);
  });

  test('anyone who sees the lines sees what they make; starting and ending needs its own permission', async () => {
    const viewer = await createAgentWithPermissions(app, ['VIEW_LINES'], { email: 'viewer@runs.test' });
    expect((await viewer.get(`/api/runs/line/${line._id}`)).status).toBe(200);
    expect((await start({ number: 'NO' }, viewer)).status).toBe(403);
    const operator = await createAgentWithPermissions(app, ['VIEW_LINES', 'MANAGE_RUNS'], { email: 'operator@runs.test' });
    const made = await start({ number: 'WO-900' }, operator);
    expect(made.status).toBe(201);
    expect((await operator.post(`/api/runs/${made.body.data._id}/end`)).status).toBe(200);
    expect((await request(app).get(`/api/runs/line/${line._id}`)).status).toBe(401);
    // The starter roles that get it when a plant is set up: every one that runs a line or
    // fixes one ("run the line" comes before "fix" in the permission levels)
    const { starterPermissions } = require('../modules');
    expect(['plant_manager', 'supervisor', 'operator', 'technician', 'quality_tech'].map(role => starterPermissions(role).includes('MANAGE_RUNS')))
      .toEqual([true, true, true, true, true]);
  });
});

// A trial run: a run marked as one. It puts the open run on hold, its
// issues are counted apart from the line's, and a product that is still being introduced
// runs only as one.
describe('a trial run', () => {
  let trialLine;
  let bar;
  let mini;
  const on = body => admin.post('/api/runs').send({ lineId: trialLine._id, ...body });
  const state = async () => (await admin.get(`/api/runs/line/${trialLine._id}`)).body.data;
  const counts = async (query = '') => (await admin.get(`/api/analytics/issues?lineId=${trialLine._id}${query}`)).body.data.summary;
  const stored = async res => Issue.findById(issueId(res)).lean();
  const offered = async () => (await admin.get(`/api/lines/${trialLine._id}/tooling-with-products`)).body.data.products;

  beforeAll(async () => {
    trialLine = await createLine(admin, 'Line Trial');
    bar = await createProduct(admin, 'Oat Bar', [], [trialLine._id]);
    mini = await createProduct(admin, 'Oat Bar Mini', [], [trialLine._id]);
    const introducing = (await admin.get('/api/products/stages')).body.data.stages.find(stage => stage.kind === 'introducing');
    const staged = await admin.put(`/api/products/${mini._id}`).send({ productName: 'Oat Bar Mini', associatedLines: [trialLine._id], stage: introducing._id });
    expect(staged.status).toBe(200);
  });

  test('puts the open run on hold, and that run carries on when the trial ends', async () => {
    const normal = (await on({ productIds: [bar._id], number: 'WO-1' })).body.data;
    const trial = await on({ number: 'TRY-1', trial: true });
    expect(trial.status).toBe(201);
    expect(trial.body.data).toMatchObject({ state: 'open', trial: true });
    let now = await state();
    expect(now.run).toMatchObject({ number: 'TRY-1', trial: true });
    expect(now.held).toMatchObject({ _id: normal._id, number: 'WO-1', state: 'held' });
    expect(now.held.heldAt).toBeTruthy();
    expect((await board()).find(l => l.name === 'Line Trial').run).toMatchObject({ number: 'TRY-1', trial: true });
    // Another trial ends the first; the run on hold stays on hold
    const second = (await on({ number: 'TRY-2', trial: true })).body.data;
    now = await state();
    expect([now.run.number, now.held.number, now.past[0].number]).toEqual(['TRY-2', 'WO-1', 'TRY-1']);
    // The trial ends: the run it held is open again
    expect((await admin.post(`/api/runs/${second._id}/end`)).status).toBe(200);
    now = await state();
    expect(now.run).toMatchObject({ _id: normal._id, number: 'WO-1', state: 'open', heldAt: null });
    expect(now.held).toBeNull();
  });

  test('its issues are counted apart from the line\'s, and can be looked at alone', async () => {
    const before = await counts();
    const inRun = await reportIssue(admin, trialLine._id, { description: 'Seal weak' });
    const trial = (await on({ number: 'TRY-3', trial: true })).body.data;
    const inTrial = await reportIssue(admin, trialLine._id, { description: 'Seal open' });
    expect(await stored(inTrial)).toMatchObject({ trial: true });
    expect(String((await stored(inTrial)).run)).toBe(trial._id);
    expect((await stored(inRun)).trial).toBe(false);
    // The line's numbers leave the trial's issue out and say how many they left out
    const after = await counts();
    expect([after.issues, after.trialIssues]).toEqual([before.issues + 1, before.trialIssues + 1]);
    const alone = await counts('&runs=trial');
    expect([alone.issues, alone.trialIssues]).toEqual([after.trialIssues, after.trialIssues]);
    const bars = async (query = '') => (await admin.get(`/api/analytics/issues?lineId=${trialLine._id}${query}`)).body.data.byProblem.map(b => b.label);
    expect(await bars()).toEqual(['Seal weak']);
    expect(await bars('&runs=trial')).toEqual(['Seal open']);
    expect((await admin.get(`/api/analytics/issues?runs=every`)).status).toBe(400);
    // The issue itself says what it was reported in, for the line's window
    const listed = (await admin.get(`/api/lines/${trialLine._id}/issues`)).body.data.issues.find(issue => issue._id === issueId(inTrial));
    expect(listed.run).toMatchObject({ number: 'TRY-3', trial: true });
    expect((await admin.post(`/api/runs/${trial._id}/end`)).status).toBe(200);
  });

  test('when something else is started in its place, the run on hold ended when it was put on hold', async () => {
    await on({ number: 'TRY-4', trial: true });
    const { heldAt } = (await state()).held;
    expect((await on({ number: 'WO-2' })).status).toBe(201);
    const now = await state();
    expect([now.run.number, now.held]).toEqual(['WO-2', null]);
    const first = now.past.find(run => run.number === 'WO-1');
    expect(first).toMatchObject({ state: 'ended', endedAt: heldAt, heldAt: null });
    expect(now.past.find(run => run.number === 'TRY-4').state).toBe('ended');
  });

  test('a product that is still being introduced runs only as a trial run', async () => {
    const refused = await on({ productIds: [mini._id] });
    expect(refused.status).toBe(409);
    expect(refused.body.details.reason).toBe('RUN_NEEDS_TRIAL');
    expect((await on({ productIds: [mini._id], planned: true })).status).toBe(409);
    // A report can name the line's released products, and whatever its open run is making
    expect((await offered()).map(p => [p.productName, p.beingIntroduced, p.running])).toEqual([['Oat Bar', false, false], ['Oat Bar Mini', true, false]]);
    const planned = await on({ productIds: [mini._id], trial: true, planned: true });
    expect(planned.body.data).toMatchObject({ state: 'next', trial: true });
    const trial = await admin.post(`/api/runs/${planned.body.data._id}/start`);
    expect(trial.status).toBe(200);
    expect((await state()).held.number).toBe('WO-2');
    expect((await offered()).find(p => p.productName === 'Oat Bar Mini')).toMatchObject({ beingIntroduced: true, running: true });
    await admin.post(`/api/runs/${trial.body.data._id}/end`);
    // Corrected afterwards, a run that was not a trial cannot name it either
    const open = (await state()).run;
    expect(open.number).toBe('WO-2');
    const named = await admin.put(`/api/runs/${open._id}`).send({ productIds: [mini._id], reason: 'It was the mini' });
    expect(named.body.details.reason).toBe('RUN_NEEDS_TRIAL');
  });

  test('whether an ended run was a trial can be corrected, and its issues move with it', async () => {
    const open = (await state()).run;
    const early = await admin.put(`/api/runs/${open._id}`).send({ trial: true, reason: 'It was a trial' });
    expect(early.status).toBe(409);
    expect(early.body.details.reason).toBe('RUN_STILL_OPEN');
    await admin.post(`/api/runs/${open._id}/end`);
    // A trial with nothing on hold, and an issue reported in it
    const trial = (await on({ number: 'TRY-5', trial: true })).body.data;
    const report = await reportIssue(admin, trialLine._id, { description: 'Label skew' });
    await admin.post(`/api/runs/${trial._id}/end`);
    const before = await counts();
    const corrected = await admin.put(`/api/runs/${trial._id}`).send({ trial: false, reason: 'It was the real order' });
    expect(corrected.status).toBe(200);
    expect(corrected.body.data.corrections[0].before.trial).toBe(true);
    expect((await stored(report)).trial).toBe(false);
    const after = await counts();
    expect([after.issues, after.trialIssues]).toEqual([before.issues + 1, before.trialIssues - 1]);
    // And back
    expect((await admin.put(`/api/runs/${trial._id}`).send({ trial: true, reason: 'No: a trial' })).status).toBe(200);
    expect((await stored(report)).trial).toBe(true);
    // A trial that sat inside the run it held cannot become a run of its own: it would overlap it
    const inside = await Run.findOne({ line: trialLine._id, number: 'TRY-3' }).lean();
    const overlap = await admin.put(`/api/runs/${inside._id}`).send({ trial: false, reason: 'Not a trial' });
    expect(overlap.body.details.reason).toBe('RUN_OVERLAPS');
  });
});

// May a line run before its first piece is accepted? The plant decides:
// a rule, off by default, that asks whoever starts a run while one waits on the line why.
describe('a run before the first piece is accepted', () => {
  let fpLine;
  let check;
  const rule = on => admin.put('/api/plant-settings/rules').send({ rules: { firstPieceReason: on } });
  const startOn = body => admin.post('/api/runs').send({ lineId: fpLine._id, ...body });
  const lineNow = async () => (await admin.get(`/api/runs/line/${fpLine._id}`)).body.data;

  beforeAll(async () => {
    fpLine = await createLine(admin, 'Line First Piece');
    const plan = (await admin.post('/api/checks/plans').send({ name: 'First piece', kind: 'inspection', place: String(fpLine._id), fields: [{ name: 'Piece good', type: 'pass_fail', required: true }], firstPiece: true })).body.data;
    check = (await admin.post(`/api/checks/plans/${plan._id}/start`).send({})).body.data;
  });

  test('with the rule off (as a plant starts), a run starts as before', async () => {
    expect((await lineNow()).firstPiece).toBeNull();
    const run = (await startOn({ number: 'FP-1' })).body.data;
    expect(run.beforeFirstPiece).toBeUndefined();
    await admin.post(`/api/runs/${run._id}/end`);
  });

  test('with it on, starting one asks why, and the reason is kept on the run', async () => {
    expect((await rule(true)).status).toBe(200);
    expect((await lineNow()).firstPiece).toMatchObject({ name: 'First piece' });
    const refused = await startOn({ number: 'FP-2' });
    expect([refused.status, refused.body.details?.reason]).toEqual([409, 'FIRST_PIECE_OPEN']);
    expect((await startOn({ number: 'FP-2', firstPieceReason: '   ' })).status).toBe(409);
    const run = (await startOn({ number: 'FP-2', firstPieceReason: 'Customer order ships at noon' })).body.data;
    expect(run.beforeFirstPiece).toMatchObject({ name: 'First piece', reason: 'Customer order ships at noon' });
    expect(String(run.beforeFirstPiece.check)).toBe(String(check._id));
    await admin.post(`/api/runs/${run._id}/end`);
    // A planned run is asked the same as it starts; planning one is not
    const next = (await startOn({ number: 'FP-3', planned: true })).body.data;
    expect((await admin.post(`/api/runs/${next._id}/start`).send({})).body.details?.reason).toBe('FIRST_PIECE_OPEN');
    const started = await admin.post(`/api/runs/${next._id}/start`).send({ firstPieceReason: 'Sorting at the end of the line' });
    expect(started.body.data.beforeFirstPiece.reason).toBe('Sorting at the end of the line');
    await admin.post(`/api/runs/${next._id}/end`);
  });

  test('another line is not asked, nor this one once its first piece is accepted', async () => {
    expect((await admin.post('/api/runs').send({ lineId: other._id, number: 'Q-1' })).status).toBe(201);
    expect((await admin.post(`/api/checks/${check._id}/finish`).send({ answers: { piece_good: 'pass' } })).status).toBe(200);
    expect((await lineNow()).firstPiece).toBeNull();
    expect((await startOn({ number: 'FP-4' })).status).toBe(201);
    await rule(false);
  });
});
