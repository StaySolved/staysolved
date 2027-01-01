// tests/calendar.test.js
// The plant's calendar: holidays and shutdowns, each one day or a run of
// days, each for the whole plant or for some crews or areas. A day the calendar closes for
// a crew is a day that crew is not on and its people were not due. And the first day of the
// plant's week, which the weekly charts follow.

const { startTestApp, stopTestApp, createAdminAgent, createAgentWithPermissions, starter } = require('./helpers/testApp');
const { createLine, reportIssue, expectStatus } = require('./helpers/fixtures');
const tz = require('../config/timezone.config');
const crewService = require('../services/crewService');
const calendarService = require('../services/calendarService');
const Issue = require('../models/Issue');

let app;
let admin;
let days;
let nights;
const crews = {};
let paintShop;
const add = entry => admin.post('/api/calendar').send(entry);
const calendar = async (from, to) => (await expectStatus(await admin.get('/api/calendar').query({ from, to }), 200)).body.data.entries.map(entry => [entry.starts, entry.ends, entry.name]);

beforeAll(async () => {
  app = await startTestApp();
  admin = await createAdminAgent(app);
  const saved = await expectStatus(await admin.put('/api/plant-settings/plant').send({
    plantName: 'Calendar Plant',
    timezone: 'America/Chicago',
    shifts: [{ key: 'first', name: 'Days', start: '06:00', end: '18:00', paidMinutes: 690 }, { name: 'Nights', start: '18:00', end: '06:00', paidMinutes: 690 }]
  }), 200);
  [days, nights] = saved.body.data.settings.shifts.map(shift => shift.key);
  crews.day = (await expectStatus(await admin.post('/api/crews').send({ name: 'Day crew', shift: days }), 201)).body.data;
  crews.night = (await expectStatus(await admin.post('/api/crews').send({ name: 'Night crew', shift: nights }), 201)).body.data;
  // An area of the plant's tree, made through the tree's own route (asking for the types
  // first gives a new plant its tree's types)
  await admin.get('/api/asset-types');
  const AssetType = require('../models/AssetType');
  const typeOf = async key => String((await AssetType.findOne({ key }).lean())._id);
  const plant = (await expectStatus(await admin.post('/api/asset-tree').send({ name: 'Calendar Plant', key: 'calendar_plant', assetType: await typeOf('plant') }), 201)).body.data;
  const made = await expectStatus(await admin.post('/api/asset-tree').send({ name: 'Paint shop', key: 'paint_shop', assetType: await typeOf('area'), parent: String((plant.asset || plant)._id) }), 201);
  paintShop = made.body.data.asset || made.body.data;
});
afterAll(async () => {
  tz.applyFacilitySettings({});
  await stopTestApp();
});

test('a holiday for the whole plant, one that comes back every year, and a shutdown of some days', async () => {
  await expectStatus(await add({ name: 'Christmas Day', from: '2026-12-25', everyYear: true }), 201);
  await expectStatus(await add({ name: 'Thanksgiving', from: '2026-11-26' }), 201);
  await expectStatus(await add({ name: 'Winter shutdown', kind: 'shutdown', from: '2026-12-28', to: '2027-01-01' }), 201);
  expect(await calendar('2026-11-01', '2027-12-31')).toEqual([
    ['2026-11-26', '2026-11-26', 'Thanksgiving'],
    ['2026-12-25', '2026-12-25', 'Christmas Day'],
    ['2026-12-28', '2027-01-01', 'Winter shutdown'],
    ['2027-12-25', '2027-12-25', 'Christmas Day']
  ]);
  // Not before its first year
  expect(await calendar('2025-12-01', '2025-12-31')).toEqual([]);
  // With no dates said: from today, a year ahead
  expect((await expectStatus(await admin.get('/api/calendar'), 200)).body.data.entries.length).toBeGreaterThan(0);
});

