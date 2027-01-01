// tests/callKinds.test.js
// The kinds of call the floor can send: a problem from the plant's list, or
// one of the plant's other kinds, each with an icon, its own count and its own rules
// (models/CallKind.js, services/callKindService.js).

const { startTestApp, stopTestApp, createAdminAgent, createAgentWithPermissions, starter } = require('./helpers/testApp');
const { expectStatus, createLine, ensureProblem, createResolutionOptions } = require('./helpers/fixtures');
const Issue = require('../models/Issue');

let app;
let admin;
let operator;
let other;
let technician;
let line;
let kinds;
const data = res => res.body.data;
const list = async (agent = admin) => data(await expectStatus(await agent.get('/api/call-kinds'), 200)).kinds;
const named = name => kinds.find(kind => kind.name === name);
const send = (agent, fields) => {
  let request = agent.post(`/api/lines/${line._id}/issues`);
  for (const [key, value] of Object.entries(fields)) request = request.field(key, value);
  return request;
};
const close = (agent, issue, body = {}) => agent.post(`/api/lines/${line._id}/issues/${issue._id}/close`).send(body);

beforeAll(async () => {
  app = await startTestApp();
  admin = await createAdminAgent(app);
  line = await createLine(admin, 'Kinds Line');
  await ensureProblem('Jam');
  operator = await createAgentWithPermissions(app, starter('operator'), { email: 'kind-op@test.local', roleKey: 'kind_operator' });
  other = await createAgentWithPermissions(app, starter('operator'), { email: 'kind-op2@test.local', roleKey: 'kind_operator2' });
  technician = await createAgentWithPermissions(app, starter('technician'), { email: 'kind-tech@test.local', roleKey: 'kind_technician' });
  kinds = await list();
});
afterAll(stopTestApp);

test('a plant starts with its kinds of call, a problem among them, and an operator reads the list', async () => {
  expect(kinds.map(kind => [kind.name, kind.icon, kind.asksFix, kind.countedOnly, kind.builtIn])).toEqual([
    ['Problem', 'alert-triangle', true, false, 'problem'],
    ['Waiting for material', 'package', false, false, null],
    ['Need quality', 'clipboard-check', false, false, null],
    ['Need help', 'hand', false, false, null],
    ['Cleared it myself', 'wrench', false, true, null]
  ]);
  expect((await list(operator)).length).toBe(5);
});

test('the plant names its own kinds; the problem kind is renamed, never removed, switched off or given other rules', async () => {
  const made = data(await expectStatus(await admin.post('/api/call-kinds').send({ name: 'Need a forklift', icon: 'truck', names: { es: 'Necesito montacargas' } }), 201));
  expect(made).toMatchObject({ name: 'Need a forklift', icon: 'truck', asksFix: false, countedOnly: false });
  await expectStatus(await admin.post('/api/call-kinds').send({ name: 'need a FORKLIFT' }), 409);
  await expectStatus(await admin.post('/api/call-kinds').send({ name: 'Bad icon', icon: 'rocket' }), 400);
  await expectStatus(await operator.post('/api/call-kinds').send({ name: 'Mine' }), 403);

  const problem = named('Problem');
  const renamed = data(await expectStatus(await admin.put(`/api/call-kinds/${problem._id}`).send({ name: 'Breakdown', asksFix: false, countedOnly: true }), 200));
  expect(renamed).toMatchObject({ name: 'Breakdown', asksFix: true, countedOnly: false, builtIn: 'problem' });
  await expectStatus(await admin.delete(`/api/call-kinds/${problem._id}`), 409);
  await expectStatus(await admin.put(`/api/call-kinds/${problem._id}/active`).send({ isActive: false }), 409);
  await expectStatus(await admin.put(`/api/call-kinds/${problem._id}`).send({ name: 'Problem' }), 200);
  // A kind nobody has sent is removed
  await expectStatus(await admin.delete(`/api/call-kinds/${made._id}`), 200);
});

test('a report that names no kind is a problem, as before', async () => {
  const issue = data(await expectStatus(await send(operator, { description: 'Jam' }), 201));
  expect(issue).toMatchObject({ description: 'Jam', isProblem: true, kind: { name: 'Problem', icon: 'alert-triangle', asksFix: true } });
  // ...and is closed with its fix, not with one tap
  await expectStatus(await close(technician, issue), 400);
});

