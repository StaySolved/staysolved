// tests/temporaryFix.test.js
// A fix marked temporary (a zip tie that gets the line running at 3 a.m.) stays in front of
// every shift until someone makes it permanent: on the board's count, in the list the Shift
// Report reads, and in the resolve form the next time the same problem is fixed on that line.

const { startTestApp, stopTestApp, createAdminAgent, createAgentWithPermissions, starter } = require('./helpers/testApp');
const { createLine, reportIssue, createResolutionOptions } = require('./helpers/fixtures');

let app;
let admin;
let line;
let other;
let options;

beforeAll(async () => {
  app = await startTestApp();
  admin = await createAdminAgent(app);
  line = await createLine(admin, 'Line Temp');
  other = await createLine(admin, 'Line Other');
  options = await createResolutionOptions(admin);
});
afterAll(stopTestApp);

const idOf = res => (res.body.data.issue || res.body.data)._id;
const fix = (extra = {}, more = {}) => ({
  status: 'resolved',
  resolution: { rootCause: options.rootCause, actionsTaken: [options.actionTaken], additionalComments: 'Held with a zip tie', ...extra },
  ...more
});
const boardCount = async (line) => {
  const board = await admin.get('/api/dashboard/lines');
  return board.body.data.lines.find(m => String(m._id) === String(line._id)).temporaryFixCount;
};
const inPlace = async query => (await admin.get('/api/lines/temporary-fixes').query(query || {})).body.data.fixes;

