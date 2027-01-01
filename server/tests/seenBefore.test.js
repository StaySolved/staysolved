// tests/seenBefore.test.js
// "Seen before": on an open issue, how often the same problem was
// fixed on the same line, the most common root cause and the fix that held, built from the
// same query as Merlin's past fixes (services/pastFixesService.js). And the Line Timeline
// showing how a resolved issue was fixed, by name.

const { startTestApp, stopTestApp, createAdminAgent } = require('./helpers/testApp');
const mongoose = require('mongoose');
const Issue = require('../models/Issue');
const { createLine, reportIssue, expectStatus } = require('./helpers/fixtures');

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

let agent;
let line;
let otherLine;

const issueId = res => (res.body.data.issue || res.body.data)._id;

/** Report a problem on a line, start it and resolve it with this root cause and actions */
async function fixed(line, description, rootCause, actionsTaken) {
  const id = issueId(await expectStatus(await reportIssue(agent, line._id, { description }), 201));
  await expectStatus(await agent.put(`/api/lines/${line._id}/issues/${id}`).send({ status: 'in_progress' }), 200);
  await expectStatus(await agent.put(`/api/lines/${line._id}/issues/${id}`).send({
    status: 'resolved',
    resolution: { rootCause, actionsTaken, additionalComments: 'Fixed' }
  }), 200);
  return id;
}

const seenBefore = async (line, id) => agent.get(`/api/lines/${line._id}/issues/${id}/seen-before`);

beforeAll(async () => {
  const app = await startTestApp();
  agent = await createAdminAgent(app);
  line = await createLine(agent, 'Line Seen');
  otherLine = await createLine(agent, 'Line Elsewhere');
  for (const [key, label] of [['bad_roll', 'Bad film roll'], ['splice', 'Misaligned splice']]) {
    await expectStatus(await agent.post('/api/resolution/root-causes').send({ key, label }), 201);
  }
  for (const [key, label] of [['changed_roll', 'Changed the film roll'], ['realigned', 'Realigned the splice table']]) {
    await expectStatus(await agent.post('/api/resolution/actions-taken').send({ key, label }), 201);
  }
});

afterAll(stopTestApp);

