// tests/leaveEarning.test.js
// HR and leave: leave earned by the plant's rule per leave type and group. All at the
// start of the year or a share each month; more with years of service; a wait after hire and a
// first part year; never over the most that can be held; what is over the carry-over expires
// as the year turns, and what carried expires after the rule's months less what was taken.
// Each run writes only the difference, so a second run writes nothing.

const mongoose = require('mongoose');
const { startTestApp, stopTestApp, createAdminAgent } = require('./helpers/testApp');

let app;
let admin;
const data = res => res.body.data;
const day = text => new Date(`${text}T12:00:00.000Z`);
const User = () => mongoose.model('User');
const LeaveLine = () => mongoose.model('LeaveLine');
const earning = () => require('../services/earningService');
const settings = { leaveYear: { starts: 'calendar', date: '01-01' } };
const balance = async (person, type, at = new Date('2100-01-01')) => {
  const [row] = await LeaveLine().aggregate([{ $match: { person: person._id, type, at: { $lte: at } } }, { $group: { _id: null, minutes: { $sum: '$minutes' } } }]);
  return (row?.minutes || 0) / 60;
};
const person = (name, hiredOn, group = 'hourly') => User().create({ name, noSignIn: true, hrGroup: group, hiredOn: hiredOn ? day(hiredOn) : null });

beforeAll(async () => {
  app = await startTestApp();
  admin = await createAdminAgent(app);
  await admin.put('/api/plant-settings/modules').send({ modules: { hr: true } });
});
afterAll(stopTestApp);

test('a rule is saved for a leave type and a group, once, and an exception says why', async () => {
  const made = await admin.post('/api/hr/earning-rules').send({ type: 'vacation', group: 'hourly', hoursPerYear: 80, serviceBands: [{ afterYears: 5, hoursPerYear: 120 }] });
  expect(made.status).toBe(201);
  expect((await admin.post('/api/hr/earning-rules').send({ type: 'vacation', group: 'hourly', hoursPerYear: 40 })).status).toBe(409);
  expect((await admin.post('/api/hr/earning-rules').send({ type: 'unpaid', group: 'hourly', hoursPerYear: 40 })).status).toBe(400);
  expect((await admin.put(`/api/hr/earning-rules/${data(made)._id}`).send({ exceptions: [{ person: String(data(made)._id), hoursPerYear: 100 }] })).status).toBe(400);
  expect((await admin.put('/api/hr/settings').send({ leaveYear: { starts: 'date' } })).status).toBe(400);
  expect(data(await admin.put('/api/hr/settings').send({ leaveYear: { starts: 'calendar' } })).leaveYear.starts).toBe('calendar');
});

test('all at the start of the year, more with years of service, and a second run writes nothing', async () => {
  const rule = (await mongoose.model('EarningRule').findOne({ type: 'vacation', group: 'hourly' }).lean());
  const newer = await person('Three years in', '2023-02-01');
  const older = await person('Seven years in', '2019-01-15');
  await earning().runFor(rule, newer, day('2026-03-01'), settings);
  await earning().runFor(rule, older, day('2026-03-01'), settings);
  expect(await balance(newer, 'vacation')).toBe(80);
  expect(await balance(older, 'vacation')).toBe(120);
  expect(await earning().runFor(rule, newer, day('2026-06-01'), settings)).toEqual([]);
  expect(await balance(newer, 'vacation')).toBe(80);
});

test('two runs at the same moment (the daily one and "Run now") earn it once', async () => {
  const rule = (await mongoose.model('EarningRule').findOne({ type: 'vacation', group: 'hourly' }).lean());
  const both = await person('Run twice', '2024-02-01');
  await LeaveLine().init();
  await Promise.all([1, 2, 3].map(() => earning().runFor(rule, both, day('2026-03-01'), settings)));
  expect(await balance(both, 'vacation')).toBe(80);
});

test('a share each month, from the day after the wait, with a first part year; never over the most held', async () => {
  const rule = { type: 'sick', group: 'hourly', mode: 'each_month', hoursPerYear: 96, serviceBands: [], waitDays: 0, firstYear: 'share', maxHeld: 20, carryOver: null, carryExpiresMonths: 0, exceptions: [] };
  const fresh = await person('Hired in March', '2026-03-10');
  await earning().runFor({ ...rule, maxHeld: null }, fresh, day('2026-06-15'), settings);
  // March to June: four months begun, 8 hours each
  expect(await balance(fresh, 'sick')).toBe(32);
  const capped = await person('Capped', '2020-01-01');
  await earning().runFor(rule, capped, day('2026-12-20'), settings);
  expect(await balance(capped, 'sick')).toBe(20);
  // None in the first part year, where the rule says so; and nothing before the wait is over
  const none = await person('None the first year', '2026-04-01');
  expect(await earning().runFor({ ...rule, firstYear: 'none', maxHeld: null }, none, day('2026-09-01'), settings)).toEqual([]);
  const waiting = await person('Still waiting', '2026-08-01');
  expect(await earning().runFor({ ...rule, waitDays: 90, maxHeld: null }, waiting, day('2026-09-01'), settings)).toEqual([]);
});

test('as the year turns, what is over the carry-over expires, and what carried expires later less what was taken', async () => {
  const rule = { type: 'personal', group: 'hourly', mode: 'year_start', hoursPerYear: 0, serviceBands: [], waitDays: 0, firstYear: 'full', maxHeld: null, carryOver: 40, carryExpiresMonths: 3, exceptions: [] };
  const saver = await person('Saved up', '2018-01-01');
  await LeaveLine().create({ person: saver._id, type: 'personal', kind: 'opening', minutes: 100 * 60, at: day('2026-06-01') });
  await earning().runFor(rule, saver, day('2027-01-05'), settings);
  expect(await balance(saver, 'personal')).toBe(40);
  expect(await LeaveLine().findOne({ person: saver._id, marker: 'carry' }).lean()).toMatchObject({ carriedMinutes: 40 * 60, minutes: 0 });
  // Ten hours taken in February; in April what carried and was not taken expires
  await LeaveLine().create({ person: saver._id, type: 'personal', kind: 'taken', minutes: -10 * 60, at: day('2027-02-10') });
  await earning().runFor(rule, saver, day('2027-04-10'), settings);
  expect(await balance(saver, 'personal')).toBe(0);
  // Run again: nothing more expires, and nothing carries twice
  await earning().runFor(rule, saver, day('2027-05-10'), settings);
  expect(await LeaveLine().countDocuments({ person: saver._id, marker: { $in: ['carry', 'carry_expiry', 'carry_over'] } })).toBe(3);
});

test('the leave year can start on a date, or on each person\'s start date', () => {
  const someone = { hiredOn: day('2020-09-15') };
  expect(earning().leaveYearOf(someone, day('2026-03-01'), { leaveYear: { starts: 'date', date: '04-01' } }).start.toISOString().slice(0, 10)).toBe('2025-04-01');
  expect(earning().leaveYearOf(someone, day('2026-10-01'), { leaveYear: { starts: 'hire' } }).start.toISOString().slice(0, 10)).toBe('2026-09-15');
});