test('a call of another kind names no problem, keeps its kind as it was, and is closed with one tap', async () => {
  const material = named('Waiting for material');
  const call = data(await expectStatus(await send(operator, { kindId: String(material._id), description: 'Waiting for material', additionalComments: 'Flour, bay 2' }), 201));
  expect(call).toMatchObject({ description: 'Waiting for material', isProblem: false, status: 'open', kind: { name: 'Waiting for material', icon: 'package', asksFix: false } });
  expect(call.problem).toBeUndefined();

  // The same kind again on the same line adds to the call that is open
  const again = data(await expectStatus(await send(other, { kindId: String(material._id), description: 'x' }), 200));
  expect(String(again._id || again.issue?._id)).toBe(String(call._id));

  // Another operator does not close it; a technician does, and so can the person who sent it
  await expectStatus(await close(other, call), 403);
  const closed = data(await expectStatus(await close(technician, call, { note: 'Pallet delivered' }), 200));
  expect(closed).toMatchObject({ status: 'resolved', resolution: { additionalComments: 'Pallet delivered' } });
  expect(closed.resolution.rootCause).toBeUndefined();
  await expectStatus(await close(technician, call), 409);

  const mine = data(await expectStatus(await send(operator, { kindId: String(material._id), description: 'x' }), 201));
  await expectStatus(await close(operator, mine), 200);
  // The plant renames the kind: the calls already sent keep the name they had
  await expectStatus(await admin.put(`/api/call-kinds/${material._id}`).send({ name: 'Material' }), 200);
  expect((await Issue.findById(call._id).lean()).kind.name).toBe('Waiting for material');
  await expectStatus(await admin.put(`/api/call-kinds/${material._id}`).send({ name: 'Waiting for material' }), 200);
});

test('a kind that is counted only closes itself as it is sent', async () => {
  const cleared = named('Cleared it myself');
  const call = data(await expectStatus(await send(operator, { kindId: String(cleared._id), description: 'x' }), 201));
  expect(call).toMatchObject({ status: 'resolved', isProblem: false, kind: { countedOnly: true } });
  expect(call.resolvedAt).toBeTruthy();
  // A second one is a second count, not an addition to an open call
  const second = data(await expectStatus(await send(operator, { kindId: String(cleared._id), description: 'x' }), 201));
  expect(String(second._id)).not.toBe(String(call._id));
});

test('a kind that calls were sent as is switched off, not removed; switched off, it is not sent', async () => {
  const help = named('Need help');
  const call = data(await expectStatus(await send(operator, { kindId: String(help._id), description: 'x' }), 201));
  const refused = await expectStatus(await admin.delete(`/api/call-kinds/${help._id}`), 409);
  expect(refused.body.details).toMatchObject({ reason: 'KIND_IN_USE', count: 1 });
  await expectStatus(await admin.put(`/api/call-kinds/${help._id}/active`).send({ isActive: false }), 200);
  await expectStatus(await send(operator, { kindId: String(help._id), description: 'x' }), 400);
  // The call that was open keeps its kind and is still closed
  await expectStatus(await close(technician, call), 200);
  expect((await list()).find(kind => kind.name === 'Need help')).toMatchObject({ calls: 1 });
  // Every problem counts under the problem kind
  expect((await list()).find(kind => kind.builtIn === 'problem').calls).toBe(await Issue.countDocuments({ isProblem: { $ne: false } }));
  await expectStatus(await send(operator, { kindId: '0123456789abcdef01234567', description: 'x' }), 400);
});

test('the charts about causes and fixes count problems only; the other kinds are counted apart', async () => {
  const options = await createResolutionOptions(admin);
  const jam = await Issue.findOne({ line: line._id, description: 'Jam' });
  await expectStatus(await admin.put(`/api/lines/${line._id}/issues/${jam._id}`).send({
    status: 'resolved', resolution: { rootCause: options.rootCause, actionsTaken: [options.actionTaken], additionalComments: 'Cleared the jam and reset.' }
  }), 200);
  const from = new Date(Date.now() - 3600e3).toISOString();
  const to = new Date(Date.now() + 60e3).toISOString();
  const analytics = data(await expectStatus(await admin.get(`/api/analytics/issues?startDate=${from}&endDate=${to}`), 200));
  expect(analytics.summary.issues).toBe(1);
  expect(analytics.summary.otherCalls.map(kind => [kind.name, kind.count]).sort()).toEqual([['Cleared it myself', 2], ['Need help', 1], ['Waiting for material', 2]]);
});

