// tests/analytics.test.js
// Issue analytics: counts, time to respond and time to fix, groupings and filters.
// Issues are reported through the API, then their timestamps are set directly so every
// number has a known answer. Plant time is America/New_York, shifts start at 8, 16 and 0.

const request = require('supertest');
const mongoose = require('mongoose');
const { startTestApp, stopTestApp, createAdminAgent } = require('./helpers/testApp');
const { createLine, reportIssue, createResolutionOptions } = require('./helpers/fixtures');

let app;
let agent;
let lineA;
let lineB;

const MIN = 60 * 1000;
const at = iso => new Date(iso);
const RANGE = { startDate: '2026-11-09T05:00:00.000Z', endDate: '2026-11-16T05:00:00.000Z' }; // Mon-Mon, plant time

/** Report an issue, then give it known times and status. */
async function seedIssue(line, description, { createdAt, respondAfter, fixMinutes, status }) {
  const res = await reportIssue(agent, line._id, { description });
  expect(res.status).toBe(201);
  const id = (res.body.data.issue || res.body.data)._id;

  const created = at(createdAt);
  const inProgressAt = respondAfter !== undefined ? new Date(created.getTime() + respondAfter * MIN) : null;
  const fixStart = inProgressAt || created;
  const resolvedAt = fixMinutes !== undefined ? new Date(fixStart.getTime() + fixMinutes * MIN) : null;
  const set = {
    createdAt: created,
    inProgressAt,
    resolvedAt,
    status: status || (resolvedAt ? 'resolved' : inProgressAt ? 'in_progress' : 'open')
  };
  if (resolvedAt) set['resolution.rootCause'] = 'worn_part';
  // The report time moves, so the shift stamped at creation no longer applies: clear it
  await mongoose.model('Issue').collection.updateOne({ _id: new mongoose.Types.ObjectId(id) }, { $set: set, $unset: { shiftKey: '', shiftDate: '' } });
}

const getAnalytics = params => agent.get('/api/analytics/issues').query({ ...RANGE, ...params });

beforeAll(async () => {
  app = await startTestApp();
  agent = await createAdminAgent(app);
  lineA = await createLine(agent, 'Line A');
  lineB = await createLine(agent, 'Line B');
  await createResolutionOptions(agent);

  // Times are Eastern Standard Time (UTC-5)
  await seedIssue(lineA, 'Product jam', { createdAt: '2026-11-09T09:00:00-05:00', respondAfter: 10, fixMinutes: 40 });   // Mon, first shift
  await seedIssue(lineA, 'Product jam', { createdAt: '2026-11-09T10:00:00-05:00', respondAfter: 20, fixMinutes: 20 });   // Mon, first shift
  await seedIssue(lineA, 'Product jam', { createdAt: '2026-11-10T02:00:00-05:00', respondAfter: 30, fixMinutes: 120 });  // Tue, third shift
  await seedIssue(lineB, 'Underweight pack', { createdAt: '2026-11-10T17:00:00-05:00', fixMinutes: 60 });                // Tue, second shift, never marked in progress
  await seedIssue(lineB, 'Underweight pack', { createdAt: '2026-11-11T09:00:00-05:00' });                                // Wed, still open
  await seedIssue(lineA, 'Seal failure', { createdAt: '2026-11-11T12:00:00-05:00', respondAfter: 5, status: 'long_term_action' });
  // Outside the range
  await seedIssue(lineA, 'Product jam', { createdAt: '2026-11-02T09:00:00-05:00', respondAfter: 1, fixMinutes: 1 });
});

afterAll(stopTestApp);

// The issues behind one Pareto bar
describe('the issues behind a bar', () => {
  const getList = params => agent.get('/api/analytics/issues/list').query({ ...RANGE, ...params });

  test('one problem, with the same filters as the chart, newest first', async () => {
    const res = await getList({ problem: 'Product jam' });
    expect(res.status).toBe(200);
    expect(res.body.data.total).toBe(3);
    const [newest] = res.body.data.issues;
    expect(newest).toMatchObject({ description: 'Product jam', line: { name: 'Line A' }, rootCause: 'Worn part' });
    expect(new Date(newest.createdAt).toISOString()).toBe('2026-11-10T07:00:00.000Z');
    expect((await getList({ problem: 'Product jam', shift: 'third' })).body.data.total).toBe(1);
  });

  test('one root cause by its key, and only one kind of bar at a time', async () => {
    expect((await getList({ rootCause: 'worn_part' })).body.data.total).toBe(4);
    expect((await getList({})).status).toBe(400);
    expect((await getList({ problem: 'Product jam', rootCause: 'worn_part' })).status).toBe(400);
    expect((await agent.get('/api/analytics/issues/list').query({ ...RANGE, 'problem[$ne]': 'x' })).status).toBe(400);
  });
});