describe('seen before', () => {
  test('stays hidden under two past fixes', async () => {
    await fixed(line, 'Film break', 'bad_roll', ['changed_roll']);
    const open = issueId(await reportIssue(agent, line._id, { description: 'Film break' }));
    const res = await seenBefore(line, open);
    expect(res.status).toBe(200);
    expect(res.body.data.seenBefore).toBeNull();
    // Close it again so the next test can report the problem afresh
    await expectStatus(await agent.put(`/api/lines/${line._id}/issues/${open}`).send({
      status: 'resolved', resolution: { rootCause: 'bad_roll', actionsTaken: ['changed_roll'], additionalComments: 'Fixed' }
    }), 200);
  });

  test('counts the same problem on the same line, and suggests the fix that held, not the one done most', async () => {
    // Now 2 bad rolls on this line, each fixed again with the same cause; add one more
    // roll change (the last, which held), the splice that held, and noise elsewhere
    await fixed(line, 'Film break', 'bad_roll', ['changed_roll']);
    await fixed(line, 'Film break', 'splice', ['realigned']);
    await fixed(line, 'Product jam', 'splice', ['realigned']);
    await fixed(otherLine, 'Film break', 'splice', ['realigned']);

    // All of it a month ago, so each fix has had its days to come back or hold
    await Issue.collection.updateMany({}, [{ $set: { createdAt: { $subtract: ['$createdAt', 30 * DAY] }, resolvedAt: { $subtract: ['$resolvedAt', 30 * DAY] } } }]);

    const open = issueId(await reportIssue(agent, line._id, { description: 'Film break' }));
    const { seenBefore: seen } = (await seenBefore(line, open)).body.data;
    expect(seen.total).toBe(4);
    expect(seen.topCause).toEqual({ key: 'bad_roll', label: 'Bad film roll', times: 3 });
    // The roll was changed 3 times and came back twice: the splice, done once, held, but
    // once is too soon to call it the fix (no "Use this fix")
    expect(seen.bestFix).toMatchObject({
      rootCause: 'splice', rootCauseLabel: 'Misaligned splice', actions: ['realigned'], actionLabels: ['Realigned the splice table'], times: 1, held: 1, proven: false
    });
    expect(seen.didNotHold).toMatchObject({ rootCause: 'bad_roll', actionLabels: ['Changed the film roll'], times: 3, cameBack: 2 });
    expect(seen.rootCauses).toEqual(['bad_roll', 'splice']);
    expect(seen.actions).toEqual(['changed_roll', 'realigned']);

    // The splice realigned a second time, 20 days ago, and it held again: now it is the fix
    await expectStatus(await agent.put(`/api/lines/${line._id}/issues/${open}`).send({ status: 'in_progress' }), 200);
    await expectStatus(await agent.put(`/api/lines/${line._id}/issues/${open}`).send({
      status: 'resolved', resolution: { rootCause: 'splice', actionsTaken: ['realigned'], additionalComments: 'Fixed' }
    }), 200);
    await Issue.collection.updateOne({ _id: new mongoose.Types.ObjectId(open) }, { $set: { createdAt: new Date(Date.now() - 20 * DAY - HOUR), resolvedAt: new Date(Date.now() - 20 * DAY) } });
    const next = issueId(await reportIssue(agent, line._id, { description: 'Film break' }));
    const { seenBefore: now } = (await seenBefore(line, next)).body.data;
    expect(now.bestFix).toMatchObject({ rootCause: 'splice', times: 2, held: 2, proven: true });
  });

  test('a fix from the last few days has not held yet: it has only not come back yet', async () => {
    const fresh = await createLine(agent, 'Line Fresh');
    await fixed(fresh, 'Film break', 'splice', ['realigned']);
    await fixed(fresh, 'Film break', 'splice', ['realigned']);
    const open = issueId(await reportIssue(agent, fresh._id, { description: 'Film break' }));
    const { seenBefore: seen } = (await seenBefore(fresh, open)).body.data;
    // (the first came back with the same cause, so it is settled and did not hold; the second is too new)
    expect(seen.bestFix).toMatchObject({ times: 2, held: 0, proven: false });
  });

  test('a fix that held nearly every time outranks one that held once', async () => {
    const steady = await createLine(agent, 'Line Steady');
    // Days ago each was fixed: the roll changed 5 times, and only the one 40 days ago came
    // back (the next day); the splice realigned once, and it held too
    const history = [[80, 'bad_roll'], [60, 'bad_roll'], [40, 'bad_roll'], [39, 'bad_roll'], [20, 'splice'], [5, 'bad_roll']];
    for (const [daysAgo, cause] of history) {
      const id = await fixed(steady, 'Film break', cause, cause === 'splice' ? ['realigned'] : ['changed_roll']);
      const at = new Date(Date.now() - daysAgo * DAY);
      await Issue.collection.updateOne({ _id: new mongoose.Types.ObjectId(id) }, { $set: { createdAt: new Date(at.getTime() - HOUR), resolvedAt: at } });
    }
    const open = issueId(await reportIssue(agent, steady._id, { description: 'Film break' }));
    const { seenBefore: seen } = (await seenBefore(steady, open)).body.data;
    // (the roll changed 5 days ago has not had its 7 days yet: 4 settled, 3 held)
    expect(seen.bestFix).toMatchObject({ rootCause: 'bad_roll', times: 5, held: 3, proven: true });
    expect(seen.didNotHold).toBeNull();
  });

  test('refuses a bad id and an issue on another line', async () => {
    const open = issueId(await reportIssue(agent, line._id, { description: 'Product jam' }));
    expect((await agent.get(`/api/lines/${line._id}/issues/not-an-id/seen-before`)).status).toBe(400);
    expect((await seenBefore(otherLine, open)).status).toBe(404);
  });
});

describe('the timeline shows the fix', () => {
  test('a resolved issue reads as fixed, with who fixed it, the root cause and the actions by name', async () => {
    // (the fixes above were moved back a month)
    const res = await agent.get('/api/timeline').query({ lineId: line._id, eventTypes: 'issues', limit: 100, startDate: new Date(Date.now() - 60 * DAY).toISOString() });
    expect(res.status).toBe(200);
    const events = res.body.data.events;
    const reported = events.find(e => e.eventType === 'issue_created' && e.metadata.status === 'resolved');
    expect(reported.metadata).toMatchObject({ lineName: 'Line Seen', fix: { rootCause: expect.any(String), fixedBy: expect.any(Array) } });
    expect(['Bad film roll', 'Misaligned splice']).toContain(reported.metadata.fix.rootCause);
    const resolved = events.find(e => e.eventType === 'issue_resolved');
    expect(['Bad film roll', 'Misaligned splice']).toContain(resolved.metadata.rootCause);
    expect(resolved.metadata.actionsTaken.every(a => !a.includes('_'))).toBe(true);
  });
});
