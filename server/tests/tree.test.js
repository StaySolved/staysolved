// tests/tree.test.js
// The plant's tree, as the plant sets it up:
// a line's kind and the place it sits under, a kind the plant makes itself, moving a line
// with its stations, retiring a node and bringing it back, what the history protects from
// a delete, and the tree brought in from a spreadsheet's rows.

const { startTestApp, stopTestApp, createAdminAgent, createAgentWithPermissions } = require('./helpers/testApp');
const { createLine, reportIssue, createResolutionOptions } = require('./helpers/fixtures');

const Asset = require('../models/Asset');
const AssetType = require('../models/AssetType');
const Line = require('../models/Line');

let app;
let admin;
let options;

beforeAll(async () => {
  app = await startTestApp();
  admin = await createAdminAgent(app);
  options = await createResolutionOptions(admin);
});

afterAll(stopTestApp);

const data = res => res.body.data.asset || res.body.data;
const typeOf = async key => AssetType.findOne({ key }).lean();
const keyOf = name => name.toLowerCase().replace(/[^a-z0-9]+/g, '_');
/** A node made through the tree's own route */
const node = async (name, typeKey, parent) => {
  const res = await admin.post('/api/asset-tree').send({
    name, key: keyOf(name), assetType: String((await typeOf(typeKey))._id), ...(parent && { parent: String(parent._id || parent) })
  });
  expect(res.status).toBe(201);
  return data(res);
};
const choices = async (agent = admin) => (await agent.get('/api/lines/choices')).body.data;
const listed = async (query = {}) => (await admin.get('/api/lines').query(query)).body.data.lines;
const onBoard = async () => (await admin.get('/api/dashboard/lines')).body.data.lines.map(l => l.name);
const fresh = id => Asset.findById(id).lean();
const issueId = res => (res.body.data.issue || res.body.data)._id;

describe('a new install', () => {
  test('has the app\'s own types from the first time they are asked for, each with its role', async () => {
    expect(await AssetType.countDocuments({})).toBe(0);
    const types = (await admin.get('/api/asset-types')).body.data.assetTypes;
    expect(types.length).toBeGreaterThan(15);
    const role = key => types.find(t => t.key === key).role;
    expect([role('plant'), role('area'), role('production_line'), role('production_machine'), role('tooling'), role('chiller')])
      .toEqual(['plant', 'area', 'line', 'station', 'tooling', 'other']);
    // "Seed default types" is gone: there is nothing to press
    expect((await admin.post('/api/asset-types/seed').send({})).status).toBe(404);
  });
});

