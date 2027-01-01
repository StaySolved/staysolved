// tests/leaveRequests.test.js
// HR and leave: time off is counted in the hours the person was due; a part day in
// the type's smallest piece; seen before asking; answered by someone in the line above, and
// nobody else; the plant's rules (notice, days nobody may take, how many may be off, a second
// approval); taken lines on approval, returned lines when it is called off; the person told.

const mongoose = require('mongoose');
const { startTestApp, stopTestApp, createAdminAgent, createAgentWithPermissions } = require('./helpers/testApp');

let app;
let admin;
const agents = {};
const people = {};
let workday;
let nextWorkday;
const data = res => res.body.data;
const rules = sent => admin.put('/api/plant-settings/rules').send({ rules: sent });
const User = () => mongoose.model('User');
// What is left once all of it is counted, booked days ahead included
const balance = async () => (await mongoose.model('LeaveLine').aggregate([{ $match: { person: people.worker._id, type: 'vacation' } }, { $group: { _id: null, minutes: { $sum: '$minutes' } } }]))[0]?.minutes || 0;

beforeAll(async () => {
  app = await startTestApp();
  admin = await createAdminAgent(app);
  await admin.put('/api/plant-settings/modules').send({ modules: { hr: true } });
  const saved = await admin.put('/api/plant-settings/plant').send({ plantName: 'Leave Plant', timezone: 'America/Chicago', shifts: [{ key: 'first', name: 'Days', start: '06:00', end: '14:00' }] });
  const days = saved.body.data.settings.shifts[0].key;
  const crew = data(await admin.post('/api/crews').send({ name: 'Day crew', shift: days }));
  for (const key of ['boss', 'manager', 'worker', 'peer']) {
    agents[key] = await createAgentWithPermissions(app, ['VIEW_LINES'], { email: `${key}@leave.local`, roleKey: `leave_${key}` });
    people[key] = await User().findOne({ email: `${key}@leave.local` }).lean();
  }
  await User().updateOne({ _id: people.manager._id }, { reportsTo: people.boss._id });
  await User().updateMany({ _id: { $in: [people.worker._id, people.peer._id] } }, { reportsTo: people.manager._id, crew: crew._id });
  await admin.post('/api/hr/openings').send({ rows: [{ person: 'worker@leave.local', type: 'vacation', hours: 200 }, { person: 'peer@leave.local', type: 'vacation', hours: 200 }, { person: 'worker@leave.local', type: 'sick', hours: 40 }] });
  // Two working days a week or more ahead
  const crewService = require('../services/crewService');
  const ahead = [];
  for (let n = 8; ahead.length < 2 && n < 40; n += 1) {
    const day = new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
    if (await crewService.minutesDue({ crew: crew._id }, day)) ahead.push(day);
  }
  [workday, nextWorkday] = ahead;
});
afterAll(stopTestApp);

test('time off is counted in the hours the person was due, and seen before asking', async () => {
  const seen = data(await agents.worker.post('/api/hr/leave/preview').send({ type: 'vacation', from: workday, to: workday }));
  expect(seen.minutes).toBeGreaterThan(0);
  expect(seen.balanceThen).toBe(seen.balanceNow - seen.minutes);
  // A part day in the type's smallest piece (vacation: half a shift)
  const due = seen.minutes / 60;
  expect((await agents.worker.post('/api/hr/leave/preview').send({ type: 'vacation', from: workday, hours: 1 })).status).toBe(400);
  expect(data(await agents.worker.post('/api/hr/leave/preview').send({ type: 'vacation', from: workday, hours: due / 2 })).minutes).toBe(seen.minutes / 2);
});

