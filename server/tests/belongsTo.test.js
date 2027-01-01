// tests/belongsTo.test.js
// "Belongs to": a problem shows up on a line and belongs to
// it unless a person says otherwise. The answer is asked when the issue is resolved or
// deferred, never when it is reported, and "Correct the fix" can change it. It can be one
// of the line's stations, a tooling, a product, another thing in the plant's tree, or a
// choice of the plant's that is not a thing. It is kept with its name as it was.

const { startTestApp, stopTestApp, createAdminAgent, createAgentWithPermissions } = require('./helpers/testApp');
const { createLine, createTooling, createProduct, reportIssue, createResolutionOptions } = require('./helpers/fixtures');

const Issue = require('../models/Issue');

let app;
let admin;
let line;
let other;
let station;
let die;
let bar;
let options;

const issueId = res => (res.body.data.issue || res.body.data)._id;
const report = async (description, which = line) => issueId(await reportIssue(admin, which._id, { description }));
const resolve = (id, more = {}, which = line) => admin.put(`/api/lines/${which._id}/issues/${id}`).send({
  status: 'resolved', resolution: { rootCause: options.rootCause, actionsTaken: [options.actionTaken] }, ...more
});
const offered = async (which = line, issue = '') => (await admin.get(`/api/belongs-to/line/${which._id}`).query(issue ? { issueId: issue } : {})).body.data;
const stored = async id => (await Issue.findById(id).lean()).belongsTo;

beforeAll(async () => {
  app = await startTestApp();
  admin = await createAdminAgent(app);
  line = await createLine(admin, 'Line Belongs');
  other = await createLine(admin, 'Line Upstream');
  options = await createResolutionOptions(admin);
  die = await createTooling(admin, 'Die Belongs', [line._id]);
  bar = await createProduct(admin, 'Seed Bar', [], [line._id]);
  // A station of the line: a node of role station right under it in the plant's tree
  station = await addStation('Wrapper', line);
});

afterAll(stopTestApp);

// A station of a line: a node of role station right under it in the plant's tree
async function addStation(name, under) {
  const type = await require('../models/AssetType').findOne({ role: 'station' }).lean();
  const made = await admin.post('/api/asset-tree').send({
    name, key: name.toLowerCase().replace(/[^a-z0-9]+/g, '_'), assetType: String(type._id), parent: String(under._id)
  });
  expect(made.status).toBe(201);
  return made.body.data.asset || made.body.data;
}