describe('issue analytics', () => {
  test('summary counts and times', async () => {
    const res = await getAnalytics();
    expect(res.status).toBe(200);
    const { summary } = res.body.data;
    expect(summary).toMatchObject({ issues: 6, resolved: 4, open: 2, fixFromReportCount: 1, untimedCount: 1 });
    // Respond: 10, 20, 30 (long-term action left out, never-started issue has none)
    expect(summary.respond).toMatchObject({ median: 20, count: 3 });
    // Fix: 20, 40, 60, 120
    expect(summary.fix).toMatchObject({ median: 50, count: 4 });
  });

  test('Pareto of problems and root causes', async () => {
    const { byProblem, byRootCause } = (await getAnalytics()).body.data;
    expect(byProblem.map(p => [p.label, p.count, p.cumulativePct])).toEqual([
      ['Product jam', 3, 50], ['Underweight pack', 2, 83.3], ['Seal failure', 1, 100]
    ]);
    expect(byRootCause).toEqual([expect.objectContaining({ key: 'worn_part', label: 'Worn part', count: 4, cumulativePct: 100 })]);
  });

  // "Did it hold?": a cause can be fixed correctly every time and still come back. A fix
  // counts against its cause when the same problem is back on the same line within a week and
  // is fixed with the same root cause again.
  test('each root cause says how many of its fixes came back within a week', async () => {
    const all = (await getAnalytics()).body.data.byRootCause.find(c => c.key === 'worn_part');
    // Line A's jam: fixed Mon 9:50 and back at 10:00, fixed 10:40 and back Tue 2:00 (each
    // return fixed with the same worn part), fixed Tue 4:30 and not seen again. Line B's
    // underweight pack: fixed Tue 18:00, back Wed 9:00 and not fixed yet, so its cause is not known.
    expect(all).toMatchObject({ count: 4, cameBackWithinWeek: 2 });
    expect((await getAnalytics({ lineId: String(lineB._id) })).body.data.byRootCause[0]).toMatchObject({ count: 1, cameBackWithinWeek: 0 });
    const Issue = mongoose.model('Issue');
    const back = await Issue.findOne({ line: lineB._id, description: 'Underweight pack', createdAt: at('2026-11-11T09:00:00-05:00') });
    expect(back).toBeTruthy();
    // Fixed with another cause, it is another story: the first fix still held
    await Issue.collection.updateOne({ _id: back._id }, { $set: { status: 'resolved', resolvedAt: at('2026-11-11T10:00:00-05:00'), 'resolution.rootCause': 'operator_error' } });
    expect((await getAnalytics({ lineId: String(lineB._id) })).body.data.byRootCause.find(c => c.key === 'worn_part')).toMatchObject({ count: 1, cameBackWithinWeek: 0 });
    // Fixed with the same cause, the first fix did not hold
    await Issue.collection.updateOne({ _id: back._id }, { $set: { 'resolution.rootCause': 'worn_part' } });
    const lineBOnly = (await getAnalytics({ lineId: String(lineB._id) })).body.data.byRootCause[0];
    expect(lineBOnly).toMatchObject({ count: 2, cameBackWithinWeek: 1 });
    // The fixes counted are the shift's; the report that shows a fix didn't hold can be on any shift
    const firstShift = (await getAnalytics({ shift: 'first' })).body.data.byRootCause[0];
    expect(firstShift).toMatchObject({ count: 3, cameBackWithinWeek: 2 });
    // The same problem on another line is not this line's fix coming back
    const jamElsewhere = await reportIssue(agent, lineB._id, { description: 'Product jam' });
    await Issue.collection.updateOne({ _id: new mongoose.Types.ObjectId((jamElsewhere.body.data.issue || jamElsewhere.body.data)._id) }, { $set: { createdAt: at('2026-11-10T06:00:00-05:00') } });
    expect((await getAnalytics({ lineId: String(lineA._id) })).body.data.byRootCause[0]).toMatchObject({ count: 3, cameBackWithinWeek: 2 });
    await Issue.collection.deleteOne({ _id: new mongoose.Types.ObjectId((jamElsewhere.body.data.issue || jamElsewhere.body.data)._id) });
    // The same problem seen again during a trial run does not count against the fix: line B's
    // underweight pack came back on Wednesday, and that report is now a trial run's
    await Issue.collection.updateOne({ _id: back._id }, { $set: { trial: true } });
    const withTrial = (await getAnalytics({ lineId: String(lineB._id) })).body.data;
    expect(withTrial.byRootCause[0]).toMatchObject({ count: 1, cameBackWithinWeek: 0 });
    expect(withTrial.summary.trialIssues).toBe(1);
    // As it was: open, with no cause, on the line
    await Issue.collection.updateOne({ _id: back._id }, { $set: { trial: false, status: 'open', resolvedAt: null }, $unset: { 'resolution.rootCause': '' } });
  });

  test('by machine, shift, weekday and hour, and week', async () => {
    const { byLine, byShift, heatmap, trend, top } = (await getAnalytics()).body.data;
    expect(byLine.map(m => [m.label, m.count])).toEqual([['Line A', 4], ['Line B', 2]]);
    expect(byShift.map(s => [s.key, s.count, s.fix.median])).toEqual([['first', 4, 30], ['second', 1, 60], ['third', 1, 120]]);
    expect(heatmap).toEqual(expect.arrayContaining([{ weekday: 1, hour: 9, count: 1 }, { weekday: 2, hour: 2, count: 1 }]));
    expect(trend).toEqual([expect.objectContaining({ week: '2026-11-09', count: 6 })]);
    expect(top[0]).toMatchObject({ problem: 'Product jam', line: 'Line A', count: 3 });
  });

  test('filters by machine and shift', async () => {
    const one = (await getAnalytics({ lineId: lineB._id })).body.data;
    expect(one.summary.issues).toBe(2);
    expect(one.byLine.map(m => m.label)).toEqual(['Line B']);

    const night = (await getAnalytics({ shift: 'third' })).body.data;
    expect(night.summary.issues).toBe(1);
    expect(night.summary.fix.median).toBe(120);
  });

  test('bad filters are refused', async () => {
    // Any shift's key is taken (the plant may have removed that shift since); what cannot be a key is refused
    expect((await getAnalytics({ shift: 'Night Shift!' })).status).toBe(400);
    expect((await getAnalytics({ shift: 'a-shift-long-gone' })).body.data.summary.issues).toBe(0);
    expect((await getAnalytics({ lineId: 'not-an-id' })).status).toBe(400);
    expect((await getAnalytics({ startDate: RANGE.endDate, endDate: RANGE.startDate })).status).toBe(400);
    expect((await getAnalytics({ startDate: '2024-01-01', endDate: '2026-01-01' })).status).toBe(400);
  });

  test('Pareto copes with ties and groups without a name (issues with no station)', () => {
    const { pareto } = require('../services/issueAnalyticsService');
    const rows = pareto([{ label: null, count: 2 }, { label: 'Wrapper', count: 2 }, { label: 'Mixer', count: 4 }], 8);
    expect(rows.map(r => [r.label, r.cumulativePct])).toEqual([['Mixer', 50], [null, 75], ['Wrapper', 100]]);
  });

  test('Merlin issue statistics give the same numbers as the page', async () => {
    const { handleGetStatistics } = require('../services/merlinToolHandlers');
    // Fresh issues, reported now: outside the fixed range the other tests use
    await reportIssue(agent, lineB._id, { description: 'Label misprint' });
    await reportIssue(agent, lineA._id, { description: 'Film break' });

    const merlin = await handleGetStatistics({ domain: 'issues', days: 1 });
    const page = (await agent.get('/api/analytics/issues').query({ startDate: new Date(Date.now() - 86400000).toISOString() })).body.data;
    expect(merlin.summary.totalIssues).toBe(page.summary.issues);
    expect(merlin.breakdown.map(r => r.label)).toEqual(page.byProblem.map(r => r.label));
    expect(merlin.timeDefinitions).toMatch(/do not call them downtime/);

    const byLine = await handleGetStatistics({ domain: 'issues', days: 1, groupBy: 'line' });
    expect(byLine.breakdown.map(r => r.label).sort()).toEqual(['Line A', 'Line B']);

    const lineBOnly = await handleGetStatistics({ domain: 'issues', days: 1, lineName: 'Line B' });
    expect(lineBOnly.summary.totalIssues).toBe(page.byLine.find(m => m.label === 'Line B').count);

    const ambiguous = await handleGetStatistics({ domain: 'issues', days: 1, lineName: 'Line' });
    expect(ambiguous.matches).toEqual(expect.arrayContaining(['Line A', 'Line B']));
  });

  test('needs a signed-in user', async () => {
    expect((await request(app).get('/api/analytics/issues')).status).toBe(401);
  });
  // Merlin's page lists each line with its figures. The query behind it joins the issues to
  // their lines; it asks the line's model where lines are kept, and reads the line's name.
  test('Merlin\'s summary lists each line by name with its issues', async () => {
    // (it reads the last 30 days, so it is given fresh issues of its own: the seeded week
    // above falls out of that window as the calendar moves on)
    await reportIssue(agent, lineA._id, { description: 'Glue skip' });
    await reportIssue(agent, lineA._id, { description: 'Torn sleeve' });
    const rows = await require('../services/aiService').calculateLinePerformance();
    expect(rows.map(r => r.lineName).sort()).toEqual(['Line A', 'Line B']);
    const total = name => rows.find(r => r.lineName === name).totalIssues;
    expect(total('Line A')).toBeGreaterThan(total('Line B'));
  });
});
