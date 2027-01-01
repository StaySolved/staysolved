// tests/partsWait.test.js
// A 3-hour fix that was 20 minutes of work and the rest waiting for a bearing looks like a
// slow technician. "Waiting for parts" marks the wait on an issue someone is working on; it
// stays "in progress", the wait is kept with its start and end, and the charts show how
// much of the time to fix was waiting, without taking it out.

const mongoose = require('mongoose');
const { startTestApp, stopTestApp, createAdminAgent, createAgentWithPermissions, starter } = require('./helpers/testApp');
const { createLine, reportIssue, createResolutionOptions } = require('./helpers/fixtures');

let app;
let admin;
let tech;
let line;
let other;
let options;
const MIN = 60 * 1000;

const idOf = res => (res.body.data.issue || res.body.data)._id;
const url = (line, id, action = '') => `/api/lines/${line._id}/issues/${id}${action}`;
const Issue = () => mongoose.model('Issue');

beforeAll(async () => {
  app = await startTestApp();
  admin = await createAdminAgent(app);
  line = await createLine(admin, 'Line Parts');
  other = await createLine(admin, 'Line Elsewhere');
  options = await createResolutionOptions(admin);
  tech = await createAgentWithPermissions(app, starter('technician'), { email: 'parts.tech@test.local', roleKey: 'test_parts_tech' });
});
afterAll(stopTestApp);

describe('waiting for parts', () => {
  let id;

  test('only an issue someone is working on can wait', async () => {
    id = idOf(await reportIssue(admin, line._id, { description: 'Bearing noise' }));
    const tooSoon = await tech.post(url(line, id, '/waiting-for-parts')).send({ note: 'Bearing 6204' });
    expect(tooSoon.status).toBe(409);
    expect(tooSoon.body.details.reason).toBe('NOT_IN_PROGRESS');
  });

  test('it stays in progress, with the part, who and when, and shows on the board and in the list', async () => {
    await tech.put(url(line, id)).send({ status: 'in_progress' });
    const res = await tech.post(url(line, id, '/waiting-for-parts')).send({ note: 'Bearing 6204, on order' });
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('in_progress');
    expect(res.body.data.partsWait).toMatchObject({ isWaiting: true, waits: [{ note: 'Bearing 6204, on order', endedAt: null, startedBy: { name: expect.any(String) } }] });
    expect(res.body.data.workNotes.some(n => n.eventType === 'waiting_parts' && n.messageKey === 'waitingForPartsNote')).toBe(true);

    const board = (await admin.get('/api/dashboard/lines')).body.data.lines.find(m => String(m._id) === String(line._id));
    expect(board.inProgressIssues[0]).toMatchObject({ waitingForParts: true });
    const waiting = (await admin.get('/api/lines/waiting-for-parts')).body.data.waiting;
    expect(waiting).toEqual([expect.objectContaining({ problem: 'Bearing noise', note: 'Bearing 6204, on order', line: expect.objectContaining({ name: 'Line Parts' }) })]);
    expect((await admin.get('/api/lines/waiting-for-parts').query({ lineId: String(other._id) })).body.data.waiting).toHaveLength(0);

    const twice = await tech.post(url(line, id, '/waiting-for-parts')).send({});
    expect(twice.status).toBe(409);
    expect(twice.body.details.reason).toBe('ALREADY_WAITING');
  });

  test('the parts arrive, and it can wait again', async () => {
    const here = await tech.post(url(line, id, '/parts-arrived'));
    expect(here.status).toBe(200);
    expect(here.body.data.partsWait.isWaiting).toBe(false);
    expect(here.body.data.partsWait.waits[0].endedAt).toBeTruthy();
    expect((await tech.post(url(line, id, '/parts-arrived'))).body.details.reason).toBe('NOT_WAITING');

    expect((await tech.post(url(line, id, '/waiting-for-parts')).send({})).status).toBe(200);
    const saved = await Issue().findById(id).lean();
    expect(saved.partsWait.waits).toHaveLength(2);
    expect(saved.workNotes.filter(n => n.eventType === 'waiting_parts').map(n => n.messageKey)).toEqual(['waitingForPartsNote', 'waitingForParts']);
  });

  test('resolving an issue that is waiting ends the wait where it stands', async () => {
    const res = await tech.put(url(line, id)).send({ status: 'resolved', resolution: { rootCause: options.rootCause, actionsTaken: [options.actionTaken] } });
    expect(res.status).toBe(200);
    const saved = await Issue().findById(id).lean();
    expect(saved.partsWait.isWaiting).toBe(false);
    expect(saved.partsWait.waits.every(w => w.endedAt)).toBe(true);
    expect((await admin.get('/api/lines/waiting-for-parts')).body.data.waiting).toHaveLength(0);
  });

  test('the charts say how much was waiting, by line and by problem, and time to fix is still the whole time', async () => {
    // A 3-hour fix: reported and started at 9:00, waited 9:20 to 11:50, fixed at 12:00
    const start = new Date(Date.now() - 6 * 60 * MIN);
    const at = minutes => new Date(start.getTime() + minutes * MIN);
    await Issue().collection.updateOne({ _id: new mongoose.Types.ObjectId(id) }, { $set: {
      createdAt: start, inProgressAt: start, resolvedAt: at(180),
      'partsWait.waits': [
        { kind: 'parts', startedAt: at(20), endedAt: at(50), startedBy: new mongoose.Types.ObjectId() },
        { kind: 'parts', startedAt: at(50), endedAt: at(170), startedBy: new mongoose.Types.ObjectId() }
      ]
    }, $unset: { shiftKey: '', shiftDate: '' } });
    // And one on the other line that never waited
    const plain = idOf(await reportIssue(admin, other._id, { description: 'Label skew' }));
    await admin.put(url(other, plain)).send({ status: 'resolved', resolution: { rootCause: options.rootCause, actionsTaken: [options.actionTaken] } });

    const data = (await admin.get('/api/analytics/issues')).body.data;
    expect(data.partsWait).toMatchObject({ issues: 1, minutes: 150 });
    expect(data.partsWait.byLine).toEqual([expect.objectContaining({ label: 'Line Parts', issues: 1, minutes: 150 })]);
    expect(data.partsWait.byProblem).toEqual([expect.objectContaining({ label: 'Bearing noise', issues: 1, minutes: 150 })]);
    // The whole three hours is still the time to fix for that issue
    const bearing = data.byProblem.find(p => p.label === 'Bearing noise');
    expect(bearing.fix.median).toBe(180);
    // Filtered to the line that never waited: nothing
    expect((await admin.get('/api/analytics/issues').query({ lineId: String(other._id) })).body.data.partsWait).toMatchObject({ issues: 0, minutes: 0, byLine: [], byProblem: [] });
  });
});

