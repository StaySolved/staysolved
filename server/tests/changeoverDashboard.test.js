// tests/changeoverDashboard.test.js
// The Changeover Dashboard's time is the median of the last 28 days, as every other time in
// the app (it was an average, "Avg Duration", beside the medians: one long changeover pulled
// it up).

const mongoose = require('mongoose');
const { startTestApp, stopTestApp, createAdminAgent } = require('./helpers/testApp');

let app;
let admin;

beforeAll(async () => {
  app = await startTestApp();
  admin = await createAdminAgent(app);
});
afterAll(stopTestApp);

const MINUTE = 60 * 1000;
const DAY = 24 * 60 * MINUTE;

test('the dashboard says the median time of the last 28 days, not the average', async () => {
  const ChangeoverExecution = require('../models/ChangeoverExecution');
  const done = (daysAgo, minutes) => {
    const actualCompletion = new Date(Date.now() - daysAgo * DAY);
    return {
      changeoverId: `CO-T-${daysAgo}-${minutes}`, lineId: new mongoose.Types.ObjectId(), status: 'completed',
      actualStart: new Date(actualCompletion.getTime() - minutes * MINUTE), actualCompletion, deletedAt: null
    };
  };
  // 20, 30 and one long one in the last 28 days; one older that doesn't count
  await ChangeoverExecution.collection.insertMany([done(2, 20), done(5, 30), done(9, 250), done(40, 5)]);

  const res = await admin.get('/api/changeovers/dashboard');
  expect(res.status).toBe(200);
  const { stats } = res.body.data;
  expect(stats.medianDuration).toBe(30);
  expect(stats.medianDays).toBe(28);
  expect(stats.avgDuration).toBeUndefined();
});
