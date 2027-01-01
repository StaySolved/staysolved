// tests/crews.test.js
// Crews: a named group of people with a pattern, a repeating run
// of days each on one of the plant's shifts or off. From the patterns the app says which crew
// is on, stamps an issue with it, and says how many hours a person was due to work on a day.
// It is the calendar's answer: it does not know who was covering.

const { startTestApp, stopTestApp, createAdminAgent, createAgentWithPermissions } = require('./helpers/testApp');
const { createLine, reportIssue, expectStatus } = require('./helpers/fixtures');
const tz = require('../config/timezone.config');
const crewService = require('../services/crewService');
const Issue = require('../models/Issue');
const User = require('../models/User');

let app;
let admin;
let line;
let days;   // the key of the day shift
let nights; // and of the night shift
const crews = {};
const add = crew => admin.post('/api/crews').send(crew);

// Two 12-hour shifts, and four crews on four days on and four off, as a plant that runs
// around the clock does it: A and B take the days in turn, C and D the nights
const FOUR_ON_FOUR_OFF = key => [key, key, key, key, null, null, null, null];
const SECOND_HALF = key => [null, null, null, null, key, key, key, key];

beforeAll(async () => {
  app = await startTestApp();
  admin = await createAdminAgent(app);
  line = await createLine(admin, 'Line Crews');
  const saved = await expectStatus(await admin.put('/api/plant-settings/plant').send({
    plantName: 'Crew Plant',
    timezone: 'America/Chicago',
    shifts: [
      { key: 'first', name: 'Days', start: '06:00', end: '18:00', paidMinutes: 690 },
      { name: 'Nights', start: '18:00', end: '06:00', paidMinutes: 690 }
    ]
  }), 200);
  [days, nights] = saved.body.data.settings.shifts.map(shift => shift.key);
});
afterAll(async () => {
  tz.applyFacilitySettings({});
  await stopTestApp();
});