describe('"something else": a problem that is not in the list', () => {
  let report;

  test('is reported in the person\'s own words, or as a photo alone, and names no problem', async () => {
    await expectStatus(await send(operator, { description: 'x', somethingElse: 'true' }), 400);
    report = data(await expectStatus(await send(operator, { description: 'x', somethingElse: 'true', words: 'Grease dripping from the gearbox' }), 201));
    expect(report).toMatchObject({ description: 'Grease dripping from the gearbox', isProblem: true, status: 'open', unlisted: { words: 'Grease dripping from the gearbox' } });
    expect(report.problem).toBeUndefined();
    // Two reports in people's own words are two issues, even with the same words
    const second = data(await expectStatus(await send(other, { description: 'x', somethingElse: 'true', words: 'Grease dripping from the gearbox' }), 201));
    expect(String(second._id)).not.toBe(String(report._id));
    // A photo alone says it
    const pixel = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
    const photo = data(await expectStatus(await send(operator, { description: 'x', somethingElse: 'true' }).attach('images', pixel, 'seen.png'), 201));
    expect(photo).toMatchObject({ description: 'Something else', unlisted: { words: '' } });
  });

  test('whoever keeps the problem list sees those reports and makes each a problem, new or already in the list', async () => {
    await expectStatus(await operator.get('/api/problems/unlisted'), 403);
    const reports = data(await expectStatus(await admin.get('/api/problems/unlisted'), 200)).reports;
    expect(reports.length).toBe(3);
    expect(reports.find(one => String(one._id) === String(report._id))).toMatchObject({ words: 'Grease dripping from the gearbox', line: { name: 'Kinds Line' }, status: 'open' });
    expect(reports.find(one => !one.words).photos.length).toBe(1);

    // A new problem, named from the words
    await expectStatus(await admin.post(`/api/problems/unlisted/${report._id}/name`).send({ problemName: 'Jam' }), 409);
    const named = data(await expectStatus(await admin.post(`/api/problems/unlisted/${report._id}/name`).send({ problemName: 'Gearbox leak' }), 200));
    expect(named.problem.problemName).toBe('Gearbox leak');
    const issue = await Issue.findById(report._id).lean();
    expect(issue).toMatchObject({ description: 'Gearbox leak', unlisted: { words: 'Grease dripping from the gearbox' } });
    expect(String(issue.problem)).toBe(String(named.problem._id));
    expect(issue.unlisted.namedAt).toBeTruthy();
    // It is a problem now: not named twice, and off the list
    await expectStatus(await admin.post(`/api/problems/unlisted/${report._id}/name`).send({ problemId: named.problem._id }), 404);
    // One that is in the list already
    const left = data(await expectStatus(await admin.get('/api/problems/unlisted'), 200)).reports;
    expect(left.length).toBe(2);
    await expectStatus(await admin.post(`/api/problems/unlisted/${left[0]._id}/name`).send({ problemId: named.problem._id }), 200);
    await expectStatus(await operator.post(`/api/problems/unlisted/${left[1]._id}/name`).send({ problemId: named.problem._id }), 403);
  });

  test('until they are named, the charts count them as one row, "Not in the list"', async () => {
    const from = new Date(Date.now() - 3600e3).toISOString();
    const to = new Date(Date.now() + 60e3).toISOString();
    const analytics = data(await expectStatus(await admin.get(`/api/analytics/issues?startDate=${from}&endDate=${to}`), 200));
    const rows = Object.fromEntries(analytics.byProblem.map(row => [row.label, row.count]));
    expect(rows).toMatchObject({ 'Gearbox leak': 2, 'Not in the list': 1, Jam: 1 });
  });
});

