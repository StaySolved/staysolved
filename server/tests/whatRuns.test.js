// tests/whatRuns.test.js
// What runs on a line. First: what goes with what is
// stored once, and nothing forces tooling: a product goes on a line directly, a tooling
// needs no line, and a quality report needs no die.

const { startTestApp, stopTestApp, createAdminAgent } = require('./helpers/testApp');
const { createLine, createTooling, createProduct, reportIssue } = require('./helpers/fixtures');

const Asset = require('../models/Asset');
const AssetType = require('../models/AssetType');
const Product = require('../models/Product');
const Tooling = require('../models/Tooling');
const Line = require('../models/Line');

// The administrator's password: finishing a changeover is signed with it
const PASSWORD = 'Test-Pass-123!';
let admin;
let kettle;   // a line that runs no tooling
let press;    // a line with a die

beforeAll(async () => {
  const app = await startTestApp();
  admin = await createAdminAgent(app, { password: PASSWORD });
  kettle = await createLine(admin, 'Kettle 1');
  press = await createLine(admin, 'Press 1');
});

afterAll(stopTestApp);

const ids = list => list.map(item => String(item._id || item));
const products = async () => (await admin.get('/api/products')).body.data.products;
const toolings = async () => (await admin.get('/api/tooling')).body.data.toolings;
const choicesFor = async line => (await admin.get(`/api/lines/${line._id}/tooling-with-products`)).body.data;
const issueId = res => (res.body.data.issue || res.body.data)._id;

describe('what goes with what, stored once', () => {
  let die;
  let bracket;
  let soup;

  test('a product goes on a line with no tooling at all', async () => {
    const made = await admin.post('/api/products').send({ productName: 'Tomato Soup', associatedLines: [kettle._id] });
    expect(made.status).toBe(201);
    soup = made.body.data;
    expect(ids(soup.associatedLines)).toEqual([String(kettle._id)]);
    expect(soup.associatedToolings).toEqual([]);
    // Neither list is needed to add one
    expect((await admin.post('/api/products').send({ productName: 'Not Yet Planned' })).status).toBe(201);
  });

  test('a tooling needs no line', async () => {
    const made = await admin.post('/api/tooling').send({ name: 'Die On The Rack' });
    expect(made.status).toBe(201);
    expect(made.body.data.associatedLines).toEqual([]);
  });

  test('a tooling\'s products are looked up, not kept on the tooling', async () => {
    die = await createTooling(admin, 'Die P1', [press._id]);
    bracket = await createProduct(admin, 'Bracket', [die._id], [press._id]);
    const listed = (await toolings()).find(t => t._id === String(die._id));
    expect(listed.products.map(p => p.productName)).toEqual(['Bracket']);
    expect((await Tooling.findById(die._id).lean()).associatedProducts).toBeUndefined();
    expect((await Line.findById(press._id).lean()).associatedToolings).toBeUndefined();
    // The product stops being made with it: the tooling's list follows, with nothing to keep in step
    expect((await admin.put(`/api/products/${bracket._id}`).send({ productName: 'Bracket', associatedToolings: [], associatedLines: [press._id] })).status).toBe(200);
    expect((await toolings()).find(t => t._id === String(die._id)).products).toEqual([]);
    expect((await admin.put(`/api/products/${bracket._id}`).send({ productName: 'Bracket', associatedToolings: [die._id], associatedLines: [press._id] })).status).toBe(200);
  });

  test('a product\'s lines are its own: changing where a tooling fits does not change them', async () => {
    const changed = await admin.put(`/api/tooling/${die._id}`).send({ name: 'Die P1', associatedLines: [press._id, kettle._id] });
    expect(changed.status).toBe(200);
    expect(ids((await Product.findById(bracket._id).lean()).associatedLines)).toEqual([String(press._id)]);
    expect((await admin.put(`/api/tooling/${die._id}`).send({ name: 'Die P1', associatedLines: [press._id] })).status).toBe(200);
  });

  test('a product has no twin in the tree, and the tree has no type "Product"', async () => {
    const before = await Asset.countDocuments({});
    await createProduct(admin, 'Clip', [die._id], [press._id]);
    expect(await Asset.countDocuments({})).toBe(before);
    await admin.get('/api/asset-types');
    expect(await AssetType.findOne({ key: 'product' })).toBeNull();
    expect((await AssetType.findOne({ key: 'tooling' }).lean()).allowedChildTypes).toEqual([]);
  });

  test('a tooling that products are made with is not deleted; a product can be', async () => {
    expect((await admin.delete(`/api/tooling/${die._id}`)).status).toBe(409);
    const spare = await createProduct(admin, 'Spare Part', [], [press._id]);
    expect((await admin.delete(`/api/products/${spare._id}`)).status).toBe(200);
    expect((await products()).map(p => p.productName)).not.toContain('Spare Part');
  });

  test('what a line offers for a quality report: its toolings with their products, and its own products', async () => {
    const onPress = await choicesFor(press);
    expect(onPress.toolings.map(t => [t.name, t.products.map(p => p.productName)])).toEqual([['Die P1', ['Bracket', 'Clip']]]);
    expect(onPress.products.map(p => p.productName)).toEqual(['Bracket', 'Clip']);
    // A line that runs no tooling still has its products
    const onKettle = await choicesFor(kettle);
    expect(onKettle.toolings).toEqual([]);
    expect(onKettle.products.map(p => p.productName)).toEqual(['Tomato Soup']);
  });

  test('a quality hold on a line with no tooling names the line\'s own products', async () => {
    const report = await reportIssue(admin, kettle._id, { description: 'Burnt batch', isQualityRelated: 'true' });
    expect(report.status).toBe(201);
    const hold = await admin.put(`/api/lines/${kettle._id}/issues/${issueId(report)}/quality-hold`)
      .send({ productOnHold: 'yes', affectedProductNames: ['Tomato Soup'] });
    expect(hold.status).toBe(200);
    const saved = await require('../models/Hold').findOne({ issue: issueId(report) }).lean();
    expect(saved.affectedProductNames).toEqual(['Tomato Soup']);
    expect(ids(saved.affectedProducts)).toEqual([String(soup._id)]);
    expect(saved.affectedTooling || null).toBeNull();
    // A product that does not run on this line is refused
    const wrong = await admin.put(`/api/lines/${kettle._id}/issues/${issueId(report)}/quality-hold`)
      .send({ productOnHold: 'yes', affectedProductNames: ['Bracket'] });
    expect(wrong.status).toBe(400);
  });
});

