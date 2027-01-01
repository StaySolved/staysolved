// tests/lineYear.test.js
// Twelve months of one line (services/lineYearService.js): month by month in the plant's
// months, with the year's totals; the numbers are the ones Issue Analytics gives.

const { startTestApp, stopTestApp, createAdminAgent, createAgentWithPermissions, starter } = require('./helpers/testApp');
const { expectStatus, createLine, reportIssue } = require('./helpers/fixtures');

let app;
let admin;
let operator;
let line;
let other;
const data = res => res.body.data;

beforeAll(async () => {
  app = await startTestApp();
  admin = await createAdminAgent(app);
  operator = await createAgentWithPermissions(app, starter('operator'), { email: 'year-op@test.local', roleKey: 'year_operator' });
  line = await createLine(admin, 'Year Line');
  other = await createLine(admin, 'Other Year Line');
});
afterAll(stopTestApp);

test('twelve months, oldest first, this month last; a line that is not one is refused; only for whoever sees the analytics', async () => {
  const year = data(await expectStatus(await admin.get('/api/analytics/line-year').query({ lineId: String(line._id) }), 200));
  expect(year.line.name).toBe('Year Line');
  expect(year.months).toHaveLength(12);
  const thisMonth = require('moment-timezone').tz(require('../config/timezone.config').getFacilityTimezone()).format('YYYY-MM');
  expect(year.months[11].month).toBe(thisMonth);
  expect(year.months.map(month => month.month)).toEqual([...year.months.map(month => month.month)].sort());
  expect(year.total).toMatchObject({ issues: 0, repeats: 0, fixHours: 0, checksOnTime: 0 });
  await expectStatus(await admin.get('/api/analytics/line-year').query({ lineId: 'nope' }), 404);
  await expectStatus(await operator.get('/api/analytics/line-year').query({ lineId: String(line._id) }), 403);
});

test('a month holds what happened on that line in it: problems, time to fix added up, holds, checks', async () => {
  const Issue = require('../models/Issue');
  const reported = await reportIssue(operator, line._id, { description: 'Belt slipping' });
  await expectStatus(await reportIssue(operator, other._id, { description: 'Belt slipping' }), 201);
  const id = (reported.body.data.issue || reported.body.data)._id;
  // Fixed 90 minutes after work started, two months ago
  const then = require('moment-timezone').tz(require('../config/timezone.config').getFacilityTimezone()).subtract(2, 'months').startOf('month').add(3, 'days').add(10, 'hours');
  await Issue.updateOne({ _id: id }, { $set: {
    createdAt: then.toDate(), inProgressAt: then.clone().add(10, 'minutes').toDate(), resolvedAt: then.clone().add(100, 'minutes').toDate(), status: 'resolved',
    'resolution.rootCause': 'worn_belt', 'resolution.resolvedAt': then.clone().add(100, 'minutes').toDate()
  } }, { timestamps: false, strict: false });
  await expectStatus(await admin.post('/api/quality/holds').send({ title: 'Pallet 7', source: 'stock', location: 'Dock', line: String(line._id) }), 201);
  const plan = data(await expectStatus(await admin.post('/api/checks/plans').send({ name: 'Year check', kind: 'inspection', place: String(line._id), fields: [{ name: 'Guard', type: 'pass_fail' }] }), 201));
  const check = data(await expectStatus(await admin.post(`/api/checks/plans/${plan._id}/start`).send({}), 200));
  await expectStatus(await admin.post(`/api/checks/${check._id}/finish`).send({ answers: { guard: 'pass' } }), 200);

  const year = data(await expectStatus(await admin.get('/api/analytics/line-year').query({ lineId: String(line._id) }), 200));
  const twoAgo = year.months[9];
  expect(twoAgo.month).toBe(then.format('YYYY-MM'));
  expect(twoAgo).toMatchObject({ issues: 1, fixHours: 1.5, fixMedian: 90, respondMedian: 10 });
  // This month: the hold and the check; not the other line's problem
  expect(year.months[11]).toMatchObject({ issues: 0, holds: 1, checksOnTime: 1 });
  expect(year.total).toMatchObject({ issues: 1, fixHours: 1.5, holds: 1, checksOnTime: 1, changeovers: 0 });
  // The month is the one Issue Analytics shows for that line and those dates
  const analytics = data(await expectStatus(await admin.get('/api/analytics/issues').query({ lineId: String(line._id), startDate: then.clone().startOf('month').toISOString(), endDate: then.clone().endOf('month').toISOString() }), 200));
  expect(analytics.summary).toMatchObject({ issues: 1, fixTotalMin: 90 });
});