describe('urgency, and asking for a trade or a person', () => {
  const Trade = require('../models/Trade');
  const User = require('../models/User');
  let electrician;
  let urgentCall;

  test('a report says it is urgent and who it asks for, each kept as it was named', async () => {
    electrician = await Trade.create({ name: 'Electrician', names: { es: 'Electricista' } });
    await ensureProblem('No power');
    urgentCall = data(await expectStatus(await send(operator, { description: 'No power', urgent: 'true', askForTrade: String(electrician._id) }), 201));
    expect(urgentCall).toMatchObject({ urgent: true, asksFor: { trade: { name: 'Electrician' } } });

    const tech = await User.findOne({ email: 'kind-tech@test.local' });
    await ensureProblem('Guard loose');
    const forPerson = data(await expectStatus(await send(operator, { description: 'Guard loose', askForPerson: String(tech._id) }), 201));
    expect(forPerson).toMatchObject({ urgent: false, asksFor: { person: { name: tech.name } } });
    await expectStatus(await send(operator, { description: 'Guard loose', askForTrade: String(tech._id) }), 400);
    await expectStatus(await send(operator, { description: 'Guard loose', askForPerson: 'someone' }), 400);
  });

  test('urgent calls come first on the board, with their kind and who they ask for', async () => {
    const board = data(await expectStatus(await admin.get('/api/dashboard/lines'), 200));
    const mine = (board.lines || board).find(one => one.name === 'Kinds Line');
    const open = mine.openIssues || mine.issues || [];
    expect(open[0]).toMatchObject({ description: 'No power', urgent: true, asksFor: { trade: 'Electrician' }, isProblem: true });
    expect(open.filter(issue => issue.urgent).length).toBe(1);
  });

  test('the person who sent it, or whoever may change reports, says it is not urgent after all; a repeat report can make it urgent again', async () => {
    const url = `/api/lines/${line._id}/issues/${urgentCall._id}/urgency`;
    await expectStatus(await other.put(url).send({ urgent: false }), 403);
    await expectStatus(await operator.put(url).send({ urgent: 'maybe' }), 400);
    expect(data(await expectStatus(await operator.put(url).send({ urgent: false }), 200)).urgent).toBe(false);
    await expectStatus(await send(other, { description: 'No power', urgent: 'true' }), 200);
    expect((await Issue.findById(urgentCall._id).lean()).urgent).toBe(true);
    expect(data(await expectStatus(await admin.put(url).send({ urgent: false }), 200)).urgent).toBe(false);
  });
});

describe('"Seen, coming" and "I\'m off it"', () => {
  const User = require('../models/User');
  let call;
  let second;
  const post = (agent, path, body = {}) => agent.post(`/api/lines/${line._id}/issues/${call._id}/${path}`).send(body);
  const fresh = async () => Issue.findById(call._id).lean();

  beforeAll(async () => {
    await ensureProblem('Belt off track');
    call = data(await expectStatus(await send(operator, { description: 'Belt off track' }), 201));
    second = await createAgentWithPermissions(app, starter('technician'), { email: 'kind-tech2@test.local', roleKey: 'kind_technician2' });
  });

  test('someone who works on issues says they have seen it; the call stays waiting and the board says who is coming', async () => {
    await expectStatus(await post(operator, 'seen'), 403);
    const seen = data(await expectStatus(await post(technician, 'seen'), 200));
    expect(seen.status).toBe('open');
    expect(seen.seen.map(one => one.name)).toEqual([expect.any(String)]);
    // Said twice is said once
    await expectStatus(await post(technician, 'seen'), 200);
    expect((await fresh()).seen.length).toBe(1);
    expect((await fresh()).workNotes.filter(note => note.eventType === 'seen').length).toBe(1);

    const board = data(await expectStatus(await admin.get('/api/dashboard/lines'), 200));
    const mine = (board.lines || board).find(one => one.name === 'Kinds Line');
    expect(mine.openIssues.find(issue => issue.description === 'Belt off track').seenBy.length).toBe(1);
  });

  test('"I\'m off it" hands a job to a named person, who is then on it', async () => {
    await expectStatus(await post(technician, 'off-it'), 409);
    await expectStatus(await technician.put(`/api/lines/${line._id}/issues/${call._id}`).send({ status: 'in_progress' }), 200);
    const startedAt = (await fresh()).inProgressAt;
    const other2 = await User.findOne({ email: 'kind-tech2@test.local' });
    const me = await User.findOne({ email: 'kind-tech@test.local' });

    // Not on it: nothing to come off; and not to oneself
    await expectStatus(await post(second, 'off-it'), 409);
    await expectStatus(await post(technician, 'off-it', { to: String(me._id) }), 400);
    const handed = data(await expectStatus(await post(technician, 'off-it', { to: String(other2._id), note: 'Guard is off, bolts on the bench' }), 200));
    expect(handed.status).toBe('in_progress');
    expect(handed.inProgressBy.map(person => person.name)).toEqual([other2.name]);
    expect(handed.workNotes[handed.workNotes.length - 1].text).toContain(`handed it to ${other2.name}. Guard is off, bolts on the bench`);

    // The one who has it now leaves it: nobody is on it, so it waits again, and keeps when work first started
    const back = data(await expectStatus(await post(second, 'off-it', { note: 'Called to Line 2' }), 200));
    expect(back).toMatchObject({ status: 'open', inProgressBy: [], seen: [] });
    expect(new Date(back.inProgressAt).getTime()).toBe(new Date(startedAt).getTime());
    await expectStatus(await technician.put(`/api/lines/${line._id}/issues/${call._id}`).send({ status: 'in_progress' }), 200);
    expect(new Date((await fresh()).inProgressAt).getTime()).toBe(new Date(startedAt).getTime());
  });

  test('whoever may change other people\'s reports takes a person off a call', async () => {
    const me = await User.findOne({ email: 'kind-tech@test.local' });
    await expectStatus(await post(second, 'off-it', { person: String(me._id) }), 403);
    const off = data(await expectStatus(await post(admin, 'off-it', { person: String(me._id) }), 200));
    expect(off.status).toBe('open');
  });
});