test('is answered by someone in the line above, and nobody else; approved, it is taken from the balance', async () => {
  const before = await balance();
  const request = data(await agents.worker.post('/api/hr/leave').send({ type: 'vacation', from: workday, note: 'Dentist' }));
  expect(request).toMatchObject({ state: 'asked' });
  expect(request.approvers.map(String)).toEqual(expect.arrayContaining([String(people.manager._id), String(people.boss._id)]));
  expect((await agents.peer.post(`/api/hr/leave/${request._id}/answer`).send({ said: 'approved' })).status).toBe(403);
  expect((await agents.worker.post(`/api/hr/leave/${request._id}/answer`).send({ said: 'approved' })).status).toBe(403);
  expect(data(await agents.manager.get('/api/hr/leave')).toAnswer.map(one => one._id)).toContain(request._id);
  expect(data(await agents.manager.post(`/api/hr/leave/${request._id}/answer`).send({ said: 'approved' })).state).toBe('approved');
  expect(await balance()).toBe(before - request.minutes);
  // (what they have today leaves out days still to come; what they will have then does not)
  expect(data(await agents.worker.post('/api/hr/leave/preview').send({ type: 'vacation', from: workday })).balanceThen).toBe(before - 2 * request.minutes);
  await new Promise(resolve => setTimeout(resolve, 300));
  expect(await mongoose.model('Notice').findOne({ event: 'leave.answered', title: 'Your time off is approved' }).lean()).not.toBeNull();
  // Called off after approval: back to the approver, and given back when they say so
  expect(data(await agents.worker.post(`/api/hr/leave/${request._id}/cancel`).send({ why: 'Moved the appointment' })).state).toBe('cancel_asked');
  expect(data(await agents.boss.post(`/api/hr/leave/${request._id}/answer`).send({ said: 'approved' })).state).toBe('cancelled');
  expect(await balance()).toBe(before);
});

test('a refusal says why; a type that needs no approving is approved at once', async () => {
  const request = data(await agents.worker.post('/api/hr/leave').send({ type: 'vacation', from: workday }));
  expect((await agents.manager.post(`/api/hr/leave/${request._id}/answer`).send({ said: 'refused' })).status).toBe(400);
  expect(data(await agents.manager.post(`/api/hr/leave/${request._id}/answer`).send({ said: 'refused', why: 'Stocktake that day' })).state).toBe('refused');
  const sick = data(await agents.worker.post('/api/hr/leave').send({ type: 'sick', from: workday }));
  expect(sick.state).toBe('approved');
});

test('the plant\'s rules: notice, days nobody may take, how many may be off, a second approval', async () => {
  await rules({ leaveNoticeDays: 60 });
  const early = await agents.worker.post('/api/hr/leave').send({ type: 'vacation', from: workday });
  expect([early.status, early.body.details?.reason]).toEqual([409, 'NOTICE']);
  await rules({ leaveNoticeDays: 0 });
  await admin.put('/api/hr/settings').send({ closedDays: [{ from: workday, to: workday, why: 'Audit week' }] });
  const closed = await agents.worker.post('/api/hr/leave').send({ type: 'vacation', from: workday });
  expect([closed.status, closed.body.details?.reason]).toEqual([409, 'CLOSED_DAYS']);
  await admin.put('/api/hr/settings').send({ closedDays: [] });

  // One of the crew off already: going over it needs a reason
  await rules({ leaveMaxOff: 1 });
  const peers = data(await agents.peer.post('/api/hr/leave').send({ type: 'vacation', from: nextWorkday }));
  await agents.manager.post(`/api/hr/leave/${peers._id}/answer`).send({ said: 'approved' });
  const mine = data(await agents.worker.post('/api/hr/leave').send({ type: 'vacation', from: nextWorkday }));
  const tooMany = await agents.manager.post(`/api/hr/leave/${mine._id}/answer`).send({ said: 'approved' });
  expect([tooMany.status, tooMany.body.details?.reason]).toEqual([409, 'TOO_MANY_OFF']);
  expect(data(await agents.manager.post(`/api/hr/leave/${mine._id}/answer`).send({ said: 'approved', over: 'Covered by the night crew' }))).toMatchObject({ state: 'approved', overWhy: 'Covered by the night crew' });
  await rules({ leaveMaxOff: 0 });

  // Over a day: a second approval, by the first approver's own manager
  await rules({ leaveSecondOverDays: 1 });
  const long = data(await agents.worker.post('/api/hr/leave').send({ type: 'vacation', from: workday, to: nextWorkday }));
  expect(long.needsSecond).toBe(true);
  expect(data(await agents.manager.post(`/api/hr/leave/${long._id}/answer`).send({ said: 'approved' })).state).toBe('asked');
  expect((await agents.manager.post(`/api/hr/leave/${long._id}/answer`).send({ said: 'approved' })).status).toBe(403);
  expect(data(await agents.boss.post(`/api/hr/leave/${long._id}/answer`).send({ said: 'approved' })).state).toBe('approved');
  await rules({ leaveSecondOverDays: 0 });
});
