// tests/attendancePoints.test.js
// HR and leave: attendance points are their own switch inside HR, off by
// default. Each kind of unplanned absence scores what the plant says, and a protected kind
// never does; a changed or taken-back tick takes its point back, keeping it; reaching the
// threshold makes one action for whom the person reports to; a person sees their own points
// and where each came from; whoever manages takes one back only with a reason, and it is kept.

const mongoose = require('mongoose');
const { startTestApp, stopTestApp, createAdminAgent, createAgentWithPermissions } = require('./helpers/testApp');

let app;
let admin;
let supervisor;
let worker;
let shiftKey;
let ids = {};
const data = res => res.body.data;
const tz = () => require('../config/timezone.config');
const tick = body => supervisor.put('/api/absences').send({ date: tz().shiftAt(new Date()).date, shift: shiftKey, person: ids.worker, absent: true, ...body });

beforeAll(async () => {
  app = await startTestApp();
  admin = await createAdminAgent(app);
  await admin.put('/api/plant-settings/modules').send({ modules: { hr: true } });
  const saved = await admin.put('/api/plant-settings/plant').send({ plantName: 'Points Plant', timezone: 'America/Chicago',
    shifts: [{ key: 'first', name: 'Days', start: '06:00', end: '18:00' }, { name: 'Nights', start: '18:00', end: '06:00' }] });
  const keys = saved.body.data.settings.shifts.map(shift => shift.key);
  shiftKey = tz().shiftAt(new Date()).key || keys[0];
  const crew = data(await admin.post('/api/crews').send({ name: 'Point crew', shift: shiftKey }));
  supervisor = await createAgentWithPermissions(app, ['VIEW_SHIFT_REPORTS', 'MARK_ABSENT', 'SEE_ABSENCES', 'VIEW_ACTIONS'], { email: 'pt.sup@test.local', roleKey: 'pt_sup' });
  worker = await createAgentWithPermissions(app, ['VIEW_LINES'], { email: 'pt.worker@test.local', roleKey: 'pt_worker' });
  ids = { sup: String((await mongoose.model('User').findOne({ email: 'pt.sup@test.local' }).lean())._id), worker: String((await mongoose.model('User').findOne({ email: 'pt.worker@test.local' }).lean())._id) };
  await mongoose.model('User').updateOne({ _id: ids.worker }, { crew: crew._id, reportsTo: ids.sup });
  await admin.post('/api/hr/openings').send({ rows: [{ person: 'pt.worker@test.local', type: 'sick', hours: 100 }] });
});
afterAll(stopTestApp);

test('off by default: a tick scores nothing until the plant switches points on', async () => {
  await tick({ kind: 'no_call' });
  expect(data(await worker.get('/api/hr/points/me')).total).toBe(0);
});

test('each kind scores what the plant says, a protected kind never does, and a changed tick takes its point back', async () => {
  await admin.put('/api/plant-settings/rules').send({ rules: { attendancePoints: true, attendancePointsThreshold: 2 } });
  await tick({ kind: 'called_in' });
  expect(data(await worker.get('/api/hr/points/me')).total).toBe(1);
  await tick({ kind: 'sent_home' });
  const after = data(await worker.get('/api/hr/points/me'));
  expect(after.total).toBe(0);
  expect(after.all.find(one => one.kind === 'called_in')).toMatchObject({ counts: false, takenBack: expect.objectContaining({ why: 'The absent tick changed' }) });
  // A no-call scores 2: the threshold is reached, and one action is made for whom they report to
  await tick({ kind: 'no_call' });
  expect(data(await worker.get('/api/hr/points/me'))).toMatchObject({ total: 2, all: expect.arrayContaining([expect.objectContaining({ kindName: 'No call', counts: true })]) });
  const actions = await mongoose.model('Action').find({ 'owner.person': ids.sup, what: /^Attendance:/ }).lean();
  expect(actions).toHaveLength(1);
  expect(actions[0].what).toMatch(/decide nothing by themselves/);
});

test('someone else\'s points need the permission, and one is taken back only with a reason, kept', async () => {
  expect((await supervisor.get(`/api/hr/people/${ids.worker}/points`)).status).toBe(403);
  const theirs = data(await admin.get(`/api/hr/people/${ids.worker}/points`));
  const point = theirs.all.find(one => one.counts);
  expect((await admin.post(`/api/hr/points/${point._id}/take-back`).send({})).status).toBe(400);
  expect(data(await admin.post(`/api/hr/points/${point._id}/take-back`).send({ why: 'The phone line was down' })).takenBack.why).toBe('The phone line was down');
  expect((await admin.post(`/api/hr/points/${point._id}/take-back`).send({ why: 'Again' })).status).toBe(409);
  expect(data(await worker.get('/api/hr/points/me')).total).toBe(0);
  // Both points are kept: one taken back as the tick changed, one by the correction
  expect(await mongoose.model('AttendancePoint').countDocuments({ person: ids.worker })).toBe(2);
});
