// tests/people.test.js
// A person beside their role: trades, the areas and lines they work in, who
// they report to and who stands in for them. A person reports to a person; with nobody set,
// to the people in the role above who share their crew or an area. A role alone decides
// nothing: four supervisors who share a role do not each manage every operator.

const { startTestApp, stopTestApp, createAdminAgent, createAgentWithPermissions } = require('./helpers/testApp');
const { createLine, expectStatus } = require('./helpers/fixtures');
const peopleService = require('../services/peopleService');
const User = require('../models/User');
const Role = require('../models/Role');

let app;
let admin;
const people = {};
const crews = {};
let line;
let bakery;
let packing;

/** A person with a role of the given key, named, and what else is said about them */
const person = async (key, name, roleKey, more = {}) => {
  await createAgentWithPermissions(app, ['VIEW_LINES'], { email: `${key}@test.local`, roleKey });
  await User.updateOne({ email: `${key}@test.local` }, { name, ...more });
  people[key] = await User.findOne({ email: `${key}@test.local` }).lean();
  return people[key];
};
const put = (who, body) => admin.put(`/api/users/${who._id}`).send(body);
const listed = async key => (await admin.get('/api/users').query({ limit: 100 })).body.data.users.find(user => user.email === `${key}@test.local`);
const names = list => list.map(one => one.name);

beforeAll(async () => {
  app = await startTestApp();
  admin = await createAdminAgent(app);
  line = await createLine(admin, 'Line People');
  // Two areas of the plant's tree
  await admin.get('/api/asset-types');
  const AssetType = require('../models/AssetType');
  const typeOf = async key => String((await AssetType.findOne({ key }).lean())._id);
  const node = async (name, key, type, parent) => {
    const res = await expectStatus(await admin.post('/api/asset-tree').send({ name, key, assetType: await typeOf(type), ...(parent && { parent: String(parent._id) }) }), 201);
    return res.body.data.asset || res.body.data;
  };
  const plant = await node('People Plant', 'people_plant', 'plant');
  bakery = await node('Bakery', 'bakery', 'area', plant);
  packing = await node('Packing', 'packing', 'area', plant);
  crews.a = (await expectStatus(await admin.post('/api/crews').send({ name: 'A crew', shift: 'first' }), 201)).body.data;
  crews.b = (await expectStatus(await admin.post('/api/crews').send({ name: 'B crew', shift: 'second' }), 201)).body.data;
});
afterAll(stopTestApp);