test('a crew has a name and a pattern of days, each on one of the plant\'s shifts or off', async () => {
  // Nov 2, 2026 is a Monday
  for (const [name, pattern] of [['A', FOUR_ON_FOUR_OFF(days)], ['B', SECOND_HALF(days)], ['C', FOUR_ON_FOUR_OFF(nights)], ['D', SECOND_HALF(nights)]]) {
    const res = await expectStatus(await add({ name: `${name} crew`, pattern: { startsOn: '2026-11-02', days: pattern } }), 201);
    crews[name] = res.body.data;
  }
  const list = (await expectStatus(await admin.get('/api/crews'), 200)).body.data.crews;
  expect(list.map(crew => [crew.name, crew.pattern.days.length, crew.people])).toEqual([['A crew', 8, 0], ['B crew', 8, 0], ['C crew', 8, 0], ['D crew', 8, 0]]);
  expect(list[0].pattern).toEqual({ startsOn: '2026-11-02', days: [days, days, days, days, null, null, null, null] });

  // What is refused, in words
  // The reason is said in words, beside the field it is about
  const refused = async (crew, words) => expect(JSON.stringify((await expectStatus(await add(crew), 400)).body.details)).toMatch(words);
  await refused({ name: 'E crew', pattern: { startsOn: '2026-11-02', days: ['made-up', null] } }, /each on one of the plant's shifts, or off/);
  await refused({ name: 'E crew', pattern: { days: [days, null] } }, /needs the date its first day falls on/);
  await refused({ name: 'E crew', pattern: { startsOn: '2026-11-02', days: [null, null] } }, /at least one day on a shift/);
  await refused({ name: 'E crew', pattern: { startsOn: '2026-11-02', days: Array(57).fill(days) } }, /up to 56 days/);
  await refused({ name: 'E crew', shift: 'made-up' }, /not one of the plant's shifts/);
  expect((await add({ name: 'a CREW' })).status).toBe(409);
});

test('the patterns say which crew is on a shift on a day, and at a moment', async () => {
  const on = async (date, shift) => (await expectStatus(await admin.get('/api/crews/on').query({ date, shift }), 200)).body.data.crews.map(crew => crew.name);
  expect(await on('2026-11-02', days)).toEqual(['A crew']);
  expect(await on('2026-11-02', nights)).toEqual(['C crew']);
  expect(await on('2026-11-06', days)).toEqual(['B crew']);   // the fifth day
  expect(await on('2026-11-10', days)).toEqual(['A crew']);   // the pattern starts again on the ninth
  expect(await on('2026-10-29', nights)).toEqual(['D crew']); // and runs backwards before its start date
  // 03:00 on Nov 6 in Chicago is still the night that began on Nov 5: C's fourth night
  expect(await crewService.on(new Date('2026-11-06T09:00:00Z'))).toMatchObject({ shift: { key: nights, name: 'Nights' }, date: '2026-11-05', crews: [{ name: 'C crew' }] });
  expect((await expectStatus(await admin.get('/api/crews/on'), 200)).body.data.crews).toHaveLength(1);
  await expectStatus(await admin.get('/api/crews/on').query({ date: '2026-11-02' }), 400);
});

test('an issue is stamped with the crew the patterns say was on, and keeps it', async () => {
  const id = (r => (r.body.data.issue || r.body.data)._id)(await expectStatus(await reportIssue(admin, line._id, { description: 'Belt slip' }), 201));
  const now = await crewService.on();
  const issue = await Issue.findById(id).lean();
  expect(String(issue.crew.item)).toBe(String(now.crews[0]._id));
  expect(issue.crew.name).toBe(now.crews[0].name);
  expect(issue.shiftKey).toBe(now.shift.key);

  // The crew is renamed: the chart names it as it is called today, the issue keeps the name it had
  const mine = now.crews[0];
  await expectStatus(await admin.put(`/api/crews/${mine._id}`).send({ name: 'Red crew', pattern: mine.pattern }), 200);
  const byCrew = async () => (await expectStatus(await admin.get('/api/analytics/issues').query({ range: '7' }), 200)).body.data.byCrew;
  expect((await byCrew()).map(crew => [crew.label, crew.count]).filter(([, count]) => count)).toEqual([['Red crew', 1]]);
  expect((await Issue.findById(id).lean()).crew.name).toBe(mine.name);
  expect(await byCrew()).toHaveLength(4);
  await expectStatus(await admin.put(`/api/crews/${mine._id}`).send({ name: mine.name, pattern: mine.pattern }), 200);
});

test('two crews on the same shift at once: the calendar cannot say whose an issue is, and stamps none', async () => {
  const both = (await expectStatus(await add({ name: 'Day helpers', shift: days }), 201)).body.data;
  // Stamped for a moment on the day shift: A or B is on it, and so are the helpers
  expect(await crewService.stampFor(new Date('2026-11-02T18:00:00Z'))).toBeUndefined(); // Monday noon
  expect((await crewService.on(new Date('2026-11-02T18:00:00Z'))).crews.map(crew => crew.name)).toEqual(['A crew', 'Day helpers']);
  await expectStatus(await admin.delete(`/api/crews/${both._id}`), 200);
  expect((await crewService.stampFor(new Date('2026-11-02T18:00:00Z'))).name).toBe('A crew');
});

test('a person is in a crew or on a shift, and the hours they were due on a day follow from it', async () => {
  await createAgentWithPermissions(app, ['VIEW_LINES'], { email: 'ana@test.local', roleKey: 'crew_person' });
  const ana = await User.findOne({ email: 'ana@test.local' });
  const put = body => admin.put(`/api/users/${ana._id}`).send(body);
  const listed = async () => (await admin.get('/api/users').query({ limit: 100 })).body.data.users.find(user => user.email === 'ana@test.local');

  // Neither: the app cannot say
  expect(await crewService.minutesDue(await User.findById(ana._id).lean(), '2026-11-02')).toBeNull();

  // On a shift: its paid length on the days it runs
  await expectStatus(await put({ shift: days }), 200);
  expect(await listed()).toMatchObject({ shift: days, crew: null });
  expect(await crewService.minutesDue(await User.findById(ana._id).lean(), '2026-11-02')).toBe(690);

  // Put in a crew: their own shift goes, and they are due when the crew's pattern says
  await expectStatus(await put({ crew: crews.C._id }), 200);
  expect(await listed()).toMatchObject({ shift: null, crew: { name: 'C crew' } });
  const person = await User.findById(ana._id).lean();
  expect(await crewService.minutesDue(person, '2026-11-02')).toBe(690); // C's first night
  expect(await crewService.minutesDue(person, '2026-11-06')).toBe(0);   // its first day off
  expect((await admin.get('/api/crews')).body.data.crews.find(crew => crew.name === 'C crew').people).toBe(1);

  // Both at once, or a crew the plant does not have, is refused
  await expectStatus(await put({ crew: crews.A._id, shift: days }), 400);
  await expectStatus(await put({ crew: '6b0000000000000000000001' }), 400);
  await expectStatus(await put({ crew: 'A crew' }), 400);

  // A crew people are in, and a shift a crew works, are not removed
  expect((await expectStatus(await admin.delete(`/api/crews/${crews.C._id}`), 400)).body.message).toBe('1 person is in C crew. Move them to another crew before removing it.');
  const withoutNights = await expectStatus(await admin.put('/api/plant-settings/plant').send({
    plantName: 'Crew Plant', timezone: 'America/Chicago', shifts: [{ key: 'first', name: 'Days', start: '06:00', end: '18:00' }]
  }), 400);
  expect(withoutNights.body.message).toBe('C crew, D crew work Nights. Change what those crews work before removing the shift.');

  // Given a shift again, they leave the crew
  await expectStatus(await put({ shift: nights }), 200);
  expect(await listed()).toMatchObject({ shift: nights, crew: null });
});

test('a person can be given a crew or a shift as they are added, and the list says what they have', async () => {
  const made = await expectStatus(await admin.post('/api/auth/register').send({ name: 'Ben Crew', email: 'ben@test.local', password: 'Strong-Pass-123!', crew: crews.B._id, language: 'es' }), 201);
  expect(made.body.data.user).toBeTruthy();
  await expectStatus(await admin.post('/api/auth/register').send({ name: 'Cy Shift', email: 'cy@test.local', password: 'Strong-Pass-123!', shift: nights }), 201);
  const users = (await admin.get('/api/users').query({ limit: 100 })).body.data.users;
  // The edit form opens on these: the list left the shift and the language out, so the form
  // showed "No fixed shift" for everyone and saving any other change cleared the person's shift
  expect(users.find(user => user.email === 'ben@test.local')).toMatchObject({ crew: { name: 'B crew' }, shift: null, language: 'es' });
  expect(users.find(user => user.email === 'cy@test.local')).toMatchObject({ crew: null, shift: nights, language: null });
});

test('a crew that is always on one shift works the days that shift runs', async () => {
  const saved = await expectStatus(await admin.put('/api/plant-settings/plant').send({
    plantName: 'Crew Plant',
    timezone: 'America/Chicago',
    shifts: [
      { key: 'first', name: 'Days', start: '06:00', end: '18:00', paidMinutes: 690 },
      { key: nights, name: 'Nights', start: '18:00', end: '06:00', paidMinutes: 690 },
      { name: 'Office', start: '08:00', end: '09:00', days: [1, 2, 3, 4, 5] }
    ]
  }), 400);
  // (the office hours overlap the day shift on weekdays: the plant's shifts cannot overlap)
  expect(saved.body.message).toMatch(/Validation/i);
  const helpers = (await expectStatus(await add({ name: 'Weekday helpers', shift: nights }), 201)).body.data;
  expect(crewService.worksOn(helpers, '2026-11-02')).toBe(nights);
  // A night shift that only runs on weekdays: the helpers are off at the weekend
  await expectStatus(await admin.put('/api/plant-settings/plant').send({
    plantName: 'Crew Plant',
    timezone: 'America/Chicago',
    shifts: [{ key: 'first', name: 'Days', start: '06:00', end: '18:00' }, { key: nights, name: 'Nights', start: '18:00', end: '06:00', days: [1, 2, 3, 4, 5] }]
  }), 200);
  expect(crewService.worksOn(helpers, '2026-11-06')).toBe(nights); // Friday
  expect(crewService.worksOn(helpers, '2026-11-07')).toBeNull();   // Saturday
  expect(await crewService.minutesDue({ crew: helpers._id }, '2026-11-07')).toBe(0);
  expect(await crewService.minutesDue({ crew: helpers._id }, '2026-11-06')).toBe(720);
});