describe('a line\'s kind and the place it sits under', () => {
  let plant;
  let bakery;
  let packing;

  test('with no plant in the tree a new line sits at the top, of the plant\'s first kind', async () => {
    const first = await choices();
    expect(first.kinds.map(k => k.name)).toEqual(['Line']);
    expect(first).toMatchObject({ places: [], defaultPlace: null });
    const line = await createLine(admin, 'Line Alone');
    const saved = await fresh(line._id);
    expect([saved.parents.length, saved.depth, saved.role]).toEqual([0, 0, 'line']);
    expect(String(saved.assetType)).toBe(String(first.kinds[0]._id));
  });

  test('once the tree has a plant, a new line goes under it; the form lists the plant and its areas by path', async () => {
    plant = await node('StaySolved Test Co.', 'plant');
    bakery = await node('Bakery', 'area', plant);
    packing = await node('Packing', 'area', plant);
    const now = await choices();
    expect(now.places.map(p => p.path)).toEqual(['StaySolved Test Co.', 'StaySolved Test Co. > Bakery', 'StaySolved Test Co. > Packing']);
    expect(String(now.defaultPlace)).toBe(String(plant._id));

    const line = await createLine(admin, 'Line Under Plant');
    expect(String((await fresh(line._id)).parents[0])).toBe(String(plant._id));
    // Saying "nothing" is not the same as not saying
    const top = await admin.post('/api/lines').send({ name: 'Line At Top', parentId: null });
    expect(top.status).toBe(201);
    expect((await fresh(top.body.data._id)).parents).toEqual([]);
  });

  test('the list of lines says each line\'s kind, the node it sits under and its area', async () => {
    const made = await admin.post('/api/lines').send({ name: 'Oven 1', parentId: bakery._id });
    expect(made.status).toBe(201);
    const oven = (await listed()).find(l => l.name === 'Oven 1');
    expect(oven.kind.name).toBe('Line');
    expect(String(oven.parent)).toBe(String(bakery._id));
    expect(oven.area).toMatchObject({ name: 'Bakery' });
    expect((await listed()).find(l => l.name === 'Line At Top')).toMatchObject({ parent: null, area: null });
  });

  test('a plant makes its own kind of line, and it goes wherever a line goes', async () => {
    const made = await admin.post('/api/asset-types').send({ name: 'Wrapper', key: 'wrapper', category: 'production', role: 'line' });
    expect(made.status).toBe(201);
    expect(data(made).role).toBe('line');
    expect((await choices()).kinds.map(k => k.name)).toEqual(['Line', 'Wrapper']);

    // The area's type lists "production_line" under it; a kind of the same role goes there too
    const line = await admin.post('/api/lines').send({ name: 'Wrapper 1', typeId: data(made)._id, parentId: packing._id });
    expect(line.status).toBe(201);
    expect((await listed()).find(l => l.name === 'Wrapper 1').kind.name).toBe('Wrapper');
    expect((await Line.findById(line.body.data._id)).role).toBe('line');
    // ...and through the tree's own form
    const viaTree = await admin.post('/api/asset-tree').send({ name: 'Wrapper 2', key: 'wrapper_2', assetType: data(made)._id, parent: packing._id });
    expect(viaTree.status).toBe(201);
    // A type that is nothing in particular still goes only where it is listed
    const odd = await admin.post('/api/asset-types').send({ name: 'Forklift', key: 'forklift', category: 'other' });
    expect(data(odd).role).toBe('other');
    const refused = await admin.post('/api/asset-tree').send({ name: 'Forklift 1', key: 'forklift_1', assetType: data(odd)._id, parent: packing._id });
    expect(refused.status).toBe(400);
  });

  test('a kind that is not a line is refused for a line', async () => {
    const area = await typeOf('area');
    expect((await admin.post('/api/lines').send({ name: 'Not A Line', typeId: String(area._id) })).status).toBe(400);
    const oven = (await listed()).find(l => l.name === 'Oven 1');
    expect((await admin.put(`/api/lines/${oven._id}`).send({ name: 'Oven 1', typeId: String(area._id) })).status).toBe(400);
  });

  test('a type\'s role stays once something in the tree is of that type', async () => {
    const wrapper = await typeOf('wrapper');
    const locked = await admin.put(`/api/asset-types/${wrapper._id}`).send({ role: 'station' });
    expect(locked.status).toBe(409);
    expect(locked.body.details?.reason || locked.body.error?.details?.reason).toBe('TYPE_ROLE_IN_USE');
    // The same role again changes nothing and is fine; an unused type's role can change
    expect((await admin.put(`/api/asset-types/${wrapper._id}`).send({ role: 'line', name: 'Wrapper line' })).status).toBe(200);
    const forklift = await typeOf('forklift');
    expect((await admin.put(`/api/asset-types/${forklift._id}`).send({ role: 'station' })).status).toBe(200);
    expect((await typeOf('forklift')).role).toBe('station');
  });

  test('changing a line\'s place moves it with its stations; leaving the place out leaves it where it is', async () => {
    const oven = (await listed()).find(l => l.name === 'Oven 1');
    const mixer = await node('Mixer', 'production_machine', oven);
    expect((await fresh(mixer._id)).ancestors.map(String)).toEqual([plant._id, bakery._id, oven._id].map(String));

    const moved = await admin.put(`/api/lines/${oven._id}`).send({ name: 'Oven 1', parentId: packing._id });
    expect(moved.status).toBe(200);
    expect((await listed()).find(l => l.name === 'Oven 1').area).toMatchObject({ name: 'Packing' });
    // The station under it has the new path: the line's own model reads lines only, and
    // the update of what is under a moved line once looked there
    const station = await fresh(mixer._id);
    expect(station.ancestors.map(String)).toEqual([plant._id, packing._id, oven._id].map(String));
    expect(station.path).toBe(`${(await fresh(oven._id)).path}.mixer`);
    expect((await admin.get(`/api/lines/${oven._id}/stations`)).body.data.stations.map(s => s.name)).toEqual(['Mixer']);

    const renamed = await admin.put(`/api/lines/${oven._id}`).send({ name: 'Oven One' });
    expect(renamed.status).toBe(200);
    expect(String((await fresh(oven._id)).parents[0])).toBe(String(packing._id));
    // The tree's own "move" does the same
    const back = await admin.post(`/api/asset-tree/${oven._id}/move`).send({ newParent: bakery._id });
    expect(back.status).toBe(200);
    expect((await fresh(mixer._id)).ancestors.map(String)).toEqual([plant._id, bakery._id, oven._id].map(String));
    expect((await admin.put(`/api/lines/${oven._id}`).send({ name: 'Oven 1', parentId: '507f1f77bcf86cd799439011' })).status).toBe(400);
  });

  test('only someone who can manage lines reads the form\'s choices', async () => {
    const viewer = await createAgentWithPermissions(app, ['VIEW_LINES'], { email: 'viewer@tree.test' });
    expect((await viewer.get('/api/lines/choices')).status).toBe(403);
  });
});

