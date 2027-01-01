// tests/leave.test.js
// HR and leave: leave types are the plant's list with what each is; every change to
// a balance is a ledger line and the balance is their sum; opening balances come from a file
// (checked first, never twice); a correction by hand needs one of the plant's reasons; a
// person sees their own leave, and others' only with the permission.

const mongoose = require('mongoose');
const { startTestApp, stopTestApp, createAdminAgent, createAgentWithPermissions } = require('./helpers/testApp');

let app;
let admin;
let worker;
let other;
let workerId;
const data = res => res.body.data;

beforeAll(async () => {
  app = await startTestApp();
  admin = await createAdminAgent(app);
  await admin.put('/api/plant-settings/modules').send({ modules: { hr: true } });
  worker = await createAgentWithPermissions(app, ['VIEW_LINES'], { email: 'leave.worker@test.local', roleKey: 'leave_worker' });
  other = await createAgentWithPermissions(app, ['VIEW_LINES'], { email: 'leave.other@test.local', roleKey: 'leave_other' });
  workerId = String((await mongoose.model('User').findOne({ email: 'leave.worker@test.local' }).lean())._id);
});
afterAll(stopTestApp);

test('leave types are the plant\'s list, each saying what it is', async () => {
  const types = data(await admin.get('/api/lists')).lists.find(one => one.key === 'leave_types');
  expect(types.entries.map(entry => entry.key)).toEqual(['vacation', 'sick', 'personal', 'unpaid']);
  expect(types.entries[0].extra).toEqual({ paid: true, balance: true, limit: null, approval: true, smallest: 'half_shift', payCode: 'VAC', supervisorSees: 'type' });
  const id = types.entries[0]._id;
  expect((await admin.put(`/api/lists/leave_types/entries/${id}`).send({ extra: { smallest: 'a week' } })).status).toBe(400);
  expect((await admin.put(`/api/lists/leave_types/entries/${id}`).send({ extra: { limit: { per: 'year', hours: -4 } } })).status).toBe(400);
  const changed = data(await admin.put(`/api/lists/leave_types/entries/${id}`).send({ extra: { limit: { per: 'year', hours: 120 } } }));
  expect(changed.extra).toMatchObject({ limit: { per: 'year', hours: 120 }, payCode: 'VAC', smallest: 'half_shift' });
});

test('opening balances come from a file, checked first, and never twice', async () => {
  const rows = [
    { person: 'leave.worker@test.local', type: 'vacation', hours: 80 },
    { person: 'leave.worker@test.local', type: 'sick', hours: 24 },
    { person: 'nobody@test.local', type: 'vacation', hours: 8 },
    { person: 'leave.worker@test.local', type: 'unpaid', hours: 8 }
  ];
  expect((await worker.post('/api/hr/openings').send({ rows })).status).toBe(403);
  const checked = data(await admin.post('/api/hr/openings').send({ rows, check: true }));
  expect(checked.written).toBe(0);
  expect(checked.rows.map(row => row.problem)).toEqual([null, null, 'No such person', 'Not a leave type kept against a balance']);
  expect(data(await admin.post('/api/hr/openings').send({ rows })).written).toBe(2);
  expect(data(await admin.post('/api/hr/openings').send({ rows: rows.slice(0, 1) })).rows[0].problem).toBe('Has an opening balance already');
});

test('the balance is the sum of the ledger, and a correction needs one of the plant\'s reasons', async () => {
  expect((await admin.post(`/api/hr/people/${workerId}/corrections`).send({ type: 'vacation', hours: 4 })).status).toBe(400);
  expect((await admin.post(`/api/hr/people/${workerId}/corrections`).send({ type: 'vacation', hours: 0, reason: 'overtime' })).status).toBe(400);
  expect((await admin.post(`/api/hr/people/${workerId}/corrections`).send({ type: 'vacation', hours: 4, reason: 'overtime', note: 'Saturday cover' })).status).toBe(201);
  const mine = data(await worker.get('/api/hr/me'));
  expect(mine.balances.find(one => one.type === 'vacation').minutes).toBe(84 * 60);
  expect(mine.balances.find(one => one.type === 'sick').minutes).toBe(24 * 60);
  expect(mine.balances.map(one => one.type)).not.toContain('unpaid');
  expect(mine.ledger.map(line => line.kind)).toEqual(expect.arrayContaining(['opening', 'corrected']));
  expect(mine.ledger.find(line => line.kind === 'corrected')).toMatchObject({ reason: 'overtime', note: 'Saturday cover', minutes: 240 });
});

test('a person sees their own leave, and another\'s only with the permission; a group is set by whoever manages leave', async () => {
  expect((await other.get(`/api/hr/people/${workerId}`)).status).toBe(403);
  expect((await worker.get(`/api/hr/people/${workerId}`)).status).toBe(200);
  const viewer = await createAgentWithPermissions(app, ['VIEW_LEAVE_BALANCES'], { email: 'leave.viewer@test.local', roleKey: 'leave_viewer' });
  expect((await viewer.get(`/api/hr/people/${workerId}`)).status).toBe(200);
  expect((await admin.put(`/api/hr/people/${workerId}/group`).send({ group: 'shift_workers' })).status).toBe(400);
  expect(data(await admin.put(`/api/hr/people/${workerId}/group`).send({ group: 'hourly' }))).toMatchObject({ hrGroup: 'hourly' });
  expect(data(await viewer.get(`/api/hr/people/${workerId}`)).person.hrGroup).toBe('hourly');
});

test('HR is off by default, and its addresses are refused while it is off', async () => {
  await admin.put('/api/plant-settings/modules').send({ modules: { hr: false } });
  const refused = await worker.get('/api/hr/me');
  expect([refused.status, refused.body.code]).toEqual([403, 'MODULE_DISABLED']);
  await admin.put('/api/plant-settings/modules').send({ modules: { hr: true } });
});
