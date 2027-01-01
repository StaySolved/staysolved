// tests/timeline.test.js
// A line's timeline (GET /api/timeline): the events of one issue's life in order, the
// filters, the pages, and who may read it (the fix on a resolved issue is checked in seenBefore.test.js).

const moment = require('moment-timezone');
const mongoose = require('mongoose');
const request = require('supertest');
const { startTestApp, stopTestApp, createAdminAgent, createAgentWithPermissions } = require('./helpers/testApp');
const { createLine, reportIssue, createResolutionOptions } = require('./helpers/fixtures');
const { getFacilityTimezone } = require('../config/timezone.config');

let app;
let admin;
let line;
let other;
let jam;

const issueId = res => (res.body.data.issue || res.body.data)._id;
const timeline = (query, agent = admin) => agent.get('/api/timeline').query({ lineId: String(line._id), limit: 100, ...query });
const types = events => events.map(e => e.eventType);

beforeAll(async () => {
  app = await startTestApp();
  admin = await createAdminAgent(app);
  line = await createLine(admin, 'Line Timeline');
  other = await createLine(admin, 'Line Elsewhere');
  const options = await createResolutionOptions(admin);

  // One issue from report to fix, with a note on the way; one more that stays open
  jam = issueId(await reportIssue(admin, line._id, { description: 'Carton jam', additionalComments: 'At the erector' }));
  const base = `/api/lines/${line._id}/issues/${jam}`;
  await admin.put(base).send({ status: 'in_progress' });
  await admin.post(`${base}/work-notes`).send({ text: 'Glue nozzle is blocked' });
  await admin.put(base).send({ status: 'resolved', resolution: { rootCause: options.rootCause, actionsTaken: [options.actionTaken], additionalComments: 'Cleaned the glue nozzle' } });
  await reportIssue(admin, line._id, { description: 'Label skew' });
  await reportIssue(admin, other._id, { description: 'Not on this line' });
});

afterAll(stopTestApp);

describe('a line\'s timeline', () => {
  test('tells an issue\'s life, newest first: reported, started, the note, fixed', async () => {
    const res = await timeline();
    expect(res.status).toBe(200);
    const { events, summary, pagination } = res.body.data;
    const ofJam = events.filter(e => e.sourceId === jam);
    const times = ofJam.map(e => new Date(e.timestamp).getTime());
    expect(times).toEqual([...times].sort((a, b) => b - a));
    expect(types(ofJam)).toEqual(expect.arrayContaining(['issue_created', 'issue_resolved']));
    expect(types(ofJam).indexOf('issue_resolved')).toBeLessThan(types(ofJam).indexOf('issue_created'));

    const reported = ofJam.find(e => e.eventType === 'issue_created');
    expect(reported).toMatchObject({ category: 'issue', description: 'Carton jam', sourceType: 'Issue', actor: { name: expect.any(String) } });
    expect(reported.metadata).toMatchObject({ status: 'resolved', lineName: 'Line Timeline', fix: { rootCause: 'Worn part', details: 'Cleaned the glue nozzle' } });
    const note = ofJam.find(e => e.category === 'workNote' && e.description === 'Glue nozzle is blocked');
    expect(note).toBeDefined();
    expect(note.metadata.messageKey).toBeNull();
    // A note the app wrote carries its message and values, to be said in the reader's language
    const written = ofJam.filter(e => e.category === 'workNote' && e.metadata.isSystemGenerated);
    expect(written.length).toBeGreaterThan(0);
    written.forEach(e => expect(e.metadata.messageKey).toEqual(expect.any(String)));
    expect(ofJam.find(e => e.eventType === 'issue_resolved').metadata.rootCause).toBe('Worn part');

    // Only this line's events, and the counts match what is listed
    expect(events.map(e => e.description)).not.toContain('Not on this line');
    expect(summary.total).toBe(events.length);
    expect(summary.issues).toBe(events.filter(e => e.category === 'issue').length);
    expect(summary.workNotes).toBe(events.filter(e => e.category === 'workNote').length);
    expect(pagination).toMatchObject({ page: 1 });
  });

  test('can be narrowed to one kind of event and to words', async () => {
    const notes = (await timeline({ eventTypes: 'workNotes' })).body.data.events;
    expect(notes.length).toBeGreaterThan(0);
    notes.forEach(e => expect(e.category).toBe('workNote'));

    const onlyIssues = (await timeline({ eventTypes: 'issues' })).body.data.events;
    onlyIssues.forEach(e => expect(e.category).toBe('issue'));
    expect(onlyIssues.filter(e => e.eventType === 'issue_created').map(e => e.description).sort()).toEqual(['Carton jam', 'Label skew']);

    const found = (await timeline({ eventTypes: 'issues', search: 'label' })).body.data.events;
    expect(found.map(e => e.description)).toEqual(['Label skew']);
  });

  test('covers today unless other days are asked for', async () => {
    const yesterday = moment.tz(getFacilityTimezone()).subtract(1, 'day').format('YYYY-MM-DD');
    const before = (await timeline({ startDate: yesterday, endDate: yesterday })).body.data;
    expect(before.events).toEqual([]);
    expect(before.summary.total).toBe(0);
    const both = (await timeline({ startDate: yesterday, endDate: moment.tz(getFacilityTimezone()).format('YYYY-MM-DD') })).body.data;
    expect(both.summary.total).toBe((await timeline()).body.data.summary.total);
  });

  test('comes in pages that together hold every event once', async () => {
    const all = (await timeline()).body.data.events;
    const first = (await timeline({ limit: 2, page: 1 })).body.data;
    const second = (await timeline({ limit: 2, page: 2 })).body.data;
    expect(first.events.map(e => e._id)).toEqual(all.slice(0, 2).map(e => e._id));
    expect(second.events.map(e => e._id)).toEqual(all.slice(2, 4).map(e => e._id));
    expect(first.pagination).toMatchObject({ page: 1, limit: 2 });
    expect(first.summary.total).toBe(all.length);
  });

  test('needs a line that exists', async () => {
    expect((await admin.get('/api/timeline')).status).toBe(400);
    expect((await admin.get('/api/timeline').query({ lineId: 'not-an-id' })).status).toBe(400);
    expect((await admin.get('/api/timeline').query({ lineId: String(new mongoose.Types.ObjectId()) })).status).toBe(404);
  });

  test('is read only by someone who can see the lines', async () => {
    expect((await request(app).get('/api/timeline').query({ lineId: String(line._id) })).status).toBe(401);
    const visitor = await createAgentWithPermissions(app, ['VIEW_KAIZEN'], { email: 'visitor@timeline.test' });
    expect((await timeline({}, visitor)).status).toBe(403);
    const viewer = await createAgentWithPermissions(app, ['VIEW_LINES'], { email: 'viewer@timeline.test' });
    expect((await timeline({}, viewer)).status).toBe(200);
  });
});