describe('retiring a line', () => {
  let line;
  let station;
  let open;

  beforeAll(async () => {
    line = await createLine(admin, 'Line Retire');
    station = await node('Sealer', 'production_machine', line);
    const report = await reportIssue(admin, line._id, { description: 'Product jam', stationId: station._id });
    expect(report.status).toBe(201);
    open = issueId(report);
  });

  test('is refused while an issue on it is not closed', async () => {
    const refused = await admin.post(`/api/lines/${line._id}/retire`);
    expect(refused.status).toBe(409);
    expect(JSON.stringify(refused.body)).toContain('RETIRE_HAS_OPEN_ISSUES');
    expect((await fresh(line._id)).switchedOffAt).toBeNull();
  });

  test('takes it off the board and out of the lists people pick from, with its stations, and keeps its history', async () => {
    await admin.put(`/api/lines/${line._id}/issues/${open}`).send({ status: 'in_progress' });
    const fixed = await admin.put(`/api/lines/${line._id}/issues/${open}`)
      .send({ status: 'resolved', resolution: { rootCause: options.rootCause, actionsTaken: [options.actionTaken], details: 'Cleared' } });
    expect(fixed.status).toBe(200);

    const retired = await admin.post(`/api/lines/${line._id}/retire`);
    expect(retired.status).toBe(200);
    expect(retired.body.data.switchedOffAt).toBeTruthy();
    expect(await onBoard()).not.toContain('Line Retire');
    expect((await listed()).map(l => l.name)).not.toContain('Line Retire');
    expect((await listed({ fields: 'basic' })).map(l => l.name)).not.toContain('Line Retire');
    // The setup page asks for the retired ones too
    expect((await listed({ retired: 'include' })).find(l => l.name === 'Line Retire').switchedOffAt).toBeTruthy();
    // Its station went with it, at the same moment
    expect(String((await fresh(station._id)).switchedOffAt)).toBe(String((await fresh(line._id)).switchedOffAt));
    expect((await admin.get('/api/asset-tree').query({ limit: 500 })).body.data.assets.map(a => a.name)).not.toContain('Sealer');
    expect((await admin.get('/api/asset-tree').query({ limit: 500, retired: 'include' })).body.data.assets.map(a => a.name)).toContain('Sealer');
    // Nothing new is reported on it
    const report = await reportIssue(admin, line._id, { description: 'Product jam' });
    expect(report.status).toBe(409);
    // What happened on it keeps its name: the line is still found by its id, and its issue names it
    expect((await Line.findById(line._id)).name).toBe('Line Retire');
    const history = (await admin.get(`/api/lines/${line._id}/issues`)).body.data;
    expect(JSON.stringify(history)).toContain('Product jam');
    // Doing it twice changes nothing
    expect((await admin.post(`/api/lines/${line._id}/retire`)).status).toBe(200);
  });

  test('a line with history is not deleted, whichever page asks; a station an issue names neither', async () => {
    const viaLines = await admin.delete(`/api/lines/${line._id}`);
    expect(viaLines.status).toBe(409);
    expect(viaLines.body.code || viaLines.body.error?.code).toBe('LINE_HAS_HISTORY');
    expect((await admin.delete(`/api/asset-tree/${line._id}`)).status).toBe(409);
    expect((await admin.delete(`/api/asset-tree/${station._id}`)).status).toBe(409);
    expect(await fresh(line._id)).not.toBeNull();
    // A line nothing was reported on is deleted as before
    const unused = await createLine(admin, 'Line Never Used');
    expect((await admin.delete(`/api/lines/${unused._id}`)).status).toBe(200);
  });

  test('bringing it back brings its stations back; a station retired on its own before stays retired', async () => {
    const back = await admin.post(`/api/lines/${line._id}/bring-back`);
    expect(back.status).toBe(200);
    expect(await onBoard()).toContain('Line Retire');
    expect((await fresh(station._id)).switchedOffAt).toBeNull();
    expect((await admin.get(`/api/lines/${line._id}/stations`)).body.data.stations.map(s => s.name)).toEqual(['Sealer']);

    // A station alone: it leaves the report form, and a report cannot name it
    const other = await node('Labeller', 'production_machine', line);
    expect((await admin.post(`/api/asset-tree/${other._id}/retire`)).status).toBe(200);
    expect((await admin.get(`/api/lines/${line._id}/stations`)).body.data.stations.map(s => s.name)).toEqual(['Sealer']);
    expect((await reportIssue(admin, line._id, { description: 'Product jam', stationId: other._id })).status).toBeGreaterThanOrEqual(400);
    // Then the line goes and comes back: the station that was retired on its own stays so
    expect((await admin.post(`/api/lines/${line._id}/retire`)).status).toBe(200);
    expect((await admin.post(`/api/lines/${line._id}/bring-back`)).status).toBe(200);
    expect((await fresh(other._id)).switchedOffAt).toBeTruthy();
    expect((await fresh(station._id)).switchedOffAt).toBeNull();
    // And it cannot come back on its own while the line above it is retired
    expect((await admin.post(`/api/lines/${line._id}/retire`)).status).toBe(200);
    const refused = await admin.post(`/api/asset-tree/${station._id}/bring-back`);
    expect(refused.status).toBe(409);
    expect(JSON.stringify(refused.body)).toContain('BRING_BACK_ABOVE_FIRST');
    expect((await admin.post(`/api/lines/${line._id}/bring-back`)).status).toBe(200);
  });

  test('an area retires with its lines, and is refused while one of them has something open', async () => {
    const area = await node('Stores', 'area');
    const inArea = await admin.post('/api/lines').send({ name: 'Line In Stores', parentId: area._id });
    const report = await reportIssue(admin, inArea.body.data._id, { description: 'Product jam' });
    expect((await admin.post(`/api/asset-tree/${area._id}/retire`)).status).toBe(409);
    await admin.put(`/api/lines/${inArea.body.data._id}/issues/${issueId(report)}`).send({ status: 'in_progress' });
    await admin.put(`/api/lines/${inArea.body.data._id}/issues/${issueId(report)}`)
      .send({ status: 'resolved', resolution: { rootCause: options.rootCause, actionsTaken: [options.actionTaken], details: 'Cleared' } });
    expect((await admin.post(`/api/asset-tree/${area._id}/retire`)).status).toBe(200);
    expect(await onBoard()).not.toContain('Line In Stores');
    // A retired area is not a place a line can be put
    expect((await choices()).places.map(p => p.name)).not.toContain('Stores');
    expect((await admin.post(`/api/asset-tree/${area._id}/bring-back`)).status).toBe(200);
    expect(await onBoard()).toContain('Line In Stores');
  });

  test('needs the right to manage lines, or the tree', async () => {
    const viewer = await createAgentWithPermissions(app, ['VIEW_LINES', 'VIEW_ASSET_TREE'], { email: 'viewer2@tree.test' });
    expect((await viewer.post(`/api/lines/${line._id}/retire`)).status).toBe(403);
    expect((await viewer.post(`/api/asset-tree/${line._id}/retire`)).status).toBe(403);
    expect((await viewer.post('/api/asset-tree/import').send({ rows: [{ name: 'X', type: 'Area' }] })).status).toBe(403);
  });
});

