// tests/assets.test.js
// Lines, tooling and products: create, link, rename, delete.

const { startTestApp, stopTestApp, createAdminAgent } = require('./helpers/testApp');
const { createLine, createTooling, createProduct } = require('./helpers/fixtures');

let agent;

beforeAll(async () => {
  const app = await startTestApp();
  agent = await createAdminAgent(app);
});

afterAll(stopTestApp);

describe('lines', () => {
  test('a machine can be created, listed and renamed', async () => {
    const line = await createLine(agent, 'Line A');
    expect(line).toBeDefined();

    const rename = await agent.put(`/api/lines/${line._id}`).send({ name: 'Line A1' });
    expect(rename.status).toBe(200);

    const list = await agent.get('/api/lines');
    expect(list.body.data.lines.map(m => m.name)).toContain('Line A1');
  });

  test('two machines cannot share a name', async () => {
    await createLine(agent, 'Line B');
    const res = await agent.post('/api/lines').send({ name: 'Line B' });
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(res.status).toBeLessThan(500);
  });
});

// A line is one record, and the plant's tree holds it (models/Line.js, models/Asset.js).
// It used to be two: a line and a twin of it in the tree, kept in step by a service.
describe('a line in the plant\'s tree', () => {
  const Asset = require('../models/Asset');
  const AssetType = require('../models/AssetType');
  const Line = require('../models/Line');
  const typeOf = async key => AssetType.findOne({ key }).lean();
  const node = (name, type, parent) => agent.post('/api/asset-tree').send({
    name, key: name.toLowerCase().replace(/[^a-z0-9]+/g, '_'), assetType: String(type._id), ...(parent && { parent: String(parent) })
  });

  test('adding a line makes one node of the tree, of the role "line", and nothing beside it', async () => {
    const before = await Asset.countDocuments({});
    const line = await createLine(agent, 'Line Tree');
    expect(await Asset.countDocuments({})).toBe(before + 1);

    const stored = await Asset.findById(line._id).populate('assetType', 'key role');
    expect(stored).toMatchObject({ name: 'Line Tree', role: 'line' });
    expect(stored.assetType).toMatchObject({ key: 'production_line', role: 'line' });
    // The tree's own model reads it as a line, with what a line starts with
    expect(stored.constructor.modelName).toBe('Line');
    // Line.find() reads lines only, and the tree's routes list the same record
    expect((await Line.find({}).lean()).every(l => l.role === 'line')).toBe(true);
    const tree = await agent.get('/api/asset-tree');
    expect(JSON.stringify(tree.body.data)).toContain(String(line._id));
  });

  test('a plant has its tree\'s types from its first line on, each with a role', async () => {
    const types = await AssetType.find({}).lean();
    expect(types.length).toBeGreaterThan(15);
    const role = key => types.find(t => t.key === key).role;
    expect([role('plant'), role('area'), role('production_line'), role('production_machine'), role('tooling'), role('chiller')])
      .toEqual(['plant', 'area', 'line', 'station', 'tooling', 'other']);
  });

  test('a station is a node under its line, and a line sits under an area', async () => {
    const area = (await node('Bakery', await typeOf('area'))).body.data;
    const made = await agent.post('/api/lines').send({ name: 'Line Areas', parentId: (area.asset || area)._id });
    expect(made.status).toBe(201);
    const line = await Line.findOne({ name: 'Line Areas' });
    expect(line.parents.map(String)).toEqual([String((area.asset || area)._id)]);
    expect(line.path).toBe('bakery.line_line_areas');

    const oven = await node('Oven Areas', await typeOf('production_machine'), line._id);
    expect([oven.status, JSON.stringify(oven.body).slice(0, 200)]).toEqual([201, expect.any(String)]);
    const stations = (await agent.get(`/api/lines/${line._id}/stations`)).body.data.stations;
    expect(stations.map(s => s.name)).toEqual(['Oven Areas']);
    // What is above a station: its line and the line's area
    const stored = await Asset.findOne({ name: 'Oven Areas' });
    expect(stored.ancestors.map(String)).toEqual([String((area.asset || area)._id), String(line._id)]);
    expect(stored.role).toBe('station');
  });

  test('a line made in the tree is a line like any other; two lines cannot share a name there either', async () => {
    const made = await node('Line From Tree', await typeOf('production_line'));
    expect(made.status).toBe(201);
    expect((await agent.get('/api/lines')).body.data.lines.map(m => m.name)).toContain('Line From Tree');
    expect((await agent.get('/api/dashboard/lines')).body.data.lines.map(m => m.name)).toContain('Line From Tree');
    expect((await node('Line From Tree', await typeOf('production_line'))).status).toBe(409);
  });

  test('a node cannot be given a type of another role, and a line\'s kind must be a kind of line', async () => {
    const line = await Line.findOne({ name: 'Line Tree' });
    line.assetType = (await typeOf('chiller'))._id;
    await expect(line.save()).rejects.toThrow(/cannot become/);
    const wrong = await agent.post('/api/lines').send({ name: 'Line Wrong Kind', typeId: String((await typeOf('chiller'))._id) });
    expect(wrong.status).toBe(400);
  });

  test('removing a line takes its stations out of the tree with it, and erases nothing', async () => {
    const line = await Line.findOne({ name: 'Line Areas' });
    expect((await agent.delete(`/api/lines/${line._id}`)).status).toBe(200);
    expect(await Asset.findOne({ name: 'Oven Areas' })).toBeNull();
    const kept = await Asset.findOne({ name: 'Oven Areas' }).setOptions({ withDeleted: true });
    const raw = await Asset.collection.findOne({ name: 'Oven Areas' });
    expect(raw.deletedAt).toBeInstanceOf(Date);
    expect(kept === null || kept.deletedAt).toBeTruthy();
  });
});

describe('tooling and products', () => {
  test('tooling links to machines and products link to tooling', async () => {
    const line = await createLine(agent, 'Line C');
    const tooling = await createTooling(agent, 'Die C1', [line._id]);
    expect(tooling.associatedLines.map(m => m._id || m)).toContain(line._id);

    const product = await createProduct(agent, 'Shortbread', [tooling._id]);
    expect(product.associatedToolings.map(t => t._id || t)).toContain(tooling._id);

    // The quality hold form reads tooling with its products for a line
    const res = await agent.get(`/api/lines/${line._id}/tooling-with-products`);
    expect(res.status).toBe(200);
    const listed = res.body.data.toolings.find(t => t._id === tooling._id);
    expect(listed.products.map(p => p.productName)).toEqual(['Shortbread']);
  });

  test('a product needs a name', async () => {
    const res = await agent.post('/api/products').send({ productName: '', associatedToolings: [] });
    expect(res.status).toBe(400);
  });

  test('tooling can be deleted', async () => {
    const line = await createLine(agent, 'Line D');
    const tooling = await createTooling(agent, 'Die D1', [line._id]);
    const del = await agent.delete(`/api/tooling/${tooling._id}`);
    expect(del.status).toBe(200);

    const list = await agent.get('/api/tooling');
    expect(list.body.data.toolings.find(t => t._id === tooling._id)).toBeUndefined();
  });
});