describe('the kinds of wait', () => {
  test('a wait is for one of the plant\'s kinds, with when it is expected, said on the issue, the board and the list', async () => {
    const id = idOf(await reportIssue(admin, line._id, { description: 'Oven door seal' }));
    await tech.put(url(line, id)).send({ status: 'in_progress' });
    // Not one of the plant's kinds, or a time already past: refused
    expect((await tech.post(url(line, id, '/waiting-for-parts')).send({ kind: 'a_unicorn' })).status).toBe(400);
    expect((await tech.post(url(line, id, '/waiting-for-parts')).send({ kind: 'cooling', expectedAt: new Date(Date.now() - 60 * MIN).toISOString() })).status).toBe(400);
    const expectedAt = new Date(Date.now() + 45 * MIN).toISOString();
    const res = await tech.post(url(line, id, '/waiting-for-parts')).send({ kind: 'cooling', expectedAt, note: 'Oven at 180' });
    expect(res.status).toBe(200);
    expect(res.body.data.partsWait.waits[0]).toMatchObject({ kind: 'cooling', note: 'Oven at 180', expectedAt });
    expect(res.body.data.workNotes.find(n => n.eventType === 'waiting_parts')).toMatchObject({ messageKey: 'waitingForNote', params: { kind: 'Cooling down', note: 'Oven at 180' } });
    const listed = (await admin.get('/api/lines/waiting-for-parts').query({ lineId: String(line._id) })).body.data.waiting.find(w => String(w._id) === String(id));
    expect(listed).toMatchObject({ kind: 'cooling', expectedAt, note: 'Oven at 180' });
    const board = (await admin.get('/api/dashboard/lines')).body.data;
    const card = (board.lines || board).find(l => String(l._id) === String(line._id));
    expect(card.inProgressIssues.find(i => String(i._id) === String(id))).toMatchObject({ waitingForParts: true, waitKind: 'cooling', waitExpectedAt: expectedAt });
    // Over: said as "the wait is over", not "parts are here"
    const over = await tech.post(url(line, id, '/parts-arrived'));
    expect(over.body.data.workNotes.some(n => n.messageKey === 'waitOver')).toBe(true);
  });

  test('a kind the plant switched off is no longer offered, and a wait of it stays named', async () => {
    const listService = require('../services/listService');
    const entry = (await listService.entries('wait_kinds')).find(one => one.key === 'service_engineer');
    await listService.change('wait_kinds', entry._id, { isActive: false }, { id: null, hasPermission: () => true }).catch(() => null);
    const id = idOf(await reportIssue(admin, line._id, { description: 'Robot fault' }));
    await tech.put(url(line, id)).send({ status: 'in_progress' });
    expect((await tech.post(url(line, id, '/waiting-for-parts')).send({ kind: 'service_engineer' })).status).toBe(400);
    // Without a kind it is parts, as before
    expect((await tech.post(url(line, id, '/waiting-for-parts')).send({})).body.data.partsWait.waits[0].kind).toBe('parts');
  });

  test('Issue Analytics splits the waiting by kind', async () => {
    const data = (await admin.get('/api/analytics/issues')).body.data;
    expect(data.partsWait.byKind.map(one => one.key).sort()).toEqual(expect.arrayContaining(['cooling', 'parts']));
  });
});

