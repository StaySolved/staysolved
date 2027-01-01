// tests/knowledgeReport.test.js
// "Who can fix what": on many lines only one technician has ever fixed a given problem, and
// when they are off the fix takes hours. The report lists each line and problem fixed at
// least three times in the period with the people who fixed it, the ones resting on one
// person first. It names people, so it needs its own permission, and it is a list of gaps
// in cover, never a ranking: nothing adds a person's fixes up.

const { startTestApp, stopTestApp, createAdminAgent, createAgentWithPermissions, starter } = require('./helpers/testApp');
const { createLine, reportIssue, createResolutionOptions } = require('./helpers/fixtures');

let app;
let admin;
let sam;
let ray;
let lineA;
let lineB;
let options;

const idOf = res => (res.body.data.issue || res.body.data)._id;
/** Report a problem on a line and have one person fix it */
async function fixedBy(agent, line, description) {
  const id = idOf(await reportIssue(admin, line._id, { description }));
  const res = await agent.put(`/api/lines/${line._id}/issues/${id}`).send({
    status: 'resolved', resolution: { rootCause: options.rootCause, actionsTaken: [options.actionTaken] }
  });
  expect(res.status).toBe(200);
  return id;
}
const report = (agent, params) => agent.get('/api/analytics/issues/knowledge').query(params || {});

beforeAll(async () => {
  app = await startTestApp();
  admin = await createAdminAgent(app);
  lineA = await createLine(admin, 'Line A');
  lineB = await createLine(admin, 'Line B');
  options = await createResolutionOptions(admin);
  sam = await createAgentWithPermissions(app, starter('technician'), { email: 'sam@test.local', roleKey: 'sam' });
  ray = await createAgentWithPermissions(app, starter('technician'), { email: 'ray@test.local', roleKey: 'ray' });

  // Line A, burner flame out: five fixes, all by Sam
  for (let i = 0; i < 5; i += 1) await fixedBy(sam, lineA, 'Burner flame out');
  // Line A, product jam: four fixes, two each
  for (let i = 0; i < 2; i += 1) { await fixedBy(sam, lineA, 'Product jam'); await fixedBy(ray, lineA, 'Product jam'); }
  // Line B, burner flame out: five fixes, four by Ray (80%) and one by Sam
  for (let i = 0; i < 4; i += 1) await fixedBy(ray, lineB, 'Burner flame out');
  await fixedBy(sam, lineB, 'Burner flame out');
  // Line B, label skew: only two fixes, under the threshold
  for (let i = 0; i < 2; i += 1) await fixedBy(sam, lineB, 'Label skew');
});
afterAll(stopTestApp);

describe('who can fix what', () => {
  test('lines and problems fixed three times or more, the ones resting on one person first', async () => {
    const res = await report(admin);
    expect(res.status).toBe(200);
    const { rows, minFixes, share } = res.body.data;
    expect([minFixes, share]).toEqual([3, 0.8]);
    expect(rows.map(r => [r.line, r.problem, r.fixes, r.onePerson, r.people.map(p => `${p.name} ${p.fixes}`)])).toEqual([
      ['Line A', 'Burner flame out', 5, true, ['sam 5']],
      ['Line B', 'Burner flame out', 5, true, ['ray 4', 'sam 1']],
      ['Line A', 'Product jam', 4, false, ['ray 2', 'sam 2']]
    ]);
    // Gaps in cover, not a ranking: nothing adds a person's fixes up across rows
    expect(JSON.stringify(res.body.data)).not.toMatch(/total|rank/i);
  });

  test('the page\'s filters apply', async () => {
    const onB = (await report(admin, { lineId: String(lineB._id) })).body.data.rows;
    expect(onB.map(r => [r.line, r.problem])).toEqual([['Line B', 'Burner flame out']]);
    expect((await report(admin, { startDate: '2020-01-01T00:00:00.000Z', endDate: '2020-02-01T00:00:00.000Z' })).body.data.rows).toEqual([]);
    expect((await report(admin, { lineId: 'not-an-id' })).status).toBe(400);
  });

  // Where the team's time went, by trade: never by person, and only for
  // a trade of three people or more
  test('the time to fix by trade: a trade of three people or more, no person named', async () => {
    const User = require('../models/User');
    const Trade = require('../models/Trade');
    const Issue = require('../models/Issue');
    expect((await report(admin)).body.data.trades).toEqual({ minPeople: 3, leftOut: 16, rows: [] });
    const mechanical = await Trade.create({ name: 'Mechanical', order: 1 });
    const electrical = await Trade.create({ name: 'Electrical', order: 2 });
    await User.updateMany({ email: { $in: ['sam@test.local', 'ray@test.local'] } }, { trades: [mechanical._id] });
    // Two people make no trade of three: nothing shows yet
    expect((await report(admin)).body.data.trades.rows).toEqual([]);
    const pat = await createAgentWithPermissions(app, starter('technician'), { email: 'pat@test.local', roleKey: 'pat' });
    await User.updateOne({ email: 'pat@test.local' }, { trades: [mechanical._id, electrical._id] });
    let { trades } = (await report(admin)).body.data;
    expect(trades.rows.map(r => [r.trade, r.people, r.fixes])).toEqual([['Mechanical', 3, 16]]);
    const fixed = await Issue.find({ status: 'resolved' }).select('createdAt resolvedAt').lean();
    const hours = fixed.reduce((sum, i) => sum + (i.resolvedAt - i.createdAt), 0) / 3600000;
    expect(trades.rows[0].hours).toBe(Math.round(hours * 10) / 10);
    expect(trades.leftOut).toBe(0);
    // A fix by someone of two trades counts in each, once the second has three people too
    await User.updateMany({ email: { $in: ['sam@test.local', 'ray@test.local'] } }, { trades: [mechanical._id, electrical._id] });
    await fixedBy(pat, lineB, 'Label skew');
    ({ trades } = (await report(admin)).body.data);
    expect(trades.rows.map(r => [r.trade, r.fixes])).toEqual([['Mechanical', 17], ['Electrical', 17]]);
    // No person in it
    expect(JSON.stringify(trades)).not.toMatch(/sam|ray|pat/);
  });

  test('it names people, so it needs its own permission: seeing the analytics is not enough', async () => {
    const analyst = await createAgentWithPermissions(app, ['VIEW_ANALYTICS'], { email: 'analyst@test.local', roleKey: 'analyst' });
    expect((await analyst.get('/api/analytics/issues')).status).toBe(200);
    expect((await report(analyst)).status).toBe(403);
    const lead = await createAgentWithPermissions(app, ['VIEW_ANALYTICS', 'VIEW_KNOWLEDGE_REPORT'], { email: 'mlead@test.local', roleKey: 'mlead' });
    expect((await report(lead)).status).toBe(200);
  });

  test('the demo plants give it to the plant manager only', () => {
    const { roles } = require('../simulator/packs/shared');
    const holders = roles().filter(r => r.permissions.includes('VIEW_KNOWLEDGE_REPORT')).map(r => r.key);
    expect(holders).toEqual(['plant_manager']);
  });
});
