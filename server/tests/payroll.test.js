// tests/payroll.test.js
// HR and leave: a pay period's hours taken per person by pay code; closed once it is
// sent, after which a correction to a day in it shows as a change in the next; who is off,
// with the type only where the leave type or the person's permission lets it show; absence
// by month.

const mongoose = require('mongoose');
const { startTestApp, stopTestApp, createAdminAgent, createAgentWithPermissions } = require('./helpers/testApp');

let app;
let admin;
let supervisor;
let person;
const data = res => res.body.data;
const at = day => new Date(`${day}T12:00:00.000Z`);
const line = (day, type, hours, kind = 'taken') => mongoose.model('LeaveLine').create({ person: person._id, type, kind, minutes: (kind === 'taken' ? -1 : 1) * hours * 60, at: at(day) });

beforeAll(async () => {
  app = await startTestApp();
  admin = await createAdminAgent(app);
  await admin.put('/api/plant-settings/modules').send({ modules: { hr: true } });
  await admin.put('/api/hr/settings').send({ payPeriod: { length: 'two_weeks', anchor: '2026-01-05' } });
  supervisor = await createAgentWithPermissions(app, ['VIEW_SHIFT_REPORTS'], { email: 'pay.sup@test.local', roleKey: 'pay_sup' });
  person = await mongoose.model('User').create({ name: 'Paid Person', noSignIn: true, badgeNumber: '4411' });
});
afterAll(stopTestApp);

test('the pay periods follow HR\'s setting', () => {
  const { periodOf } = require('../services/payrollService');
  expect(periodOf('2026-01-20', { payPeriod: { length: 'two_weeks', anchor: '2026-01-05' } })).toEqual({ start: '2026-01-19', end: '2026-02-01' });
  expect(periodOf('2026-02-20', { payPeriod: { length: 'half_month' } })).toEqual({ start: '2026-02-16', end: '2026-02-28' });
  expect(periodOf('2026-02-10', { payPeriod: { length: 'month' } })).toEqual({ start: '2026-02-01', end: '2026-02-28' });
  expect(periodOf('2026-01-11', { payPeriod: { length: 'week', anchor: '2026-01-05' } })).toEqual({ start: '2026-01-05', end: '2026-01-11' });
});

test('a period\'s hours by pay code; closed once sent, a later correction shows in the next as a change', async () => {
  await line('2026-01-20', 'vacation', 8);
  await line('2026-01-21', 'vacation', 8);
  await line('2026-01-22', 'unpaid', 4);
  expect((await supervisor.get('/api/hr/payroll').query({ day: '2026-01-20' })).status).toBe(403);
  const sent = data(await admin.get('/api/hr/payroll').query({ day: '2026-01-20' }));
  expect(sent.period).toEqual({ start: '2026-01-19', end: '2026-02-01' });
  expect(sent.rows.map(row => [row.payCode, row.hours, row.change, row.badge])).toEqual(expect.arrayContaining([['VAC', 16, false, '4411'], ['UNP', 4, false, '4411']]));
  expect(data(await admin.post('/api/hr/payroll/close').send({ day: '2026-01-20' })).lines).toBe(3);
  expect((await admin.post('/api/hr/payroll/close').send({ day: '2026-01-20' })).status).toBe(409);
  // A day in the closed period is given back afterwards: it is in the next period, as a change
  await line('2026-01-21', 'vacation', 8, 'returned');
  const next = data(await admin.get('/api/hr/payroll').query({ day: '2026-02-03' }));
  expect(next.rows).toEqual([expect.objectContaining({ payCode: 'VAC', hours: -8, change: true })]);
  // The closed period still reads as it was sent
  expect(data(await admin.get('/api/hr/payroll').query({ day: '2026-01-20' })).rows.find(row => row.payCode === 'VAC').hours).toBe(16);
});

test('who is off says the type only where the leave type or the permission lets it, and absence by month adds up', async () => {
  await line('2026-03-02', 'sick', 8);
  await line('2026-03-03', 'vacation', 8);
  const off = data(await supervisor.get('/api/hr/off').query({ from: '2026-03-01', to: '2026-03-07' })).off;
  // Vacation shows its type to a supervisor; sick shows only "off"
  expect(off.map(one => [one.day, one.says])).toEqual([['2026-03-02', null], ['2026-03-03', 'Vacation']]);
  const byAdmin = data(await admin.get('/api/hr/off').query({ from: '2026-03-01', to: '2026-03-07' })).off;
  expect(byAdmin[0].says).toBe('Sick');
  expect((await supervisor.get('/api/hr/absence-by-month')).status).toBe(403);
  const months = data(await admin.get('/api/hr/absence-by-month').query({ months: 36 })).months;
  expect(months.find(one => one.month === '2026-03')).toMatchObject({ minutes: 16 * 60, byType: { sick: 480, vacation: 480 } });
});