describe('families and revisions', () => {
  let soups;

  test('a plant makes its families; two cannot share a name', async () => {
    const made = await admin.post('/api/products/families').send({ name: 'Soups', names: { es: 'Sopas' } });
    expect(made.status).toBe(201);
    soups = made.body.data;
    expect((await admin.post('/api/products/families').send({ name: 'soups' })).status).toBe(409);
    expect((await admin.post('/api/products/families').send({ name: '' })).status).toBe(400);
  });

  test('a product sits in a family and has a revision; leaving them out of a change keeps them', async () => {
    const soup = (await products()).find(p => p.productName === 'Tomato Soup');
    const put = body => admin.put(`/api/products/${soup._id}`).send({ productName: 'Tomato Soup', associatedLines: [kettle._id], ...body });
    expect((await put({ family: soups._id, revision: 'C' })).status).toBe(200);
    let now = (await products()).find(p => p.productName === 'Tomato Soup');
    expect([now.family.name, now.family.names.es, now.revision]).toEqual(['Soups', 'Sopas', 'C']);
    expect((await put({})).status).toBe(200);
    now = (await products()).find(p => p.productName === 'Tomato Soup');
    expect([now.family.name, now.revision]).toEqual(['Soups', 'C']);
    expect((await put({ family: '507f1f77bcf86cd799439011' })).status).toBe(400);
    expect((await put({ revision: 'x'.repeat(31) })).status).toBe(400);
  });

  test('the list of families says how many products sit in each', async () => {
    await admin.post('/api/products/families').send({ name: 'Sauces' });
    const families = (await admin.get('/api/products/families')).body.data.families;
    expect(families.map(f => [f.name, f.products])).toEqual([['Sauces', 0], ['Soups', 1]]);
  });

  test('a family is renamed, and removed without taking its products with it', async () => {
    expect((await admin.put(`/api/products/families/${soups._id}`).send({ name: 'Soups and broths' })).status).toBe(200);
    const removed = await admin.delete(`/api/products/families/${soups._id}`);
    expect(removed.status).toBe(200);
    expect(removed.body.data.productsLeftWithoutAFamily).toBe(1);
    const soup = (await products()).find(p => p.productName === 'Tomato Soup');
    expect(soup.family).toBeNull();
    expect(soup.revision).toBe('C');
    expect((await admin.get('/api/products/families')).body.data.families.map(f => f.name)).toEqual(['Sauces']);
  });
});

