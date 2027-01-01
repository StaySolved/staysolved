// tests/absences.test.js
// Who is absent: one tick a supervisor sets on a person for a shift, or from
// a time in it. It is kept with that shift's report; a person ticked absent is away, so
// their stand-in takes their place. No kind, no reason, and nothing adds a person's up.

const { startTestApp, stopTestApp, createAdminAgent, createAgentWithPermissions, starter } = require('./helpers/testApp');
const { expectStatus } = require('./helpers/fixtures');
const tz = require('../config/timezone.config');
const absenceService = require('../services/absenceService');
const peopleService = require('../services/peopleService');
const User = require('../models/User');

let app;
let admin;
let supervisor;
let days;
let nights;
let crew;
const people = {};
const today = () => tz.plantToday();
const day = offset => { const d = new Date(`${today()}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + offset); return d.toISOString().slice(0, 10); };
const get = (agent, date, shift) => agent.get('/api/absences').query({ date, shift });
const tick = (agent, body) => agent.put('/api/absences').send(body);
const names = list => list.map(one => one.name);

beforeAll(async () => {
  app = await startTestApp();
  admin = await createAdminAgent(app);
  // Two shifts that cover the day, so that "now" is always inside one of them
  const saved = await expectStatus(await admin.put('/api/plant-settings/plant').send({
    plantName: 'Absent Plant', timezone: 'America/Chicago',
    shifts: [{ key: 'first', name: 'Days', start: '06:00', end: '18:00' }, { name: 'Nights', start: '18:00', end: '06:00' }]
  }), 200);
  [days, nights] = saved.body.data.settings.shifts.map(shift => shift.key);
  crew = (await expectStatus(await admin.post('/api/crews').send({ name: 'Day crew', shift: days }), 201)).body.data;
  const person = async (key, name, more) => {
    await createAgentWithPermissions(app, ['VIEW_LINES'], { email: `${key}@test.local`, roleKey: `absent_${key}` });
    await User.updateOne({ email: `${key}@test.local` }, { name, ...more });
    people[key] = await User.findOne({ email: `${key}@test.local` }).lean();
  };
  await person('jo', 'Jo Carter', { crew: crew._id });
  await person('ben', 'Ben Ito', { crew: crew._id });
  await person('ivy', 'Ivy Chen', { shift: nights });
  await person('nobody', 'No Shift');
  // A contractor on record with no sign-in, on the day crew
  await expectStatus(await admin.post('/api/auth/register').send({ name: 'Acme Electric', noSignIn: true, crew: crew._id }), 201);
  supervisor = await createAgentWithPermissions(app, starter('supervisor'), { email: 'sup@test.local', roleKey: 'absent_supervisor' });
});
afterAll(async () => {
  tz.applyFacilitySettings({});
  await stopTestApp();
});

test('a shift\'s report lists the people due on it: its crews\' people, and the people on that shift with no crew', async () => {
  const onDays = (await expectStatus(await get(supervisor, today(), days), 200)).body.data;
  expect(names(onDays.people)).toEqual(['Acme Electric', 'Ben Ito', 'Jo Carter']);
  expect(onDays.people.every(person => person.absent === null && person.crew.name === 'Day crew')).toBe(true);
  expect(onDays.absent).toEqual([]);
  const onNights = (await get(supervisor, today(), nights)).body.data;
  expect(onNights.people.map(person => [person.name, person.crew])).toEqual([['Ivy Chen', null]]);
});

test('one tick: absent for the shift, or from a time in it; taken back with the same tick', async () => {
  const set = await expectStatus(await tick(supervisor, { date: today(), shift: days, person: String(people.jo._id), absent: true }), 200);
  expect(set.body.data.absent).toEqual([expect.objectContaining({ name: 'Jo Carter', from: null })]);
  expect(set.body.data.people.find(person => person.name === 'Jo Carter').absent).toEqual({ from: null });

  // From 10:30: a moment of that shift's day in the plant
  const from = await expectStatus(await tick(supervisor, { date: today(), shift: days, person: String(people.ben._id), absent: true, from: '10:30' }), 200);
  const ben = from.body.data.absent.find(person => person.name === 'Ben Ito');
  expect(new Date(ben.from).toLocaleTimeString('en-GB', { timeZone: 'America/Chicago', hour: '2-digit', minute: '2-digit' })).toBe('10:30');

  // The contractor with no sign-in can be ticked too
  await expectStatus(await tick(supervisor, { date: today(), shift: days, person: String((await User.findOne({ name: 'Acme Electric' }))._id), absent: true }), 200);
  expect(names((await get(supervisor, today(), days)).body.data.absent)).toEqual(['Acme Electric', 'Ben Ito', 'Jo Carter']);

  const back = await expectStatus(await tick(supervisor, { date: today(), shift: days, person: String(people.jo._id), absent: false }), 200);
  expect(names(back.body.data.absent)).toEqual(['Acme Electric', 'Ben Ito']);
  // Nothing is kept of a tick taken back, and there is one record per person and shift
  expect(await require('../models/Absence').countDocuments({})).toBe(2);
});

test('what is refused: someone not due on that shift, a time outside it, a shift ahead, a shift long gone', async () => {
  const refused = async (body, words) => expect((await expectStatus(await tick(supervisor, body), 400)).body.message).toMatch(words);
  await refused({ date: today(), shift: days, person: String(people.ivy._id), absent: true }, /was not due on that shift that day/);
  await refused({ date: today(), shift: days, person: String(people.nobody._id), absent: true }, /was not due on that shift/);
  await refused({ date: today(), shift: days, person: String(people.jo._id), absent: true, from: '19:00' }, /19:00 is not inside Days/);
  await refused({ date: day(1), shift: days, person: String(people.jo._id), absent: true }, /not one ahead/);
  await refused({ date: day(-40), shift: days, person: String(people.jo._id), absent: true }, /more than 31 days ago/);
  await expectStatus(await tick(supervisor, { date: today(), shift: 'made-up', person: String(people.jo._id), absent: true }), 400);
  await expectStatus(await tick(supervisor, { date: 'today', shift: days, person: String(people.jo._id), absent: true }), 400);
  // A night shift's small hours belong to it: 02:00 is inside Nights
  await expectStatus(await tick(supervisor, { date: day(-1), shift: nights, person: String(people.ivy._id), absent: true, from: '02:00' }), 200);
});

test('reading it comes with the shift\'s report; setting it is its own permission', async () => {
  const technician = await createAgentWithPermissions(app, starter('technician'), { email: 'tech@test.local', roleKey: 'absent_tech' });
  expect((await get(technician, today(), days)).status).toBe(200);
  expect((await tick(technician, { date: today(), shift: days, person: String(people.jo._id), absent: true })).status).toBe(403);
  const operator = await createAgentWithPermissions(app, starter('operator'), { email: 'op@test.local', roleKey: 'absent_op' });
  expect((await get(operator, today(), days)).status).toBe(403);
});

test('a person ticked absent is away: their stand-in takes their place', async () => {
  // Whoever is due on the shift running now
  const now = tz.shiftAt(new Date());
  const boss = now.key === days ? people.jo : people.ivy;
  const other = now.key === days ? people.ben : people.jo;
  await User.updateOne({ _id: people.nobody._id }, { reportsTo: boss._id });
  await User.updateOne({ _id: boss._id }, { standIn: other._id });
  await tick(supervisor, { date: now.date, shift: now.key, person: String(boss._id), absent: false });
  expect(await absenceService.isAway(boss._id)).toBe(false);
  expect(names(await peopleService.whoTheyReportTo(people.nobody._id))).toEqual([boss.name]);

  await expectStatus(await tick(supervisor, { date: now.date, shift: now.key, person: String(boss._id), absent: true }), 200);
  expect(await absenceService.isAway(boss._id)).toBe(true);
  expect(names(await peopleService.whoTheyReportTo(people.nobody._id))).toEqual([other.name]);
  // Away from a time that has not come yet is not away yet
  const Absence = require('../models/Absence');
  await Absence.updateOne({ person: boss._id, shiftDate: now.date, shiftKey: now.key }, { from: new Date(Date.now() + 60 * 60 * 1000) });
  expect(await absenceService.isAway(boss._id)).toBe(false);
  await Absence.updateOne({ person: boss._id, shiftDate: now.date, shiftKey: now.key }, { from: new Date(Date.now() - 60 * 1000) });
  expect(await absenceService.isAway(boss._id)).toBe(true);
});

test('a day the calendar closes, or a day a crew is off, has nobody due and nobody to tick', async () => {
  await expectStatus(await admin.post('/api/calendar').send({ name: 'Shutdown', kind: 'shutdown', from: day(-3) }), 201);
  expect((await get(supervisor, day(-3), days)).body.data.people).toEqual([]);
  expect((await get(supervisor, day(-3), nights)).body.data.people).toEqual([]);
  await expectStatus(await tick(supervisor, { date: day(-3), shift: days, person: String(people.ben._id), absent: true }), 400);
});
