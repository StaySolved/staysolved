// tests/board.test.js
// What the board is told about each line (GET /api/dashboard/lines), as one issue
// moves from reported to someone on it, set aside for a long-term fix, and fixed.

const request = require('supertest');
const { startTestApp, stopTestApp, createAdminAgent, createAgentWithPermissions } = require('./helpers/testApp');
const { createLine, createTooling, reportIssue, createResolutionOptions } = require('./helpers/fixtures');

let app;
let admin;
let line;
let other;
let options;

beforeAll(async () => {
  app = await startTestApp();
  admin = await createAdminAgent(app);
  line = await createLine(admin, 'Line Board');
  other = await createLine(admin, 'Line Quiet');
  options = await createResolutionOptions(admin);
});

afterAll(stopTestApp);

const board = async (agent = admin, query = {}) => (await agent.get('/api/dashboard/lines').query(query)).body.data;
const card = async (which = line) => (await board()).lines.find(m => String(m._id) === String(which._id));
const counts = c => [c.openIssuesCount, c.inProgressIssuesCount, c.longTermIssuesCount];

describe('the board', () => {
  test('a line with nothing on it has no counts and empty lists', async () => {
    const data = await board();
    expect(data.metadata.totalLines).toBe(2);
    const quiet = data.lines.find(m => m.name === 'Line Quiet');
    expect(counts(quiet)).toEqual([0, 0, 0]);
    expect(quiet).toMatchObject({ openIssues: [], inProgressIssues: [], longTermIssues: [], temporaryFixCount: 0, activeChangeover: null });
    // A line keeps nothing about itself: no status, no sheet, no help request
    expect(quiet.currentState).toBeUndefined();
  });

  // The board read this from a field nothing set, so it never showed
  test('a changeover in progress shows on its line, with what it goes to, to everyone who sees the board', async () => {
    const die = await createTooling(admin, 'Die Board', [other._id]);
    const scheduled = await admin.post('/api/changeovers').send({ lineId: other._id, toToolingIds: [die._id], scheduledStart: new Date(Date.now() + 60000).toISOString() });
    const id = scheduled.body.data.changeover.changeoverId;
    // Scheduled only: nothing on the board yet
    expect((await card(other)).activeChangeover).toBeNull();
    expect((await admin.post(`/api/changeovers/${id}/start`).send({})).status).toBe(200);
    expect((await card(other)).activeChangeover).toMatchObject({ changeoverId: id, toTooling: 'Die Board', toToolings: [{ name: 'Die Board' }], kind: { name: 'Changeover' } });
    expect((await card()).activeChangeover).toBeNull();
    // Anyone who sees the board is told: without it the line reads as making nothing, with no reason
    const viewer = await createAgentWithPermissions(app, ['VIEW_LINES'], { email: 'board-viewer@board.test' });
    expect((await board(viewer)).lines.find(m => m.name === 'Line Quiet').activeChangeover).toMatchObject({ changeoverId: id, toTooling: 'Die Board' });
    // The line's own window is told too
    expect((await viewer.get(`/api/runs/line/${other._id}`)).body.data.changeover).toMatchObject({ changeoverId: id, kind: { name: 'Changeover' } });
    // Not while the plant has changeovers switched off
    await admin.put('/api/plant-settings/modules').send({ modules: { changeovers: false } });
    expect((await card(other)).activeChangeover).toBeNull();
    expect((await admin.get(`/api/runs/line/${other._id}`)).body.data.changeover).toBeNull();
    await admin.put('/api/plant-settings/modules').send({ modules: { changeovers: true } });
    // Completed: it is gone from the board, and the tooling is in the line
    const done = await admin.post(`/api/changeovers/${id}/complete`).send({ signature_password: 'Test-Pass-123!', signature_reason: 'Test' });
    expect(done.status).toBe(200);
    const after = await card(other);
    expect(after.activeChangeover).toBeNull();
    expect(after.installedToolings.map(tooling => tooling.name)).toEqual(['Die Board']);
  });

  test('a reported problem shows as open, newest first, with who reported it', async () => {
    // A test person is named after their role
    const operator = await createAgentWithPermissions(app, ['VIEW_LINES'], { email: 'operator@board.test', roleKey: 'board_operator' });
    await reportIssue(operator, line._id, { description: 'Belt slip', additionalComments: 'Slipping under load' });
    await reportIssue(admin, line._id, { description: 'Guard loose' });

    const now = await card();
    expect(counts(now)).toEqual([2, 0, 0]);
    expect(now.openIssues.map(i => i.description)).toEqual(['Guard loose', 'Belt slip']);
    expect(now.openIssues[1]).toMatchObject({ additionalComments: 'Slipping under load', status: 'open', createdBy: { name: 'board_operator' } });
    expect(new Date(now.openIssues[1].createdAt).getTime()).toBeLessThanOrEqual(Date.now());
    // The other line is untouched
    expect(counts(await card(other))).toEqual([0, 0, 0]);
  });

  test('"I\'m on it" moves it to in progress; waiting for parts is said on it', async () => {
    const slip = (await card()).openIssues.find(i => i.description === 'Belt slip');
    const base = `/api/lines/${line._id}/issues/${slip._id}`;
    expect((await admin.put(base).send({ status: 'in_progress' })).status).toBe(200);

    let now = await card();
    expect(counts(now)).toEqual([1, 1, 0]);
    expect(now.inProgressIssues).toHaveLength(1);
    expect(now.inProgressIssues[0]).toMatchObject({ description: 'Belt slip', status: 'in_progress', waitingForParts: false });
    expect(new Date(now.inProgressIssues[0].inProgressAt).getTime()).toBeGreaterThanOrEqual(new Date(slip.createdAt).getTime());

    expect((await admin.post(`${base}/waiting-for-parts`).send({ note: 'Drive belt' })).status).toBe(200);
    now = await card();
    expect(now.inProgressIssues[0].waitingForParts).toBe(true);
    expect(counts(now)).toEqual([1, 1, 0]);
  });

  test('set aside for a long-term fix, it shows with its plan and target day, and the wait is over', async () => {
    const reason = await admin.post('/api/long-term-reasons').send({ key: 'needs_shutdown', label: 'Needs a shutdown' });
    expect(reason.status).toBeLessThan(300);
    const reasonId = (reason.body.data.reason || reason.body.data)._id;
    const slip = (await card()).inProgressIssues[0];
    const deferred = await admin.post(`/api/lines/${line._id}/issues/${slip._id}/defer`)
      .send({ reason: reasonId, plannedAction: 'Replace the drive belt at the next shutdown', targetDate: '2099-01-01' });
    expect(deferred.status).toBe(200);

    const now = await card();
    expect(counts(now)).toEqual([1, 0, 1]);
    expect(now.inProgressIssues).toEqual([]);
    expect(now.longTermIssues[0]).toMatchObject({
      description: 'Belt slip', status: 'long_term_action', deferral: { action: { what: 'Replace the drive belt at the next shutdown', due: { date: '2099-01-01' }, state: 'open' } }
    });
    const Issue = require('../models/Issue');
    expect((await Issue.findById(slip._id).lean()).partsWait).toMatchObject({ isWaiting: false });
  });

  test('a fixed issue leaves the board; a temporary fix stays as a count', async () => {
    const loose = (await card()).openIssues[0];
    const fix = { rootCause: options.rootCause, actionsTaken: [options.actionTaken], additionalComments: 'Tightened the guard for now' };
    const resolved = await admin.put(`/api/lines/${line._id}/issues/${loose._id}`)
      .send({ status: 'resolved', resolution: { ...fix, isTemporary: true, temporaryNeeds: 'New hinge' } });
    expect(resolved.status).toBe(200);

    let now = await card();
    expect(counts(now)).toEqual([0, 0, 1]);
    expect(now.openIssues).toEqual([]);
    expect(now.temporaryFixCount).toBe(1);

    expect((await admin.post(`/api/lines/${line._id}/issues/${loose._id}/made-permanent`)).status).toBe(200);
    now = await card();
    expect(now.temporaryFixCount).toBe(0);
  });

  test('the wall display gets the same lines and counts', async () => {
    const [normal, wall] = [await board(), await board(admin, { displayMode: 'wall' })];
    expect(wall.lines.map(m => [m.name, ...counts(m)])).toEqual(normal.lines.map(m => [m.name, ...counts(m)]));
  });

  test('only someone who can see the lines reads it', async () => {
    expect((await request(app).get('/api/dashboard/lines')).status).toBe(401);
    const visitor = await createAgentWithPermissions(app, ['VIEW_KAIZEN'], { email: 'visitor@board.test' });
    expect((await visitor.get('/api/dashboard/lines')).status).toBe(403);
    const viewer = await createAgentWithPermissions(app, ['VIEW_LINES'], { email: 'viewer@board.test' });
    const seen = await viewer.get('/api/dashboard/lines');
    expect(seen.status).toBe(200);
    // Without changeover rights the answer carries no changeover
    seen.body.data.lines.forEach(m => expect(m.activeChangeover).toBeNull());
  });
  // The plant's order of its lines is a number on each line. It was a separate set of
  // ranking records, kept beside the lines.
  describe('the plant\'s own order of its lines', () => {
    const setOrder = (order, agent = admin) => agent.put('/api/lines/order').send({ order });
    const rank = async which => (await card(which)).adminRank;

    test('a line has no place until the plant gives it one; then the board carries it', async () => {
      expect([await rank(line), await rank(other)]).toEqual([null, null]);
      const saved = await setOrder([{ lineId: line._id, position: 2 }, { lineId: other._id, position: 1 }]);
      expect(saved.status).toBe(200);
      expect([await rank(line), await rank(other)]).toEqual([2, 1]);
      // The list of lines says the same, and it is the node's own number in the tree
      const listed = (await admin.get('/api/lines')).body.data.lines;
      expect(listed.find(m => m._id === String(other._id)).adminRank).toBe(1);
      expect((await require('../models/Asset').findById(other._id).lean()).order).toBe(1);
      // A line that is not listed keeps its place
      expect((await setOrder([{ lineId: line._id, position: 3 }])).status).toBe(200);
      expect([await rank(line), await rank(other)]).toEqual([3, 1]);
    });

    test('it refuses a line twice, a place twice, a line that is not there, and someone who cannot manage lines', async () => {
      expect((await setOrder([{ lineId: line._id, position: 1 }, { lineId: line._id, position: 2 }])).status).toBe(400);
      expect((await setOrder([{ lineId: line._id, position: 1 }, { lineId: other._id, position: 1 }])).status).toBe(400);
      expect((await setOrder([{ lineId: '507f1f77bcf86cd799439011', position: 1 }])).status).toBe(400);
      expect((await setOrder([{ lineId: line._id, position: 0 }])).status).toBe(400);
      expect((await setOrder([])).status).toBe(400);
      const { createAgentWithPermissions } = require('./helpers/testApp');
      const viewer = await createAgentWithPermissions(app, ['VIEW_LINES', 'VIEW_DASHBOARD'], { email: 'viewer@test.local', roleKey: 'board_viewer' });
      expect((await setOrder([{ lineId: line._id, position: 1 }], viewer)).status).toBe(403);
      expect(await rank(line)).toBe(3);
    });
  });

  test('each line says which area it is in, so the board can group by it', async () => {
    const AssetType = require('../models/AssetType');
    const areaType = await AssetType.findOne({ key: 'area' }).lean();
    const made = await admin.post('/api/asset-tree').send({ name: 'Packing', key: 'packing', assetType: String(areaType._id), order: 4 });
    expect(made.status).toBe(201);
    const area = made.body.data.asset || made.body.data;
    const inArea = await admin.post('/api/lines').send({ name: 'Line In Area', parentId: area._id });
    expect(inArea.status).toBe(201);
    const lines = (await board()).lines;
    expect(lines.find(m => m.name === 'Line In Area').area).toMatchObject({ name: 'Packing', order: 4 });
    expect(lines.find(m => m.name === 'Line Quiet').area).toBeNull();
  });
});

describe('the plant\'s lines (GET /api/lines)', () => {
  test('each line says how many of its calls are open, counted by the database; its issues come only when asked for', async () => {
    const before = (await admin.get('/api/lines')).body.data.lines.find(m => m.name === 'Line Quiet').openIssuesCount;
    await reportIssue(admin, other._id, { description: 'Counted once' });
    const lines = (await admin.get('/api/lines')).body.data.lines;
    const quiet = lines.find(m => m.name === 'Line Quiet');
    expect(quiet.openIssuesCount).toBe(before + 1);
    expect(quiet.issues).toBeUndefined();
    const withIssues = (await admin.get('/api/lines').query({ include: 'issues' })).body.data.lines.find(m => m.name === 'Line Quiet');
    expect(withIssues.issues.map(issue => issue.description)).toContain('Counted once');
    expect(withIssues.issues.find(issue => issue.description === 'Counted once').createdBy).toHaveProperty('name');
  });
});