// A product or a tooling is being introduced, or released. The two kinds are the code's;
// the plant names its stages. Retired is not a stage: it is the one switch everything has.
describe('stages, and retiring a product', () => {
  let trial;
  const stages = async () => (await admin.get('/api/products/stages')).body.data.stages;

  test('the plant starts with two stages and makes its own, each of one of two kinds', async () => {
    expect((await stages()).map(s => [s.name, s.kind, s.inUse])).toEqual([['Being introduced', 'introducing', 0], ['Released', 'released', 0]]);
    const made = await admin.post('/api/products/stages').send({ name: 'Pilot lot', kind: 'introducing' });
    expect(made.status).toBe(201);
    trial = made.body.data;
    expect((await admin.post('/api/products/stages').send({ name: 'pilot LOT', kind: 'released' })).status).toBe(409);
    expect((await admin.post('/api/products/stages').send({ name: 'No kind' })).status).toBe(400);
    expect((await admin.post('/api/products/stages').send({ name: 'Odd', kind: 'retired' })).status).toBe(400);
    expect((await admin.put(`/api/products/stages/${trial._id}`).send({ name: 'Pilot run', kind: 'introducing' })).status).toBe(200);
    expect((await stages()).map(s => s.name)).toEqual(['Being introduced', 'Released', 'Pilot run']);
  });

  test('a product and a tooling are at a stage; with none said they are released', async () => {
    const made = await admin.post('/api/products').send({ productName: 'New Flavour', associatedLines: [kettle._id], stage: trial._id });
    expect(made.status).toBe(201);
    const listed = (await products()).find(p => p.productName === 'New Flavour');
    expect(listed.stage).toMatchObject({ name: 'Pilot run', kind: 'introducing' });
    expect((await products()).find(p => p.productName === 'Tomato Soup').stage).toBeNull();
    // Leaving the stage out of a change keeps it; null takes it away
    const put = body => admin.put(`/api/products/${listed._id}`).send({ productName: 'New Flavour', associatedLines: [kettle._id], ...body });
    expect((await put({})).status).toBe(200);
    expect((await products()).find(p => p.productName === 'New Flavour').stage.name).toBe('Pilot run');
    expect((await put({ stage: '507f1f77bcf86cd799439011' })).status).toBe(400);
    const die = await admin.post('/api/tooling').send({ name: 'Die Pilot', stage: trial._id });
    expect(die.status).toBe(201);
    expect((await toolings()).find(t => t.name === 'Die Pilot').stage).toMatchObject({ name: 'Pilot run', kind: 'introducing' });
    expect((await stages()).find(s => s.name === 'Pilot run').inUse).toBe(2);
    const { isReleased } = require('../services/whatRuns');
    expect([isReleased(listed), isReleased({ stage: null }), isReleased({ stage: { kind: 'released' } })]).toEqual([false, true, true]);
  });

  test('a stage that anything is at is not removed; an unused one is', async () => {
    const refused = await admin.delete(`/api/products/stages/${trial._id}`);
    expect(refused.status).toBe(409);
    expect(JSON.stringify(refused.body)).toContain('STAGE_IN_USE');
    const spare = await admin.post('/api/products/stages').send({ name: 'Spare', kind: 'released' });
    expect((await admin.delete(`/api/products/stages/${spare.body.data._id}`)).status).toBe(200);
    expect((await stages()).map(s => s.name)).not.toContain('Spare');
  });

  test('a retired product leaves the lists people pick from and stays on the page that sets it up', async () => {
    const soup = (await products()).find(p => p.productName === 'Tomato Soup');
    expect((await choicesFor(kettle)).products.map(p => p.productName)).toContain('Tomato Soup');
    expect((await admin.post(`/api/products/${soup._id}/retire`)).status).toBe(200);
    expect((await choicesFor(kettle)).products.map(p => p.productName)).not.toContain('Tomato Soup');
    expect((await products()).find(p => p.productName === 'Tomato Soup').switchedOffAt).toBeTruthy();
    // A hold cannot name it any more
    const report = await reportIssue(admin, kettle._id, { description: 'Burnt batch two', isQualityRelated: 'true' });
    const hold = await admin.put(`/api/lines/${kettle._id}/issues/${issueId(report)}/quality-hold`).send({ productOnHold: 'yes', affectedProductNames: ['Tomato Soup'] });
    expect(hold.status).toBe(400);
    expect((await admin.post(`/api/products/${soup._id}/bring-back`)).status).toBe(200);
    expect((await choicesFor(kettle)).products.map(p => p.productName)).toContain('Tomato Soup');
  });

  test('a product that a quality report names is not deleted', async () => {
    const soup = (await products()).find(p => p.productName === 'Tomato Soup');
    const refused = await admin.delete(`/api/products/${soup._id}`);
    expect(refused.status).toBe(409);
    expect(refused.body.code || refused.body.error?.code).toBe('LINE_HAS_HISTORY');
  });
});