describe('stopped, or only running badly', () => {
  let quiet;
  let stopped;
  const boardLines = async () => { const board = data(await expectStatus(await admin.get('/api/dashboard/lines'), 200)); return board.lines || board; };

  test('a report can say what the line is doing; it is never required', async () => {
    quiet = await createLine(admin, 'Quiet Line');
    stopped = await createLine(admin, 'Stopped Line');
    await ensureProblem('Motor tripped');
    const report = (fields, on = stopped) => {
      let request = operator.post(`/api/lines/${on._id}/issues`);
      for (const [key, value] of Object.entries(fields)) request = request.field(key, value);
      return request;
    };
    const call = data(await expectStatus(await report({ description: 'Motor tripped', lineState: 'stopped' }), 201));
    expect(call.lineState).toBe('stopped');
    // Something that is not one of the two is taken as nothing said
    const plain = data(await expectStatus(await report({ description: 'Jam', lineState: 'on fire' }, quiet), 201));
    expect(plain.lineState).toBeNull();
  });

  test('the board puts a stopped line first, then one running badly, then the rest', async () => {
    const lines = await boardLines();
    expect(lines[0]).toMatchObject({ name: 'Stopped Line', saidState: 'stopped' });
    expect(lines[0].openIssues[0].lineState).toBe('stopped');
    expect(lines.find(one => one.name === 'Quiet Line').saidState).toBeNull();
  });

  test('it is said again as it changes, by the person who sent it or whoever works on issues', async () => {
    const call = await Issue.findOne({ line: stopped._id, description: 'Motor tripped' });
    const url = `/api/lines/${stopped._id}/issues/${call._id}/line-state`;
    await expectStatus(await other.put(url).send({ lineState: 'running_badly' }), 403);
    await expectStatus(await operator.put(url).send({ lineState: 'slow' }), 400);
    expect(data(await expectStatus(await technician.put(url).send({ lineState: 'running_badly' }), 200)).lineState).toBe('running_badly');
    expect((await boardLines()).find(one => one.name === 'Stopped Line').saidState).toBe('running_badly');
    expect(data(await expectStatus(await operator.put(url).send({ lineState: null }), 200)).lineState).toBeNull();
    expect((await boardLines()).find(one => one.name === 'Stopped Line').saidState).toBeNull();
  });

  test('nothing adds the said time up: the numbers about issues do not carry it', async () => {
    const from = new Date(Date.now() - 3600e3).toISOString();
    const analytics = data(await expectStatus(await admin.get(`/api/analytics/issues?startDate=${from}&endDate=${new Date(Date.now() + 60e3).toISOString()}`), 200));
    // (the line in this test is itself called "Stopped Line", so look for the field and the word)
    expect(JSON.stringify(analytics)).not.toMatch(/lineState|saidState|downtime/i);
  });
});

