// tests/leaveAbsence.test.js
// HR and leave: with HR on, an absent tick says its kind and becomes leave of the
// type the plant chose for it, for the shift or what was left of it, with no approval step;
// a changed or taken-back tick gives it back; the kind is seen only with the permission. A
// shutdown on the plant's calendar is booked as leave for the groups it is charged to, once,
// leaving out the people who work through it.

const mongoose = require('mongoose');
const { startTestApp, stopTestApp, createAdminAgent, createAgentWithPermissions } = require('./helpers/testApp');

let app;
let admin;
let supervisor;
let viewer;
let days;
const people = {};
const data = res => res.body.data;
const tz = () => require('../config/timezone.config');
const lines = person => mongoose.model('LeaveLine').find({ person }).lean();
const sumOf = list => list.reduce((sum, line) => sum + line.minutes, 0);

beforeAll(async () => {
  app = await startTestApp();
  admin = await createAdminAgent(app);
  await admin.put('/api/plant-settings/modules').send({ modules: { hr: true } });
  // Two shifts that cover the day, so the shift running now has someone due
  const saved = await admin.put('/api/plant-settings/plant').send({ plantName: 'Absence Plant', timezone: 'America/Chicago',
    shifts: [{ key: 'first', name: 'Days', start: '06:00', end: '18:00' }, { name: 'Nights', start: '18:00', end: '06:00' }] });
  const keys = saved.body.data.settings.shifts.map(shift => shift.key);
  const crews = {};
  for (const key of keys) crews[key] = data(await admin.post('/api/crews').send({ name: `Crew ${key}`, shift: key }));
  days = tz().shiftAt(new Date()).key || keys[0];
  supervisor = await createAgentWithPermissions(app, ['VIEW_SHIFT_REPORTS', 'MARK_ABSENT', 'SEE_ABSENCES'], { email: 'abs.sup@test.local', roleKey: 'abs_sup' });
  viewer = await createAgentWithPermissions(app, ['VIEW_SHIFT_REPORTS', 'MARK_ABSENT'], { email: 'abs.viewer@test.local', roleKey: 'abs_viewer' });
  for (const key of ['ana', 'ben', 'cal']) {
    await createAgentWithPermissions(app, ['VIEW_LINES'], { email: `${key}@abs.local`, roleKey: `abs_${key}` });
    await mongoose.model('User').updateOne({ email: `${key}@abs.local` }, { name: key, crew: crews[days]._id, hrGroup: 'hourly' });
    people[key] = await mongoose.model('User').findOne({ email: `${key}@abs.local` }).lean();
  }
});
afterAll(stopTestApp);

test('a tick with its kind becomes leave of the plant\'s type for it; changed or taken back, it is given back', async () => {
  const today = tz().shiftAt(new Date()).date;
  const tick = body => supervisor.put('/api/absences').send({ date: today, shift: days, person: String(people.ana._id), absent: true, ...body });
  expect((await tick({ kind: 'no_such' })).status).toBe(400);
  const said = data(await tick({ kind: 'called_in' }));
  expect(said.absent.find(one => one.name === 'ana').kind).toBe('called_in');
  const charged = await lines(people.ana._id);
  expect(charged).toEqual([expect.objectContaining({ type: 'sick', kind: 'taken', note: 'Unplanned: Called in' })]);
  expect(charged[0].minutes).toBeLessThan(0);
  // Whoever may not see absences sees the tick, not its kind
  const seen = data(await viewer.get('/api/absences').query({ date: today, shift: days }));
  expect(seen.absent.find(one => one.name === 'ana')).not.toHaveProperty('kind');
  // Changed to a kind that is not charged: given back; then taken back altogether: nothing more
  await tick({ kind: 'sent_home' });
  expect(sumOf(await lines(people.ana._id))).toBe(0);
  await tick({ kind: 'no_call' });
  expect((await lines(people.ana._id)).filter(line => line.type === 'unpaid' && line.kind === 'taken')).toHaveLength(1);
  await supervisor.put('/api/absences').send({ date: today, shift: days, person: String(people.ana._id), absent: false });
  expect(sumOf((await lines(people.ana._id)).filter(line => line.type === 'unpaid'))).toBe(0);
});

test('a shutdown is booked as leave for the groups it is charged to, once, leaving out who works through it', async () => {
  // A shutdown a month ahead: the balance is read as on its first day, so it must come after
  // the opening balances below, which are written today
  const day = n => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
  const entry = data(await admin.post('/api/calendar').send({ name: 'Winter shutdown', kind: 'shutdown', from: day(30), to: day(32) }));
  await admin.post('/api/hr/openings').send({ rows: [{ person: 'ben@abs.local', type: 'vacation', hours: 200 }] });
  expect((await admin.post(`/api/hr/shutdowns/${entry._id}/book`).send({ type: 'vacation', groups: ['nobody'] })).status).toBe(400);
  const booked = data(await admin.post(`/api/hr/shutdowns/${entry._id}/book`).send({ type: 'vacation', groups: ['hourly'], except: [String(people.ana._id)], noBalance: 'skip' }));
  expect(booked.booked).toEqual(['ben']);
  expect(booked.skipped).toEqual(['cal']);
  const ben = (await lines(people.ben._id)).filter(line => line.kind === 'taken');
  expect(ben.length).toBeGreaterThan(0);
  expect(ben.every(line => line.note === 'Shutdown: Winter shutdown')).toBe(true);
  // Booked again: nothing twice
  expect(data(await admin.post(`/api/hr/shutdowns/${entry._id}/book`).send({ type: 'vacation', groups: ['hourly'], noBalance: 'skip' })).booked).toEqual([]);
});