describe('trades, areas and lines', () => {
  let electrician;

  test('the plant keeps its own list of trades', async () => {
    electrician = (await expectStatus(await admin.post('/api/trades').send({ name: 'Electrician', names: { es: 'Electricista' } }), 201)).body.data;
    await expectStatus(await admin.post('/api/trades').send({ name: 'Mechanic' }), 201);
    expect((await admin.post('/api/trades').send({ name: 'electrician' })).status).toBe(409);
    const trades = (await expectStatus(await admin.get('/api/trades'), 200)).body.data.trades;
    expect(trades.map(trade => [trade.name, trade.people])).toEqual([['Electrician', 0], ['Mechanic', 0]]);
  });

  test('a person has trades, and areas and lines they work in; what is not sent is left alone', async () => {
    await person('eli', 'Eli Sparks', 'people_tech');
    await expectStatus(await put(people.eli, { trades: [electrician._id], areas: [String(bakery._id)], lines: [String(line._id)] }), 200);
    expect(await listed('eli')).toMatchObject({
      trades: [{ name: 'Electrician', names: { es: 'Electricista' } }], areas: [{ name: 'Bakery' }], lines: [{ name: 'Line People' }]
    });
    // A new name: the rest stays
    await expectStatus(await put(people.eli, { name: 'Eli Sparks Jr' }), 200);
    expect((await listed('eli')).trades).toHaveLength(1);
    // An empty list clears one of them
    await expectStatus(await put(people.eli, { lines: [] }), 200);
    expect(await listed('eli')).toMatchObject({ lines: [], areas: [{ name: 'Bakery' }] });
    expect((await admin.get('/api/trades')).body.data.trades.find(trade => trade.name === 'Electrician').people).toBe(1);
  });

  test('each is picked from the plant\'s own: a line is no area, and a made-up trade is refused', async () => {
    const refused = async (body, words) => expect((await expectStatus(await put(people.eli, body), 400)).body.message).toMatch(words);
    await refused({ areas: [String(line._id)] }, /not one of the plant's areas/);
    await refused({ lines: [String(bakery._id)] }, /not one of the plant's lines/);
    await refused({ trades: ['6b0000000000000000000001'] }, /not one of the plant's trades/);
    await refused({ trades: 'Electrician' }, /must be a list/);
    await refused({ trades: ['Electrician'] }, /from the plant's list/);
  });

  test('removing a trade takes it off the people who had it', async () => {
    const removed = await expectStatus(await admin.delete(`/api/trades/${electrician._id}`), 200);
    expect(removed.body.data.peopleLeftWithoutIt).toBe(1);
    expect((await listed('eli')).trades).toEqual([]);
  });

  test('the form for a person is offered the plant\'s trades, areas with the names above them, lines and people', async () => {
    const choices = (await expectStatus(await admin.get('/api/users/choices'), 200)).body.data;
    expect(choices.trades.map(trade => trade.name)).toEqual(['Mechanic']);
    expect(choices.areas.map(area => area.path)).toEqual(['People Plant > Bakery', 'People Plant > Packing']);
    expect(choices.lines.map(one => one.name)).toEqual(['Line People']);
    expect(choices.people.map(one => one.name)).toEqual(expect.arrayContaining(['Eli Sparks Jr']));
  });

  test('a person can be given them as they are added', async () => {
    const mechanic = (await admin.get('/api/trades')).body.data.trades.find(trade => trade.name === 'Mechanic');
    await expectStatus(await admin.post('/api/auth/register').send({
      name: 'Mo Wrench', email: 'mo@test.local', password: 'Strong-Pass-123!', trades: [mechanic._id], areas: [String(packing._id)], reportsTo: String(people.eli._id)
    }), 201);
    expect(await listed('mo')).toMatchObject({ trades: [{ name: 'Mechanic' }], areas: [{ name: 'Packing' }], reportsTo: { name: 'Eli Sparks Jr' } });
  });
});

describe('who reports to whom', () => {
  beforeAll(async () => {
    // Two supervisors who share a role, each with a crew; operators in each crew; a manager above
    await person('pam', 'Pam Manager', 'people_manager');
    await person('dan', 'Dan Supervisor', 'people_supervisor', { crew: crews.a._id });
    await person('priya', 'Priya Supervisor', 'people_supervisor', { crew: crews.b._id });
    await person('jo', 'Jo Operator', 'people_operator', { crew: crews.a._id });
    await person('ben', 'Ben Operator', 'people_operator', { crew: crews.b._id });
    await person('ivy', 'Ivy Operator', 'people_operator');
    const role = key => Role.findOne({ key });
    await Role.updateOne({ key: 'people_operator' }, { reportsTo: (await role('people_supervisor'))._id });
    await Role.updateOne({ key: 'people_supervisor' }, { reportsTo: (await role('people_manager'))._id });
  });

  test('with nobody set, a person reports to the people in the role above who share their crew', async () => {
    expect(names(await peopleService.whoTheyReportTo(people.jo._id))).toEqual(['Dan Supervisor']);
    expect(names(await peopleService.whoTheyReportTo(people.ben._id))).toEqual(['Priya Supervisor']);
    // In no crew and no area: the role above alone names nobody
    expect(await peopleService.whoTheyReportTo(people.ivy._id)).toEqual([]);
    // The supervisors share nothing with the manager either
    expect(await peopleService.whoTheyReportTo(people.dan._id)).toEqual([]);
  });

  test('two supervisors who share a role each have their own crew\'s people, not every operator', async () => {
    expect(names(await peopleService.reportsOf(people.dan._id))).toEqual(['Jo Operator']);
    expect(names(await peopleService.reportsOf(people.priya._id))).toEqual(['Ben Operator']);
    expect(await peopleService.reportsOf(people.pam._id)).toEqual([]);
    // The training reports and the team statistics read the same answer
    const { getViewableTrainingUserIds } = require('../utils/trainingHelpers');
    const seen = await getViewableTrainingUserIds(String(people.dan._id));
    expect(names(seen.directReports)).toEqual(['Jo Operator']);
    expect(seen.userIds).toEqual([String(people.dan._id), String(people.jo._id)]);
  });

  test('sharing an area counts as sharing a crew does', async () => {
    await expectStatus(await put(people.ivy, { areas: [String(packing._id)] }), 200);
    await expectStatus(await put(people.priya, { areas: [String(packing._id)] }), 200);
    expect(names(await peopleService.whoTheyReportTo(people.ivy._id))).toEqual(['Priya Supervisor']);
    expect(names(await peopleService.reportsOf(people.priya._id))).toEqual(['Ben Operator', 'Ivy Operator']);
  });

  test('a person set to report to a person reports to them, whatever the roles say', async () => {
    await expectStatus(await put(people.jo, { reportsTo: String(people.priya._id) }), 200);
    await expectStatus(await put(people.dan, { reportsTo: String(people.pam._id) }), 200);
    expect(await listed('jo')).toMatchObject({ reportsTo: { name: 'Priya Supervisor' }, standIn: null });
    expect(names(await peopleService.whoTheyReportTo(people.jo._id))).toEqual(['Priya Supervisor']);
    expect(names(await peopleService.reportsOf(people.dan._id))).toEqual([]);
    expect(names(await peopleService.reportsOf(people.priya._id))).toEqual(['Ben Operator', 'Ivy Operator', 'Jo Operator']);
    expect(names(await peopleService.reportsOf(people.pam._id))).toEqual(['Dan Supervisor']);
  });

  test('a stand-in takes their place while they are away', async () => {
    await expectStatus(await put(people.priya, { standIn: String(people.dan._id) }), 200);
    expect(await listed('priya')).toMatchObject({ standIn: { name: 'Dan Supervisor' } });
    const away = async id => String(id) === String(people.priya._id);
    expect(names(await peopleService.whoTheyReportTo(people.jo._id, { away }))).toEqual(['Dan Supervisor']);
    expect(names(await peopleService.whoTheyReportTo(people.jo._id, { away: async () => false }))).toEqual(['Priya Supervisor']);
    expect(names(await peopleService.whoTheyReportTo(people.jo._id))).toEqual(['Priya Supervisor']);
  });

  test('what is refused: themselves, a circle, someone who is not one of the plant\'s people', async () => {
    const refused = async (who, body, words) => expect((await expectStatus(await put(who, body), 400)).body.message).toMatch(words);
    await refused(people.jo, { reportsTo: String(people.jo._id) }, /cannot report to themselves/);
    await refused(people.jo, { standIn: String(people.jo._id) }, /cannot stand in for themselves/);
    // Jo reports to Priya: Priya cannot report to Jo, nor Pam to Dan who reports to Pam
    await refused(people.priya, { reportsTo: String(people.jo._id) }, /already reports to this person/);
    await refused(people.pam, { reportsTo: String(people.dan._id) }, /already reports to this person/);
    await refused(people.jo, { reportsTo: '6b0000000000000000000001' }, /not one of the plant's people/);
    await refused(people.jo, { reportsTo: 'Priya' }, /from the plant's people/);
  });

  test('the set-up page is told who reports to nobody', async () => {
    const nobody = async () => names((await expectStatus(await admin.get('/api/users/report-to-nobody'), 200)).body.data.people);
    // Pam at the top, Priya (nobody above shares anything with her), and the people with no role above
    const before = await nobody();
    expect(before).toEqual(expect.arrayContaining(['Pam Manager', 'Priya Supervisor', 'Eli Sparks Jr']));
    expect(before).not.toEqual(expect.arrayContaining(['Jo Operator']));
    expect(before).not.toEqual(expect.arrayContaining(['Dan Supervisor']));
    expect(before).not.toEqual(expect.arrayContaining(['Ben Operator']));
    // An empty value clears it: Jo falls back to the role above and the crew, which is Dan
    await expectStatus(await put(people.jo, { reportsTo: '' }), 200);
    expect(names(await peopleService.whoTheyReportTo(people.jo._id))).toEqual(['Dan Supervisor']);
    await expectStatus(await put(people.priya, { reportsTo: String(people.pam._id) }), 200);
    expect(await nobody()).not.toEqual(expect.arrayContaining(['Priya Supervisor']));
    const operator = await createAgentWithPermissions(app, ['VIEW_LINES'], { email: 'looker@test.local', roleKey: 'people_looker' });
    expect((await operator.get('/api/users/report-to-nobody')).status).toBe(403);
  });
});

describe('a person who leaves', () => {
  const Issue = require('../models/Issue');
  const { reportIssue } = require('./helpers/fixtures');
  let issueId;
  const fresh = async key => User.findOne({ email: `${key}@test.local` }).setOptions({ includeDeleted: true }).lean();
  const onIt = async () => (await Issue.findById(issueId).lean()).inProgressBy.map(String);

  beforeAll(async () => {
    // Jo is set to report to Dan, Dan stands in for Priya, and Dan is working on an issue
    await expectStatus(await put(people.jo, { reportsTo: String(people.dan._id) }), 200);
    await expectStatus(await put(people.priya, { standIn: String(people.dan._id) }), 200);
    const reported = await expectStatus(await reportIssue(admin, line._id, { description: 'Belt slip' }), 201);
    issueId = (reported.body.data.issue || reported.body.data)._id;
    await Issue.updateOne({ _id: issueId }, { status: 'in_progress', inProgressBy: [people.dan._id], inProgressAt: new Date() });
  });

  test('the window that removes a person is told what they hold', async () => {
    const holds = (await expectStatus(await admin.get(`/api/users/${people.dan._id}/open-work`), 200)).body.data;
    expect(holds).toEqual({ reports: 1, standIns: 1, issues: 1 });
    expect((await admin.get(`/api/users/${people.ivy._id}/open-work`)).body.data).toEqual({ reports: 0, standIns: 0, issues: 0 });
  });

  test('their work cannot be handed to themselves or to a stranger, and they are still there', async () => {
    await expectStatus(await admin.delete(`/api/users/${people.dan._id}`).query({ handTo: String(people.dan._id) }), 400);
    await expectStatus(await admin.delete(`/api/users/${people.dan._id}`).query({ handTo: '6b0000000000000000000001' }), 400);
    expect((await fresh('dan')).deletedAt).toBeFalsy();
    expect(await onIt()).toEqual([String(people.dan._id)]);
  });

  test('handed on in one go: the people who reported to them, where they stood in, and the issues they were on', async () => {
    const removed = await expectStatus(await admin.delete(`/api/users/${people.dan._id}`).query({ handTo: String(people.pam._id) }), 200);
    expect(removed.body.data.handedOn).toMatchObject({ to: { name: 'Pam Manager' }, reports: 1, standIns: 1, issues: 1 });
    expect((await fresh('dan')).deletedAt).toBeTruthy();
    expect(String((await fresh('jo')).reportsTo)).toBe(String(people.pam._id));
    expect(String((await fresh('priya')).standIn)).toBe(String(people.pam._id));
    expect(await onIt()).toEqual([String(people.pam._id)]);
    const note = (await Issue.findById(issueId).lean()).workNotes.pop();
    expect(note).toMatchObject({ isSystemGenerated: true, eventType: 'handed_on', messageKey: 'handedOn', params: { leaver: 'Dan Supervisor', person: 'Pam Manager' } });
    // Nothing is left pointing at someone who is gone
    expect(await User.countDocuments({ $or: [{ reportsTo: people.dan._id }, { standIn: people.dan._id }] })).toBe(0);
  });

  test('the person who takes it over takes the leaver\'s place in the line, and never reports to themselves', async () => {
    // Ben is set to report to Priya, who reports to Pam: Priya leaves and hands to Ben
    await expectStatus(await put(people.ben, { reportsTo: String(people.priya._id) }), 200);
    await expectStatus(await put(people.ivy, { reportsTo: String(people.priya._id) }), 200);
    expect(String((await fresh('priya')).reportsTo)).toBe(String(people.pam._id));
    const removed = await expectStatus(await admin.delete(`/api/users/${people.priya._id}`).query({ handTo: String(people.ben._id) }), 200);
    expect(removed.body.data.handedOn).toMatchObject({ to: { name: 'Ben Operator' }, reports: 1 });
    expect(String((await fresh('ben')).reportsTo)).toBe(String(people.pam._id));
    expect(String((await fresh('ivy')).reportsTo)).toBe(String(people.ben._id));
  });

  test('with nobody named, nothing points at them any more and their issues are left with whoever else is on them', async () => {
    await Issue.updateOne({ _id: issueId }, { inProgressBy: [people.pam._id, people.ben._id] });
    // Ivy reports to Ben (from the test above)
    const removed = await expectStatus(await admin.delete(`/api/users/${people.ben._id}`), 200);
    expect(removed.body.data.handedOn).toMatchObject({ to: null, reports: 1, issues: 1 });
    expect((await fresh('ivy')).reportsTo).toBeUndefined();
    expect(await onIt()).toEqual([String(people.pam._id)]);
    expect((await Issue.findById(issueId).lean()).workNotes.pop()).toMatchObject({ messageKey: 'leftWithNobody', params: { leaver: 'Ben Operator' } });
  });
});