describe('a report sent on the wrong line is moved to the right one', () => {
  let wrong;
  let right;
  let report;
  const move = (agent, issue, toLineId, from = wrong) => agent.post(`/api/lines/${from._id}/issues/${issue._id}/move`).send({ toLineId });

  beforeAll(async () => {
    wrong = await createLine(admin, 'Wrong Line');
    right = await createLine(admin, 'Right Line');
    await ensureProblem('Sticker crooked');
    report = data(await expectStatus(await operator.post(`/api/lines/${wrong._id}/issues`).field('description', 'Sticker crooked'), 201));
  });

  test('the person who sent it moves it; it keeps who reported it and when, and says where it came from', async () => {
    await expectStatus(await move(other, report, String(right._id)), 403);
    await expectStatus(await move(operator, report, String(wrong._id)), 400);
    await expectStatus(await move(operator, report, 'nowhere'), 400);
    const moved = data(await expectStatus(await move(operator, report, String(right._id)), 200));
    expect(moved.line.name).toBe('Right Line');
    const issue = await Issue.findById(report._id).lean();
    expect(String(issue.line)).toBe(String(right._id));
    expect(new Date(issue.createdAt).getTime()).toBe(new Date(report.createdAt).getTime());
    expect(issue.workNotes[issue.workNotes.length - 1]).toMatchObject({ eventType: 'moved', text: expect.stringContaining('Moved from Wrong Line to Right Line') });
    // It is no longer on the line it left
    const left = data(await expectStatus(await admin.get(`/api/lines/${wrong._id}/issues`), 200)).issues;
    expect(left.some(one => String(one._id) === String(report._id))).toBe(false);
  });

  test('it is not moved onto a line where the same thing is open, nor once it is closed', async () => {
    const again = data(await expectStatus(await operator.post(`/api/lines/${wrong._id}/issues`).field('description', 'Sticker crooked'), 201));
    const refused = await expectStatus(await move(operator, again, String(right._id)), 409);
    expect(refused.body.details).toMatchObject({ reason: 'SAME_OPEN_THERE' });
    // Whoever may change other people's reports moves any that is not closed
    const other3 = await createLine(admin, 'Third Line');
    await expectStatus(await move(admin, again, String(other3._id)), 200);
    const options = { rootCause: 'worn_part', actionTaken: 'replaced_part' };
    await expectStatus(await admin.put(`/api/lines/${other3._id}/issues/${again._id}`).send({
      status: 'resolved', resolution: { rootCause: options.rootCause, actionsTaken: [options.actionTaken], additionalComments: 'Reset the applicator head.' }
    }), 200);
    await expectStatus(await move(admin, again, String(wrong._id), other3), 409);
  });
});

test('a call for quality is listed on the Quality Overview while it waits; a kind can be marked for quality', async () => {
  const quality = named('Need quality');
  expect(quality.forQuality).toBe(true);
  expect(named('Need help').forQuality).toBe(false);
  const waiting = async () => data(await expectStatus(await admin.get('/api/quality/dashboard'), 200));

  const call = data(await expectStatus(await send(operator, { kindId: String(quality._id), description: 'Need quality' }), 201));
  expect(call.kind.forQuality).toBe(true);
  let said = await waiting();
  expect(said.summary.calls).toBe(1);
  expect(said.calls).toEqual([expect.objectContaining({ _id: String(call._id), line: expect.objectContaining({ name: 'Kinds Line' }), createdBy: expect.any(String), status: 'open' })]);

  // A kind marked for quality later lists the calls already open; a change that does not say keeps it
  const help = data(await expectStatus(await admin.post('/api/call-kinds').send({ name: 'Check a label', icon: 'clipboard-check' }), 201));
  expect(help.forQuality).toBe(false);
  const asked = data(await expectStatus(await send(other, { kindId: String(help._id), description: 'Check a label' }), 201));
  expect((await waiting()).calls.map(one => one._id)).not.toContain(String(asked._id));
  await expectStatus(await admin.put(`/api/call-kinds/${help._id}`).send({ name: 'Check a label', forQuality: true }), 200);
  await expectStatus(await admin.put(`/api/call-kinds/${help._id}`).send({ name: 'Check a label' }), 200);
  expect((await waiting()).calls.map(one => one._id)).toEqual([String(call._id), String(asked._id)]);
  await expectStatus(await admin.put(`/api/call-kinds/${help._id}`).send({ name: 'Check a label', forQuality: false }), 200);

  // Closed, it no longer waits
  await expectStatus(await close(technician, call), 200);
  await expectStatus(await close(technician, asked), 200);
  said = await waiting();
  expect(said.summary.calls).toBe(0);
  expect(said.calls).toEqual([]);
});
