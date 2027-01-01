// tests/productImport.test.js
// Products from a spreadsheet: each row is checked and
// answered by itself, added, already there, or refused with a reason, the way the plant's
// tree answers a file. With check: true nothing is saved.

const { startTestApp, stopTestApp, createAdminAgent, createAgentWithPermissions } = require('./helpers/testApp');
const { createLine, createTooling, createProduct } = require('./helpers/fixtures');

const Product = require('../models/Product');

let app;
let admin;
let line;

const send = (rows, check, agent = admin) => agent.post('/api/products/import').send({ rows, ...(check && { check: true }) });
const answers = res => res.body.data.rows.map(row => [row.line, row.name, row.action, row.reason || '']);

beforeAll(async () => {
  app = await startTestApp();
  admin = await createAdminAgent(app);
  line = await createLine(admin, 'Line File');
  await createLine(admin, 'Line Two');
  await createTooling(admin, 'Die File', [line._id]);
  await createProduct(admin, 'Oat Cookie', [], [line._id]);
  await admin.post('/api/products/families').send({ name: 'Cookies' });
});

afterAll(stopTestApp);

const rows = [
  { name: 'Wafer', revision: 'B', family: 'cookies', stage: 'Being introduced', lines: 'Line File; line two', toolings: 'Die File' },
  { name: 'oat cookie' },
  { name: '' },
  { name: 'Brownie', family: 'Cakes' },
  { name: 'Blondie', stage: 'Approved' },
  { name: 'Biscotti', lines: 'Line File; Line Nine' },
  { name: 'Macaron', toolings: 'Die Nine' },
  { name: 'W'.repeat(51) },
  { name: 'Wafer' },
  { name: 'Plain' }
];

describe('products from a file', () => {
  test('checked first: every row is answered, and nothing is saved', async () => {
    const before = await Product.countDocuments({});
    const res = await send(rows, true);
    expect(res.status).toBe(200);
    expect(answers(res)).toEqual([
      [2, 'Wafer', 'add', ''],
      [3, 'oat cookie', 'same', ''],
      [4, '', 'refused', 'NO_NAME'],
      [5, 'Brownie', 'refused', 'FAMILY_NOT_FOUND'],
      [6, 'Blondie', 'refused', 'STAGE_NOT_FOUND'],
      [7, 'Biscotti', 'refused', 'LINE_NOT_FOUND'],
      [8, 'Macaron', 'refused', 'TOOLING_NOT_FOUND'],
      [9, 'W'.repeat(51), 'refused', 'NAME_TOO_LONG'],
      // The same name a second time in the file is already there
      [10, 'Wafer', 'same', ''],
      [11, 'Plain', 'add', '']
    ]);
    expect(res.body.data).toMatchObject({ add: 2, same: 2, refused: 6, added: 0 });
    // A refusal says what it could not find
    expect(res.body.data.rows[5].values).toEqual({ line: 'Line Nine' });
    expect(await Product.countDocuments({})).toBe(before);
  });

  test('brought in: the rows that can come in are saved with what they name', async () => {
    const res = await send(rows);
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ add: 2, same: 2, refused: 6, added: 2 });
    const wafer = await Product.findOne({ productName: 'Wafer' }).populate('family', 'name').populate('stage', 'name kind')
      .populate('associatedLines', 'name').populate('associatedToolings', 'name').lean();
    expect(wafer).toMatchObject({ revision: 'B', family: { name: 'Cookies' }, stage: { name: 'Being introduced', kind: 'introducing' } });
    expect(wafer.associatedLines.map(one => one.name).sort()).toEqual(['Line File', 'Line Two']);
    expect(wafer.associatedToolings.map(one => one.name)).toEqual(['Die File']);
    expect(await Product.countDocuments({ productName: 'Plain' })).toBe(1);
    // The same file again adds nothing
    expect((await send(rows)).body.data).toMatchObject({ add: 0, same: 4, added: 0 });
    // The products page lists them
    const listed = (await admin.get('/api/products')).body.data.products.map(product => product.productName);
    expect(listed).toEqual(expect.arrayContaining(['Wafer', 'Plain', 'Oat Cookie']));
  });

  test('a retired product still has its name; a retired line is not one a product can go on', async () => {
    const plain = await Product.findOne({ productName: 'Plain' }).lean();
    await admin.post(`/api/products/${plain._id}/retire`);
    const gone = await createLine(admin, 'Line Gone');
    await admin.post(`/api/lines/${gone._id}/retire`);
    const res = await send([{ name: 'plain' }, { name: 'Shortbread', lines: 'Line Gone' }], true);
    expect(answers(res)).toEqual([[2, 'plain', 'same', ''], [3, 'Shortbread', 'refused', 'LINE_NOT_FOUND']]);
  });

  test('it is for whoever manages products, and takes rows of text only', async () => {
    const viewer = await createAgentWithPermissions(app, ['VIEW_PRODUCTS'], { email: 'viewer@file.test' });
    expect((await send([{ name: 'Tart' }], true, viewer)).status).toBe(403);
    expect((await send([], true)).status).toBe(400);
    expect((await send([{ name: { $ne: null } }], true)).status).toBe(400);
    expect((await admin.post('/api/products/import').send({ rows: 'Tart' })).status).toBe(400);
  });
});