// A tooling is a node of the plant's tree, as a line is. Where it sits says what is
// installed; while it is out, a status the plant names says where it is.
describe('tooling in the tree', () => {
  let die;
  let spare;
  let statuses;
  const tooling = async name => (await toolings()).find(t => t.name === name);
  const board = async () => (await admin.get('/api/dashboard/lines')).body.data.lines;
  const install = (t, line) => admin.post(`/api/tooling/${t._id}/install`).send({ lineId: line._id });
  const takeOut = (t, body = {}) => admin.post(`/api/tooling/${t._id}/take-out`).send(body);

  test('a tooling is one node of the tree, of the role "tooling", and nothing beside it', async () => {
    const before = await Asset.countDocuments({});
    die = await createTooling(admin, 'Die T1', [press._id]);
    spare = await createTooling(admin, 'Die T2', []);
    expect(await Asset.countDocuments({})).toBe(before + 2);
    const node = await Asset.findById(die._id).lean();
    expect([node.role, node.name, node.parents.length, node.key]).toEqual(['tooling', 'Die T1', 0, 'tooling_die_t1']);
    expect((await Tooling.findById(die._id)).name).toBe('Die T1');
    // Two toolings cannot share a name; a tooling and a line can
    expect((await admin.post('/api/tooling').send({ name: 'Die T1' })).status).toBe(409);
    expect((await admin.post('/api/tooling').send({ name: 'Press 1' })).status).toBe(201);
    // A new one is out of any line, with nothing said about where
    expect(await tooling('Die T1')).toMatchObject({ installedIn: null, away: { status: null } });
  });

  test('put in a line, it sits under the line, and the board and the lists say it is in it', async () => {
    expect((await install(die, press)).status).toBe(200);
    expect(String((await Asset.findById(die._id).lean()).parents[0])).toBe(String(press._id));
    expect((await tooling('Die T1')).installedIn.name).toBe('Press 1');
    expect((await board()).find(l => l.name === 'Press 1').installedToolings.map(t => t.name)).toEqual(['Die T1']);
    expect((await admin.get('/api/lines')).body.data.lines.find(l => l.name === 'Press 1').installedToolings.map(t => t.name)).toEqual(['Die T1']);
    expect((await choicesFor(press)).toolings.find(t => t.name === 'Die T1').isCurrent).toBe(true);
    expect((await admin.get(`/api/tooling/line/${press._id}`)).body.data.toolings.find(t => t.name === 'Die T1').isInstalled).toBe(true);
    // In a line it was not said to fit: it fits it from then on
    expect((await install(spare, kettle)).status).toBe(200);
    expect((await tooling('Die T2')).associatedLines.map(l => l.name)).toEqual(['Kettle 1']);
    // Its form cannot take the line it is in out of the lines it fits
    expect((await admin.put(`/api/tooling/${spare._id}`).send({ name: 'Die T2', associatedLines: [] })).status).toBe(200);
    expect((await tooling('Die T2')).associatedLines.map(l => l.name)).toEqual(['Kettle 1']);
  });

  test('the plant has three statuses to start with for a tooling that is out, and makes its own', async () => {
    statuses = (await admin.get('/api/tooling/away-statuses')).body.data.statuses;
    expect(statuses.map(s => s.name)).toEqual(['On the rack', 'In repair', 'At a vendor']);
    expect(statuses[0].names.es).toBe('En el estante');
    const made = await admin.post('/api/tooling/away-statuses').send({ name: 'At the tool room' });
    expect(made.status).toBe(201);
    expect((await admin.post('/api/tooling/away-statuses').send({ name: 'in repair' })).status).toBe(409);
    expect((await admin.put(`/api/tooling/away-statuses/${made.body.data._id}`).send({ name: 'In the tool room' })).status).toBe(200);
    expect((await admin.get('/api/tooling/away-statuses')).body.data.statuses.map(s => s.name)).toEqual(['On the rack', 'In repair', 'At a vendor', 'In the tool room']);
  });

  test('taken out, it leaves the line and says where it is and when it is due back', async () => {
    const repair = statuses.find(s => s.name === 'In repair');
    const out = await takeOut(die, { statusId: repair._id, note: 'Cracked insert', dueBack: '2026-12-10' });
    expect(out.status).toBe(200);
    const now = await tooling('Die T1');
    expect(now.installedIn).toBeNull();
    expect(now.away).toMatchObject({ status: { name: 'In repair' }, note: 'Cracked insert' });
    expect(now.away.dueBack.slice(0, 10)).toBe('2026-12-10');
    expect(now.away.since).toBeTruthy();
    expect((await Asset.findById(die._id).lean()).parents).toEqual([]);
    expect((await board()).find(l => l.name === 'Press 1').installedToolings).toEqual([]);
    expect((await admin.get('/api/tooling/away-statuses')).body.data.statuses.find(s => s.name === 'In repair').inUse).toBe(1);
    // Saying it again changes where it is, not since when
    const since = now.away.since;
    expect((await takeOut(die, { statusId: statuses[0]._id })).status).toBe(200);
    expect(await tooling('Die T1')).toMatchObject({ away: { status: { name: 'On the rack' }, note: '', since } });
    // Back in a line, nothing is left of "out"
    expect((await install(die, press)).status).toBe(200);
    expect((await tooling('Die T1')).away).toMatchObject({ status: null, note: '', dueBack: null, since: null });
    expect((await takeOut(die, { statusId: '507f1f77bcf86cd799439011' })).status).toBe(400);
  });

  test('a status that is removed takes nothing with it: what was out with it is still out', async () => {
    const vendor = statuses.find(s => s.name === 'At a vendor');
    await takeOut(die, { statusId: vendor._id });
    const removed = await admin.delete(`/api/tooling/away-statuses/${vendor._id}`);
    expect(removed.status).toBe(200);
    expect(removed.body.data.leftWithNoStatus).toBe(1);
    expect(await tooling('Die T1')).toMatchObject({ installedIn: null, away: { status: null } });
    expect((await tooling('Die T1')).away.since).toBeTruthy();
  });

  test('a finished changeover puts its tooling in the line and takes out what was in it', async () => {
    await install(die, press);
    const other = await createTooling(admin, 'Die T3', [press._id]);
    const scheduled = await admin.post('/api/changeovers').send({
      lineId: press._id, toToolingIds: [other._id], scheduledStart: new Date(Date.now() + 60000).toISOString()
    });
    expect(scheduled.status).toBe(201);
    const id = (scheduled.body.data.changeover || scheduled.body.data).changeoverId;
    expect((await admin.post(`/api/changeovers/${id}/start`).send({})).status).toBe(200);
    const done = await admin.post(`/api/changeovers/${id}/complete`).send({ signature_password: PASSWORD, signature_reason: 'Test' });
    expect(done.status).toBe(200);
    expect((await admin.get(`/api/changeovers/lines/${press._id}/current-tooling`)).body.data.currentToolings.map(t => t.name)).toEqual(['Die T3']);
    expect((await tooling('Die T3')).installedIn.name).toBe('Press 1');
    expect(await tooling('Die T1')).toMatchObject({ installedIn: null });
    expect(String(other._id)).toBeTruthy();
  });

  test('a tooling is retired once it is out, and is then offered nowhere', async () => {
    const inLine = await tooling('Die T3');
    const refused = await admin.post(`/api/tooling/${inLine._id}/retire`);
    expect(refused.status).toBe(409);
    expect(JSON.stringify(refused.body)).toContain('RETIRE_INSTALLED');
    expect((await admin.post(`/api/tooling/${die._id}/retire`)).status).toBe(200);
    expect((await tooling('Die T1')).switchedOffAt).toBeTruthy();
    expect((await choicesFor(press)).toolings.map(t => t.name)).not.toContain('Die T1');
    expect((await install(die, press)).status).toBe(409);
    expect((await admin.post(`/api/tooling/${die._id}/bring-back`)).status).toBe(200);
    expect((await choicesFor(press)).toolings.map(t => t.name)).toContain('Die T1');
  });

  test('a tooling that an issue names is not deleted; one that nothing names is', async () => {
    // An issue names a tooling when a person says it belongs to it, as it is resolved
    const report = await reportIssue(admin, press._id, { description: 'Flash on part' });
    expect(report.status).toBe(201);
    const options = await require('./helpers/fixtures').createResolutionOptions(admin);
    const resolved = await admin.put(`/api/lines/${press._id}/issues/${(report.body.data.issue || report.body.data)._id}`).send({
      status: 'resolved', resolution: { rootCause: options.rootCause, actionsTaken: [options.actionTaken] }, belongsToKind: 'tooling', belongsToId: String(die._id)
    });
    expect(resolved.status).toBe(200);
    const refused = await admin.delete(`/api/tooling/${die._id}`);
    expect(refused.status).toBe(409);
    expect(refused.body.code || refused.body.error?.code).toBe('LINE_HAS_HISTORY');
    const loose = await createTooling(admin, 'Die Never Used', []);
    expect((await admin.delete(`/api/tooling/${loose._id}`)).status).toBe(200);
    expect(await tooling('Die Never Used')).toBeUndefined();
  });

  test('a line that is retired lets its toolings out; a line that toolings fit is not deleted, from either page', async () => {
    const line = await createLine(admin, 'Press 9');
    const a = await createTooling(admin, 'Die T9a', [line._id]);
    await install(a, line);
    expect((await admin.post(`/api/lines/${line._id}/retire`)).status).toBe(200);
    expect(await tooling('Die T9a')).toMatchObject({ installedIn: null, switchedOffAt: null });
    expect((await admin.post(`/api/lines/${line._id}/bring-back`)).status).toBe(200);
    await install(a, line);
    expect((await admin.delete(`/api/lines/${line._id}`)).status).toBe(409);
    expect((await admin.delete(`/api/asset-tree/${line._id}`)).status).toBe(409);
    expect(await tooling('Die T9a')).toMatchObject({ installedIn: { name: 'Press 9' } });
  });

  test('a place that is deleted lets the toolings in it out; they are not deleted with it', async () => {
    const area = await AssetType.findOne({ key: 'area' }).lean();
    const crib = await admin.post('/api/asset-tree').send({ name: 'Tool crib', key: 'tool_crib', assetType: String(area._id) });
    expect(crib.status).toBe(201);
    const cribId = (crib.body.data.asset || crib.body.data)._id;
    const kept = await createTooling(admin, 'Die In Crib', []);
    // An area can hold tooling: a tool crib, a die store
    expect((await admin.post(`/api/asset-tree/${kept._id}/move`).send({ newParent: cribId })).status).toBe(200);
    expect((await admin.delete(`/api/asset-tree/${cribId}`)).status).toBe(200);
    const after = await Asset.findById(kept._id).lean();
    expect(after).not.toBeNull();
    expect(after.parents).toEqual([]);
    expect(await tooling('Die In Crib')).toMatchObject({ installedIn: null });
  });

  test('in the tree: a tooling made under a line is in it, and moving one into a line installs it', async () => {
    const type = await AssetType.findOne({ key: 'tooling' }).lean();
    const made = await admin.post('/api/asset-tree').send({ name: 'Die Tree 1', key: 'die_tree_1', assetType: String(type._id), parent: String(kettle._id) });
    expect(made.status).toBe(201);
    expect(await tooling('Die Tree 1')).toMatchObject({ installedIn: { name: 'Kettle 1' } });
    expect((await tooling('Die Tree 1')).associatedLines.map(l => l.name)).toEqual(['Kettle 1']);
    expect((await admin.post('/api/asset-tree').send({ name: 'Die Tree 1', key: 'die_tree_1b', assetType: String(type._id) })).status).toBe(409);
    const id = (made.body.data.asset || made.body.data)._id;
    expect((await admin.post(`/api/asset-tree/${id}/move`).send({ newParent: null })).status).toBe(200);
    const out = await tooling('Die Tree 1');
    expect(out.installedIn).toBeNull();
    expect(out.away.since).toBeTruthy();
    expect((await admin.post(`/api/asset-tree/${id}/move`).send({ newParent: String(press._id) })).status).toBe(200);
    expect(await tooling('Die Tree 1')).toMatchObject({ installedIn: { name: 'Press 1' }, away: { since: null } });
    expect((await tooling('Die Tree 1')).associatedLines.map(l => l.name).sort()).toEqual(['Kettle 1', 'Press 1']);
  });

  test('any asset can be said to be out of its place, and back; a tooling is back by going into a line', async () => {
    const machine = await AssetType.findOne({ key: 'production_machine' }).lean();
    const made = await admin.post('/api/asset-tree').send({ name: 'Feed Motor', key: 'feed_motor', assetType: String(machine._id), parent: String(press._id) });
    const id = (made.body.data.asset || made.body.data)._id;
    const rack = (await admin.get('/api/tooling/away-statuses')).body.data.statuses.find(s => s.name === 'In repair');
    const out = await admin.post(`/api/asset-tree/${id}/out`).send({ statusId: rack._id, note: 'Out for rewind', dueBack: '2026-12-01' });
    expect(out.status).toBe(200);
    let motor = await Asset.findById(id).lean();
    expect(motor.away).toMatchObject({ note: 'Out for rewind' });
    expect(String(motor.away.status)).toBe(String(rack._id));
    // It keeps its place in the tree: being out is said, it is not moved
    expect(String(motor.parents[0])).toBe(String(press._id));
    expect((await admin.get(`/api/asset-tree/${id}`)).body.data.away.status.name).toBe('In repair');
    expect((await admin.post(`/api/asset-tree/${id}/back`)).status).toBe(200);
    motor = await Asset.findById(id).lean();
    expect(motor.away).toMatchObject({ status: null, note: '', dueBack: null, since: null });
    // A tooling in a line comes out by the same route, and is not "back" by it
    const inLine = (await toolings()).find(t => t.installedIn);
    expect((await admin.post(`/api/asset-tree/${inLine._id}/out`).send({ note: 'Polishing' })).status).toBe(200);
    expect(await tooling(inLine.name)).toMatchObject({ installedIn: null, away: { note: 'Polishing' } });
    expect((await admin.post(`/api/asset-tree/${inLine._id}/back`)).status).toBe(409);
    expect((await admin.post(`/api/asset-tree/${id}/out`).send({ dueBack: 'soon' })).status).toBe(400);
  });
});