test('what is refused, in words', async () => {
  const refused = async (entry, words) => expect((await expectStatus(await add(entry), 400)).body.message).toMatch(words);
  await refused({ name: 'Backwards', from: '2026-12-10', to: '2026-12-01' }, /cannot end before it starts/);
  await refused({ name: 'No day' }, /Give the day it starts/);
  await refused({ name: 'Not a day', from: '2026-02-31' }, /Give the day it starts/);
  await refused({ name: 'Too long', from: '2026-01-01', to: '2027-06-01' }, /up to 366 days/);
  await refused({ name: 'Every year, many days', from: '2026-07-01', to: '2026-07-05', everyYear: true }, /Only a single day/);
  await refused({ name: 'Odd kind', from: '2026-07-01', kind: 'party' }, /a holiday or a shutdown/);
  await refused({ name: 'Unknown crew', from: '2026-07-01', crews: ['6b0000000000000000000001'] }, /not one of the plant's crews/);
  await refused({ name: 'A line is no area', from: '2026-07-01', areas: [crews.day._id] }, /not one of the plant's areas/);
  expect((await add({ from: '2026-07-01' })).status).toBe(400);
});

test('a day the calendar closes: no crew is on, an issue is stamped with none, and nobody was due', async () => {
  // Thanksgiving, for the whole plant
  expect((await crewService.crewsOn(days, '2026-11-25')).map(crew => crew.name)).toEqual(['Day crew']);
  expect(await crewService.crewsOn(days, '2026-11-26')).toEqual([]);
  expect(await crewService.crewsOn(nights, '2026-11-26')).toEqual([]);
  expect(await crewService.minutesDue({ crew: crews.day._id }, '2026-11-25')).toBe(690);
  expect(await crewService.minutesDue({ crew: crews.day._id }, '2026-11-26')).toBe(0);
  // A person on a shift with no crew is not due on a plant holiday either
  expect(await crewService.minutesDue({ shift: days }, '2026-11-26')).toBe(0);
  expect(await crewService.stampFor(new Date('2026-11-26T18:00:00Z'))).toBeUndefined(); // noon on the holiday
  expect((await crewService.stampFor(new Date('2026-11-25T18:00:00Z'))).name).toBe('Day crew');
});

test('a shutdown for one crew, or for one area, leaves the others as they were', async () => {
  const eve = (await expectStatus(await add({ name: 'Nights off on New Year\'s Eve', from: '2026-12-31', crews: [crews.night._id], kind: 'shutdown' }), 201)).body.data;
  // (Dec 31 is inside the winter shutdown: look at a day of its own)
  await expectStatus(await admin.put(`/api/calendar/${eve._id}`).send({ name: 'Nights off for the audit', from: '2026-12-03', crews: [crews.night._id], kind: 'shutdown' }), 200);
  expect((await crewService.crewsOn(days, '2026-12-03')).map(crew => crew.name)).toEqual(['Day crew']);
  expect(await crewService.crewsOn(nights, '2026-12-03')).toEqual([]);
  expect(await crewService.minutesDue({ crew: crews.night._id }, '2026-12-03')).toBe(0);
  expect(await crewService.minutesDue({ crew: crews.day._id }, '2026-12-03')).toBe(690);

  await expectStatus(await add({ name: 'Paint shop rebuild', kind: 'shutdown', from: '2026-12-07', to: '2026-12-11', areas: [String(paintShop._id)] }), 201);
  // An area's shutdown takes no crew off: crews are not tied to areas
  expect((await crewService.crewsOn(days, '2026-12-08')).map(crew => crew.name)).toEqual(['Day crew']);
  // It closes those days for the area, and for nobody else
  expect((await calendarService.closedFor('2026-12-08', { areas: [paintShop._id] })).map(entry => entry.name)).toEqual(['Paint shop rebuild']);
  expect(await calendarService.closedFor('2026-12-08')).toEqual([]);
  expect(await calendarService.closedFor('2026-12-12', { areas: [paintShop._id] })).toEqual([]);
  // The form's choices: the plant's crews and its areas, each area with the names above it
  const choices = (await expectStatus(await admin.get('/api/calendar/choices'), 200)).body.data;
  expect(choices.crews.map(crew => crew.name)).toEqual(['Day crew', 'Night crew']);
  expect(choices.areas.map(area => area.path)).toEqual(['Calendar Plant > Paint shop']);
  const listed = (await admin.get('/api/calendar').query({ from: '2026-12-01', to: '2026-12-15' })).body.data.entries;
  expect(listed.map(entry => [entry.name, entry.crews.map(crew => crew.name), entry.areas.map(area => area.name)])).toEqual([
    ['Nights off for the audit', ['Night crew'], []],
    ['Paint shop rebuild', [], ['Paint shop']]
  ]);
});

test('an entry can be removed, and only the people who keep the plant\'s settings change the calendar', async () => {
  const one = (await expectStatus(await add({ name: 'Stocktake', from: '2026-12-15' }), 201)).body.data;
  expect(await crewService.crewsOn(days, '2026-12-15')).toEqual([]);
  const supervisor = await createAgentWithPermissions(app, starter('supervisor'), { email: 'sup@test.local', roleKey: 'cal_supervisor' });
  expect((await supervisor.get('/api/calendar')).status).toBe(200);
  expect((await supervisor.post('/api/calendar').send({ name: 'Mine', from: '2026-12-16' })).status).toBe(403);
  expect((await supervisor.delete(`/api/calendar/${one._id}`)).status).toBe(403);
  await expectStatus(await admin.delete(`/api/calendar/${one._id}`), 200);
  expect((await crewService.crewsOn(days, '2026-12-15')).map(crew => crew.name)).toEqual(['Day crew']);
});

test('the first day of the plant\'s week is the plant\'s to say, and the weekly chart follows it', async () => {
  const line = await createLine(admin, 'Line Weeks');
  // A Sunday report: Nov 15, 2026 at noon in Chicago
  const id = (r => (r.body.data.issue || r.body.data)._id)(await expectStatus(await reportIssue(admin, line._id, { description: 'Belt slip' }), 201));
  await Issue.collection.updateOne({ _id: (await Issue.findById(id))._id }, { $set: { createdAt: new Date('2026-11-15T18:00:00Z') } });
  const weeks = async () => (await expectStatus(await admin.get('/api/analytics/issues').query({ startDate: '2026-11-01', endDate: '2026-11-21' }), 200)).body.data.trend.filter(week => week.count).map(week => week.week);

  // A new install's week starts on Monday: that Sunday closes the week of Nov 9
  expect((await admin.get('/api/plant-settings')).body.data.settings.weekStartsOn).toBe(1);
  expect(await weeks()).toEqual(['2026-11-09']);
  expect(tz.startOfPlantWeek(new Date('2026-11-15T18:00:00Z')).format('YYYY-MM-DD')).toBe('2026-11-09');

  // The plant says its week starts on Sunday: the same Sunday opens the week of Nov 15
  const saved = await expectStatus(await admin.put('/api/plant-settings/plant').send({ plantName: 'Calendar Plant', timezone: 'America/Chicago', weekStartsOn: 0 }), 200);
  expect(saved.body.data.settings.weekStartsOn).toBe(0);
  expect(await weeks()).toEqual(['2026-11-15']);
  expect(tz.startOfPlantWeek(new Date('2026-11-15T18:00:00Z')).format('YYYY-MM-DD')).toBe('2026-11-15');
  // Saved without it, it stays; a day that is no day is refused
  await expectStatus(await admin.put('/api/plant-settings/plant').send({ plantName: 'Calendar Plant', timezone: 'America/Chicago' }), 200);
  expect(tz.getWeekStartsOn()).toBe(0);
  await expectStatus(await admin.put('/api/plant-settings/plant').send({ plantName: 'Calendar Plant', timezone: 'America/Chicago', weekStartsOn: 7 }), 400);
});