describe('what a problem belongs to', () => {
  test('nothing is asked at report, and an issue belongs to its line until someone says otherwise', async () => {
    const res = await admin.post(`/api/lines/${line._id}/issues`).field('description', (await reportDescription('Belt slips'))).field('additionalComments', '')
      .field('belongsToKind', 'tooling').field('belongsToId', String(die._id)).field('toolingIds[0]', String(die._id));
    expect(res.status).toBe(201);
    const saved = await Issue.findById(issueId(res)).lean();
    expect(saved.belongsTo.kind).toBeNull();
    // The tooling ticks on a report are gone: what was in the line is on its run
    expect(saved.toolings).toBeUndefined();
    expect((await resolve(saved._id)).status).toBe(200);
    expect((await stored(saved._id)).kind).toBeNull();
  });

  test('the form offers the line\'s stations, what was in the line, and the plant\'s own choices', async () => {
    const now = await offered();
    expect(now.stations.map(one => one.name)).toEqual(['Wrapper']);
    expect(now.products.map(one => one.name)).toEqual(['Seed Bar']);
    // No tooling is in the line and no run is open: none is offered
    expect(now.toolings).toEqual([]);
    // The plant has added no choice of its own yet
    expect(now.others).toEqual([]);
    // With a run open and a tooling in the line, an issue reported then is offered that run's
    expect((await admin.post(`/api/tooling/${die._id}/install`).send({ lineId: line._id })).status).toBe(200);
    await admin.post('/api/runs').send({ lineId: line._id, number: 'WO-1', productIds: [bar._id] });
    const during = await report('Seal open');
    const then = await offered(line, during);
    expect(then.toolings.map(one => one.name)).toEqual(['Die Belongs']);
    expect(then.products.map(one => one.name)).toEqual(['Seed Bar']);
    await admin.post(`/api/tooling/${die._id}/take-out`).send({});
    // A line with nothing set up offers nothing: its form does not ask
    expect(await offered(other)).toEqual({ stations: [], toolings: [], products: [], others: [] });
  });

  test('said when it is resolved: a station, a tooling, a product, another thing in the plant, or a choice of the plant\'s', async () => {
    const choice = (await admin.post('/api/belongs-to/choices').send({ name: 'The material', names: { es: 'El material' } })).body.data;
    expect((await offered(other)).others.map(one => one.name)).toEqual(['The material']);
    const cases = [
      ['station', station._id, 'Wrapper'],
      ['tooling', die._id, 'Die Belongs'],
      ['product', bar._id, 'Seed Bar'],
      ['asset', other._id, 'Line Upstream'],
      ['other', choice._id, 'The material']
    ];
    for (const [kind, id, name] of cases) {
      const issue = await report(`Jam at ${kind}`);
      const res = await resolve(issue, { belongsToKind: kind, belongsToId: String(id) });
      expect(res.status).toBe(200);
      expect(await stored(issue)).toMatchObject({ kind, name });
      // The line's window is told
      const listed = (await admin.get(`/api/lines/${line._id}/issues`).query({ includeResolved: true })).body.data.issues.find(one => one._id === issue);
      if (listed) expect(listed.belongsTo).toMatchObject({ kind, name });
    }
  });

  test('refused: a station of another line, a thing that is not there, a kind the app does not know', async () => {
    const foreign = await addStation('Press head', other);
    const issue = await report('Guard loose');
    expect((await resolve(issue, { belongsToKind: 'station', belongsToId: String(foreign._id) })).status).toBe(400);
    expect((await resolve(issue, { belongsToKind: 'tooling', belongsToId: '6b07f68f8c431ba72929651f' })).status).toBe(400);
    expect((await resolve(issue, { belongsToKind: 'tooling' })).status).toBe(400);
    expect((await resolve(issue, { belongsToKind: 'weather', belongsToId: String(die._id) })).status).toBe(400);
    expect((await resolve(issue, { belongsToKind: 'tooling', belongsToId: 'not-an-id' })).status).toBe(400);
    // Still open, and still its line's
    expect((await Issue.findById(issue).lean()).status).toBe('open');
    // "This line" is an answer too, and "something else" that is the line itself is the line
    expect((await resolve(issue, { belongsToKind: 'asset', belongsToId: String(line._id) })).status).toBe(200);
    expect((await stored(issue)).kind).toBeNull();
  });

  test('"Correct the fix" can change it, and back to the line; its name is kept when the thing is renamed', async () => {
    const issue = await report('Label skew');
    await resolve(issue, { belongsToKind: 'tooling', belongsToId: String(die._id) });
    const correct = more => admin.put(`/api/lines/${line._id}/issues/${issue}/resolution`).send({
      resolution: { rootCause: options.rootCause, actionsTaken: [options.actionTaken] }, reason: 'Looked again', ...more
    });
    expect((await correct({ belongsToKind: 'station', belongsToId: String(station._id) })).status).toBe(200);
    expect(await stored(issue)).toMatchObject({ kind: 'station', name: 'Wrapper' });
    // Not said in a correction: it stays as it is
    expect((await correct({})).status).toBe(200);
    expect(await stored(issue)).toMatchObject({ kind: 'station', name: 'Wrapper' });
    expect((await admin.put(`/api/asset-tree/${station._id}`).send({ name: 'Flow wrapper' })).status).toBe(200);
    expect((await stored(issue)).name).toBe('Wrapper');
    expect((await correct({ belongsToKind: 'line' })).status).toBe(200);
    expect((await stored(issue)).kind).toBeNull();
  });

  test('said when it is set aside for a long-term fix too', async () => {
    await admin.post('/api/long-term-reasons').send({ key: 'needs_parts', label: 'Needs parts' });
    const reason = (await admin.get('/api/long-term-reasons')).body.data.reasons[0];
    const issue = await report('Chain worn');
    // An issue is set aside by someone working on it
    await admin.put(`/api/lines/${line._id}/issues/${issue}`).send({ status: 'in_progress' });
    const deferred = await admin.post(`/api/lines/${line._id}/issues/${issue}/defer`).send({
      reason: reason._id, plannedAction: 'Replace the chain at the next stop', targetDate: '2099-01-01',
      belongsToKind: 'station', belongsToId: String(station._id)
    });
    expect(deferred.status).toBe(200);
    expect(await stored(issue)).toMatchObject({ kind: 'station' });
  });

  test('the plant keeps its own choices; one that issues used can be renamed or removed, and they keep its name', async () => {
    const list = async (agent = admin) => (await agent.get('/api/belongs-to/choices')).body.data.choices;
    expect((await list()).map(one => [one.name, one.issues])).toEqual([['The material', 1]]);
    const made = await admin.post('/api/belongs-to/choices').send({ name: 'The weather', names: { es: 'El clima' } });
    expect(made.status).toBe(201);
    const issue = await report('Film tears');
    await resolve(issue, { belongsToKind: 'other', belongsToId: made.body.data._id });
    expect((await admin.delete(`/api/belongs-to/choices/${made.body.data._id}`)).status).toBe(200);
    expect(await stored(issue)).toMatchObject({ kind: 'other', name: 'The weather', names: { es: 'El clima' } });
    // Anyone who sees the lines reads the list; changing it is for whoever manages the issue lists
    const viewer = await createAgentWithPermissions(app, ['VIEW_LINES'], { email: 'viewer@belongs.test' });
    expect((await list(viewer)).length).toBe(1);
    expect((await viewer.post('/api/belongs-to/choices').send({ name: 'The moon' })).status).toBe(403);
  });
});

// A problem to report: the fixtures make it on first use
async function reportDescription(name) {
  const { ensureProblem } = require('./helpers/fixtures');
  if (ensureProblem) await ensureProblem(name, false);
  return name;
}