describe('a temporary fix', () => {
  let first;

  test('is kept with what the proper fix needs, and shows on the board and in the list', async () => {
    first = idOf(await reportIssue(admin, line._id, { description: 'Guard rattles' }));
    const res = await admin.put(`/api/lines/${line._id}/issues/${first}`).send(fix({ isTemporary: true, temporaryNeeds: 'A new bracket, on order' }));
    expect(res.status).toBe(200);
    expect(res.body.data.resolution.temporary).toMatchObject({ isTemporary: true, needs: 'A new bracket, on order' });
    expect(res.body.data.resolution.temporary.madePermanentAt ?? null).toBeNull();

    expect(await boardCount(line)).toBe(1);
    expect(await boardCount(other)).toBe(0);
    const fixes = await inPlace();
    expect(fixes).toHaveLength(1);
    expect(fixes[0]).toMatchObject({ problem: 'Guard rattles', needs: 'A new bracket, on order', rootCause: 'Worn part', line: { name: 'Line Temp' }, fixedBy: [expect.any(String)] });
    expect(await inPlace({ lineId: String(other._id) })).toHaveLength(0);
  });

  test('an ordinary fix is not one, and the form with photos sends the tick as text', async () => {
    const plain = idOf(await reportIssue(admin, other._id, { description: 'Belt slip' }));
    const saved = await admin.put(`/api/lines/${other._id}/issues/${plain}`).send(fix());
    expect(saved.body.data.resolution.temporary.isTemporary).toBe(false);
    expect(await boardCount(other)).toBe(0);

    const withPhotos = idOf(await reportIssue(admin, other._id, { description: 'Label skew' }));
    const res = await admin.put(`/api/lines/${other._id}/issues/${withPhotos}/resolve-with-attachments`)
      .field('status', 'resolved').field('resolution[rootCause]', options.rootCause).field('resolution[actionsTaken][0]', options.actionTaken)
      .field('resolution[isTemporary]', 'true').field('resolution[temporaryNeeds]', 'New label roll holder');
    expect(res.status).toBe(200);
    expect(res.body.data.resolution.temporary).toMatchObject({ isTemporary: true, needs: 'New label roll holder' });
    expect(await boardCount(other)).toBe(1);
  });

  test('the resolve form is told when the same problem has a temporary fix in place on that line', async () => {
    const again = idOf(await reportIssue(admin, line._id, { description: 'Guard rattles' }));
    const seen = await admin.get(`/api/lines/${line._id}/issues/${again}/seen-before`);
    expect(seen.body.data.temporaryFix).toMatchObject({ issueId: first, needs: 'A new bracket, on order', fixedBy: [expect.any(String)] });
    // Another problem on the line, or the same problem on another line: nothing to make permanent
    const elsewhere = idOf(await reportIssue(admin, other._id, { description: 'Guard rattles' }));
    expect((await admin.get(`/api/lines/${other._id}/issues/${elsewhere}/seen-before`)).body.data.temporaryFix).toBeNull();

    // A second temporary fix can't make the first permanent
    const stillTemporary = await admin.put(`/api/lines/${line._id}/issues/${again}`).send(fix({ isTemporary: true }, { makesPermanent: true }));
    expect(stillTemporary.status).toBe(200);
    expect(await boardCount(line)).toBe(2);
  });

  test('fixing the same problem properly makes the ones in place permanent, with who and when', async () => {
    const proper = idOf(await reportIssue(admin, line._id, { description: 'Guard rattles' }));
    const tech = await createAgentWithPermissions(app, starter('technician'), { email: 'tech@test.local', roleKey: 'test_tech' });
    expect((await tech.put(`/api/lines/${line._id}/issues/${proper}`).send(fix({ additionalComments: 'Fitted the new bracket' }, { makesPermanent: true }))).status).toBe(200);

    expect(await boardCount(line)).toBe(0);
    expect(await inPlace({ lineId: String(line._id) })).toHaveLength(0);
    const Issue = require('../models/Issue');
    const earlier = await Issue.findById(first).lean();
    expect(earlier.resolution.temporary.madePermanentAt).toBeInstanceOf(Date);
    expect(String(earlier.resolution.temporary.madePermanentByIssue)).toBe(proper);
    expect(earlier.workNotes.some(n => n.eventType === 'made_permanent' && n.messageKey === 'madePermanent')).toBe(true);
    // It stays in the history as the temporary fix it was
    expect(earlier.resolution.temporary.isTemporary).toBe(true);
    expect(earlier.status).toBe('resolved');
  });

  test('anyone who can resolve issues can mark one made permanent, once', async () => {
    const id = idOf(await reportIssue(admin, other._id, { description: 'Chute blocked' }));
    await admin.put(`/api/lines/${other._id}/issues/${id}`).send(fix({ isTemporary: true }));
    const before = await boardCount(other);
    const tech = await createAgentWithPermissions(app, starter('technician'), { email: 'tech2@test.local', roleKey: 'test_tech2' });
    const url = `/api/lines/${other._id}/issues/${id}/made-permanent`;
    const res = await tech.post(url);
    expect(res.status).toBe(200);
    expect(res.body.data.resolution.temporary.madePermanentBy).toMatchObject({ name: expect.any(String) });
    expect(await boardCount(other)).toBe(before - 1);

    const twice = await tech.post(url);
    expect(twice.status).toBe(409);
    expect(twice.body.details.reason).toBe('NO_TEMPORARY_FIX');
    // An issue with an ordinary fix has nothing to make permanent
    const plain = idOf(await reportIssue(admin, other._id, { description: 'Tape roll empty' }));
    await admin.put(`/api/lines/${other._id}/issues/${plain}`).send(fix());
    expect((await tech.post(`/api/lines/${other._id}/issues/${plain}/made-permanent`)).status).toBe(409);
  });

  test('correcting the fix keeps it temporary', async () => {
    const id = idOf(await reportIssue(admin, other._id, { description: 'Sensor drift' }));
    await admin.put(`/api/lines/${other._id}/issues/${id}`).send(fix({ isTemporary: true, temporaryNeeds: 'Replace the sensor' }));
    const corrected = await admin.put(`/api/lines/${other._id}/issues/${id}/resolution`)
      .send({ resolution: { rootCause: options.rootCause, actionsTaken: [options.actionTaken], additionalComments: 'Taped the sensor in place' }, reason: 'Wrong details' });
    expect(corrected.status).toBe(200);
    expect(corrected.body.data.resolution.temporary).toMatchObject({ isTemporary: true, needs: 'Replace the sensor' });
  });
});