describe('the tree from a spreadsheet\'s rows', () => {
  const bring = (rows, check) => admin.post('/api/asset-tree/import').send({ rows, ...(check && { check: true }) });
  const file = [
    { line: 2, name: 'North Hall', type: 'Area', under: 'StaySolved Test Co.' },
    { line: 3, name: 'Press 1', type: 'Line', under: 'North Hall', order: '2' },
    { line: 4, name: 'Feeder', type: 'production_machine', under: 'North Hall > Press 1', description: 'Coil feeder' },
    { line: 5, name: 'Press 2', type: 'wrapper line', under: 'north hall' }
  ];

  test('a check says what each row would do and saves nothing', async () => {
    const before = await Asset.countDocuments({});
    const checked = await bring(file, true);
    expect(checked.status).toBe(200);
    expect(checked.body.data).toMatchObject({ add: 4, same: 0, refused: 0, added: 0 });
    expect(checked.body.data.rows.map(r => [r.line, r.action])).toEqual([[2, 'add'], [3, 'add'], [4, 'add'], [5, 'add']]);
    expect(await Asset.countDocuments({})).toBe(before);
  });

  test('bringing it in adds the nodes where the rows say, a line as a line; again, it adds nothing', async () => {
    const saved = await bring(file);
    expect(saved.status).toBe(200);
    expect(saved.body.data).toMatchObject({ add: 4, added: 4, refused: 0 });
    const press = await Line.findOne({ name: 'Press 1' }).lean();
    expect([press.role, press.order]).toEqual(['line', 2]);
    const hall = await Asset.findOne({ name: 'North Hall' }).lean();
    expect(String(press.parents[0])).toBe(String(hall._id));
    const feeder = await Asset.findOne({ name: 'Feeder' }).lean();
    expect([feeder.role, feeder.description, feeder.depth]).toEqual(['station', 'Coil feeder', 3]);
    expect((await Line.findOne({ name: 'Press 2' }).populate('assetType', 'key')).assetType.key).toBe('wrapper');
    expect(await onBoard()).toEqual(expect.arrayContaining(['Press 1', 'Press 2']));
    expect((await listed()).find(l => l.name === 'Press 1').area.name).toBe('North Hall');

    const again = await bring(file);
    expect(again.body.data).toMatchObject({ add: 0, same: 4, refused: 0, added: 0 });
  });

  test('a row that cannot come in says why, and the rows around it still come in', async () => {
    const rows = [
      { line: 2, name: '', type: 'Area' },
      { line: 3, name: 'No Type', type: '' },
      { line: 4, name: 'Odd', type: 'Spaceship' },
      { line: 5, name: 'Lost', type: 'Area', under: 'Nowhere' },
      { line: 6, name: 'Feeder 2', type: 'production_machine', under: 'Feeder' },
      { line: 7, name: 'Press 1', type: 'Line', under: 'Bakery' },
      { line: 8, name: 'Die 7', type: 'Tooling', under: 'Press 1' },
      { line: 9, name: 'Chiller 1', type: 'Chiller', under: 'Press 1' },
      { line: 10, name: 'Bad Key', type: 'Area', key: 'Not A Key!' },
      { line: 11, name: 'Bad Order', type: 'Area', order: 'first' },
      { line: 12, name: 'South Hall', type: 'Area', under: 'StaySolved Test Co.' },
      { line: 13, name: 'Under Lost', type: 'Line', under: 'Lost' }
    ];
    // Two stations called the same under different lines: "under" needs more of the path
    expect((await bring([{ line: 2, name: 'Feeder', type: 'production_machine', under: 'Press 2' }])).body.data.added).toBe(1);
    const checked = (await bring(rows, true)).body.data;
    expect(checked.rows.map(r => [r.line, r.action, r.reason || ''])).toEqual([
      [2, 'refused', 'NO_NAME'],
      [3, 'refused', 'NO_TYPE'],
      [4, 'refused', 'TYPE_NOT_FOUND'],
      [5, 'refused', 'UNDER_NOT_FOUND'],
      [6, 'refused', 'UNDER_NOT_CLEAR'],
      [7, 'refused', 'LINE_NAME_TAKEN'],
      [8, 'add', ''],
      [9, 'refused', 'NOT_ALLOWED_UNDER'],
      [10, 'refused', 'BAD_KEY'],
      [11, 'refused', 'BAD_ORDER'],
      [12, 'add', ''],
      [13, 'refused', 'UNDER_NOT_FOUND']
    ]);
    expect(checked.rows[2].values).toEqual({ type: 'Spaceship' });
    const saved = (await bring(rows)).body.data;
    expect(saved).toMatchObject({ added: 2, refused: 10 });
    expect(await Asset.findOne({ name: 'South Hall' })).not.toBeNull();
    // A tooling is a node of the tree like any other: brought in under a line, it is in
    // that line and fits it
    const die = await require('../models/Tooling').findOne({ name: 'Die 7' }).lean();
    const press = await Line.findOne({ name: 'Press 1' }).lean();
    expect([die.role, String(die.parents[0]), die.associatedLines.map(String)]).toEqual(['tooling', String(press._id), [String(press._id)]]);
    // With more of the path the row is clear
    const clear = (await bring([{ line: 2, name: 'Feeder 2', type: 'production_machine', under: 'Press 2 > Feeder' }])).body.data;
    expect(clear).toMatchObject({ added: 1, refused: 0 });
  });

  test('a file with no rows, too many rows or something that is not text is refused whole', async () => {
    expect((await bring([])).status).toBe(400);
    expect((await bring(Array.from({ length: 2001 }, (_, i) => ({ name: `A${i}`, type: 'Area' })), true)).status).toBe(400);
    expect((await bring([{ name: { $ne: null }, type: 'Area' }], true)).status).toBe(400);
  });
});
