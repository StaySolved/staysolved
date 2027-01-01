// tests/setupSheets.test.js
// Settings as one system: a kind of line holds the settings and
// says what a setup sheet is for; a sheet is the standard; a value changed at the line is a
// deviation until it is set back, its run ends, or it is made the standard; every change
// is in the sheet's history (services/setupSheetService.js).

const { startTestApp, stopTestApp, createAdminAgent, createAgentWithPermissions, starter } = require('./helpers/testApp');
const { expectStatus, createLine, createTooling, createProduct } = require('./helpers/fixtures');
const AssetType = require('../models/AssetType');
const Tooling = require('../models/Tooling');
const setupSheetService = require('../services/setupSheetService');
const treeService = require('../services/treeService');

let app;
let admin;
let technician;
let operator;
let kind;
let line;
let other;
let dieA;
let dieB;
let dieC;
let cookie;
const data = res => res.body.data;
const sheetOf = async (which = line, query = '') => data(await expectStatus(await admin.get(`/api/lines/${which._id}/setup-sheet${query}`), 200));
const setting = (sheet, key) => sheet.settings.find(one => one.key === key);
const standard = (which, body) => admin.put(`/api/lines/${which._id}/setup-sheet/standard`).send(body);
const change = (agent, body, which = line) => agent.post(`/api/lines/${which._id}/setup-sheet/deviations`).send(body);
// A tooling goes into a line (what a completed changeover does)
const putIn = async (which, die) => treeService.installTooling(await Tooling.findById(die._id), which._id, kind.createdBy);

beforeAll(async () => {
  app = await startTestApp();
  admin = await createAdminAgent(app);
  line = await createLine(admin, 'Oven 1');
  other = await createLine(admin, 'Oven 2');
  dieA = await createTooling(admin, 'Die A', [line._id, other._id]);
  dieB = await createTooling(admin, 'Die B', [line._id]);
  dieC = await createTooling(admin, 'Die C', [other._id]);
  cookie = await createProduct(admin, 'Cookie', [], [line._id]);
  technician = await createAgentWithPermissions(app, starter('technician'), { email: 'sheet-tech@test.local', roleKey: 'sheet_technician' });
  operator = await createAgentWithPermissions(app, starter('operator'), { email: 'sheet-op@test.local', roleKey: 'sheet_operator' });
  kind = await AssetType.findOne({ role: 'line' }).lean();
});
afterAll(stopTestApp);

test('a kind of line holds the settings, each a field with its unit, limits and heading', async () => {
  const kinds = data(await expectStatus(await admin.get('/api/setup-sheets/kinds'), 200));
  expect(kinds.kinds.find(one => String(one._id) === String(kind._id))).toMatchObject({ lines: 2, settings: [], sheetBy: { tooling: false, product: false } });
  expect(kinds.types).toEqual(['number', 'reading', 'choice', 'yes_no', 'text']);

  const saved = data(await expectStatus(await admin.put(`/api/setup-sheets/kinds/${kind._id}`).send({
    settings: [
      { name: 'Oven temperature', type: 'reading', unit: '°F', min: 300, max: 450, group: 'Baking' },
      { name: 'Bake time', type: 'number', unit: 'min', group: 'Baking' },
      { name: 'Guard', type: 'choice', options: ['Wide', 'Narrow'] }
    ]
  }), 200)).kind;
  expect(saved.settings.map(field => [field.key, field.type, field.unit, field.group])).toEqual([
    ['oven_temperature', 'reading', '°F', 'Baking'], ['bake_time', 'number', 'min', 'Baking'], ['guard', 'choice', undefined, undefined]
  ]);
  // A photo is no setting; only the people who keep the standard change the list
  await expectStatus(await admin.put(`/api/setup-sheets/kinds/${kind._id}`).send({ settings: [{ name: 'Picture', type: 'photo' }] }), 400);
  await expectStatus(await technician.put(`/api/setup-sheets/kinds/${kind._id}`).send({ settings: [] }), 403);
  // A kind that is not a line's has no settings
  const station = await AssetType.findOne({ role: 'station' }).lean();
  await expectStatus(await admin.put(`/api/setup-sheets/kinds/${station._id}`).send({ settings: [] }), 404);
});

test('a line with nothing said yet shows its settings with no values, and the list of lines says it has settings', async () => {
  const sheet = await sheetOf();
  expect(sheet.sheetId).toBeNull();
  expect(sheet.for).toEqual({ tooling: null, product: null, isNow: true });
  expect(sheet.settings.map(one => [one.name, one.now])).toEqual([['Oven temperature', null], ['Bake time', null], ['Guard', null]]);
  const lines = data(await expectStatus(await admin.get('/api/lines'), 200)).lines;
  expect(lines.find(one => one.name === 'Oven 1').hasSettings).toBe(true);
});

test('the standard is set a value at a time, checked against each setting, and a change says why', async () => {
  const first = data(await expectStatus(await standard(line, { answers: { oven_temperature: 375, guard: 'wide' } }), 200));
  expect(setting(first, 'oven_temperature')).toMatchObject({ now: '375 °F', deviation: null });
  expect(setting(first, 'guard').now).toBe('Wide');
  expect(setting(first, 'bake_time').now).toBeNull();

  const outside = await expectStatus(await standard(line, { answers: { oven_temperature: 500 }, reason: 'Hotter' }), 400);
  expect(JSON.stringify(outside.body)).toContain('Oven temperature: 500 °F is outside its limits (at least 300 and at most 450)');
  await expectStatus(await standard(line, { answers: { oven_temperature: 'hot' }, reason: 'x' }), 400);
  await expectStatus(await standard(line, { answers: { guard: 'huge' }, reason: 'x' }), 400);
  await expectStatus(await standard(line, { answers: { zone: 1 }, reason: 'x' }), 400);
  // A sheet that has values is changed with a reason
  await expectStatus(await standard(line, { answers: { bake_time: 11 } }), 400);
  const second = data(await expectStatus(await standard(line, { answers: { bake_time: 11 }, reason: 'From the recipe card' }), 200));
  expect(second.settings.map(one => one.now)).toEqual(['375 °F', '11 min', 'Wide']);
  // The people who change a value at the line do not change the standard
  await expectStatus(await technician.put(`/api/lines/${line._id}/setup-sheet/standard`).send({ answers: { bake_time: 12 }, reason: 'x' }), 403);
});

test('a value changed at the line is a deviation beside the standard, with who and why', async () => {
  await expectStatus(await change(technician, { field: 'oven_temperature', value: 390 }), 400);
  await expectStatus(await change(operator, { field: 'oven_temperature', value: 390, reason: 'Pale cookies' }), 403);
  await expectStatus(await change(technician, { field: 'oven_temperature', value: 600, reason: 'Pale cookies' }), 400);
  await expectStatus(await change(technician, { field: 'no_such', value: 1, reason: 'x' }), 400);

  const changed = data(await expectStatus(await change(technician, { field: 'oven_temperature', value: 390, reason: 'Pale cookies' }), 200));
  const temp = setting(changed, 'oven_temperature');
  expect(temp.now).toBe('390 °F');
  expect(temp.standard.value).toBe(375);
  expect(temp.deviation).toMatchObject({ value: 390, standard: 375, reason: 'Pale cookies', by: { name: expect.any(String) } });
  // An operator sees it
  const seen = data(await expectStatus(await operator.get(`/api/lines/${line._id}/setup-sheet`), 200));
  expect(setting(seen, 'oven_temperature').now).toBe('390 °F');
});

test('it is set back, or made the standard by someone who keeps the standard', async () => {
  const back = data(await expectStatus(await technician.delete(`/api/lines/${line._id}/setup-sheet/deviations/oven_temperature`), 200));
  expect(setting(back, 'oven_temperature')).toMatchObject({ now: '375 °F', deviation: null });
  await expectStatus(await technician.delete(`/api/lines/${line._id}/setup-sheet/deviations/oven_temperature`), 409);

  await expectStatus(await change(technician, { field: 'oven_temperature', value: 385, reason: 'New flour' }), 200);
  await expectStatus(await technician.post(`/api/lines/${line._id}/setup-sheet/deviations/oven_temperature/make-standard`), 403);
  const made = data(await expectStatus(await admin.post(`/api/lines/${line._id}/setup-sheet/deviations/oven_temperature/make-standard`), 200));
  expect(setting(made, 'oven_temperature')).toMatchObject({ now: '385 °F', deviation: null });
  expect(setting(made, 'oven_temperature').standard.value).toBe(385);
  // Set at the line to what the standard says: nothing is left changed
  await expectStatus(await change(technician, { field: 'bake_time', value: 12, reason: 'Thicker dough' }), 200);
  const same = data(await expectStatus(await change(technician, { field: 'bake_time', value: 11, reason: 'Back to normal' }), 200));
  expect(setting(same, 'bake_time').deviation).toBeNull();
});

test('every change is in the sheet\'s history, and on the line\'s timeline', async () => {
  const sheet = await sheetOf();
  const changes = data(await expectStatus(await admin.get(`/api/setup-sheets/${sheet.sheetId}/history`), 200)).changes;
  expect(changes.map(one => [one.what, one.name, one.from, one.to]).reverse()).toEqual([
    ['standard', 'Oven temperature', null, '375 °F'],
    ['standard', 'Guard', null, 'Wide'],
    ['standard', 'Bake time', null, '11 min'],
    ['deviation', 'Oven temperature', '375 °F', '390 °F'],
    ['set_back', 'Oven temperature', '390 °F', '375 °F'],
    ['deviation', 'Oven temperature', '375 °F', '385 °F'],
    ['made_standard', 'Oven temperature', '375 °F', '385 °F'],
    ['deviation', 'Bake time', '11 min', '12 min'],
    ['set_back', 'Bake time', '12 min', '11 min']
  ]);
  expect(changes.find(one => one.what === 'made_standard')).toMatchObject({ reason: 'New flour', by: { name: expect.any(String) } });

  // (the timeline takes the plant's own days; a UTC timestamp names tomorrow once it is past midnight UTC)
  const today = require('../config/timezone.config').plantToday();
  const timeline = await expectStatus(await admin.get(`/api/timeline?lineId=${line._id}&startDate=${today}&endDate=${today}&types=parameters`), 200);
  const events = data(timeline).events || [];
  expect(events.length).toBe(9);
  expect(events[0]).toMatchObject({ eventType: 'parameter_changed', metadata: { parameterName: 'Bake time', what: 'set_back' } });
});

test('a kind that keeps a sheet per tooling: the line is on the sheet of the tooling in it', async () => {
  await expectStatus(await admin.put(`/api/setup-sheets/kinds/${kind._id}`).send({ sheetBy: { tooling: true } }), 200);
  // The line holds no tooling yet: it is still on the sheet of the line alone
  expect((await sheetOf()).settings[0].now).toBe('385 °F');

  await putIn(line, dieA);
  const withA = await sheetOf();
  expect(withA.for).toMatchObject({ tooling: { name: 'Die A' }, isNow: true });
  expect(withA.sheetId).toBeNull();
  expect(withA.settings.map(one => one.now)).toEqual([null, null, null]);
  // The line's other sheets are offered, to open or to copy from
  expect(withA.others.map(one => [one.line.name, one.ownLine, one.tooling, one.values])).toEqual([['Oven 1', true, null, 3]]);

  await expectStatus(await standard(line, { answers: { oven_temperature: 350 } }), 200);
  // Another tooling's sheet can be written before that tooling is in the line
  const forB = data(await expectStatus(await standard(line, { tooling: dieB._id, answers: { oven_temperature: 400 } }), 200));
  expect(forB.for).toMatchObject({ tooling: { name: 'Die B' }, isNow: false });
  expect((await sheetOf()).settings[0].now).toBe('350 °F');
  expect((await sheetOf(line, `?tooling=${dieB._id}`)).settings[0].now).toBe('400 °F');

  // A value changed at the line is changed on the sheet the line is on
  await expectStatus(await change(technician, { field: 'oven_temperature', value: 355, reason: 'Humid day' }), 200);
  expect(setting(await sheetOf(), 'oven_temperature').now).toBe('355 °F');
  expect(setting(await sheetOf(line, `?tooling=${dieB._id}`), 'oven_temperature').deviation).toBeNull();
});

test('a deviation made on a run stands until that run ends', async () => {
  await expectStatus(await technician.delete(`/api/lines/${line._id}/setup-sheet/deviations/oven_temperature`), 200);
  const run = data(await expectStatus(await admin.post('/api/runs').send({ lineId: line._id, productIds: [cookie._id] }), 201));
  await expectStatus(await change(technician, { field: 'oven_temperature', value: 360, reason: 'This lot only' }), 200);
  expect(setting(await sheetOf(), 'oven_temperature').now).toBe('360 °F');
  await expectStatus(await admin.post(`/api/runs/${run._id}/end`).send({}), 200);
  expect(setting(await sheetOf(), 'oven_temperature')).toMatchObject({ now: '350 °F', deviation: null });
});

test('one sheet\'s values are copied to another of the same kind of line; what the other does not say stays', async () => {
  const source = await sheetOf(line, `?tooling=${dieB._id}`);
  await putIn(other, dieC);
  await expectStatus(await standard(other, { answers: { bake_time: 9 } }), 200);
  const copied = data(await expectStatus(await admin.post(`/api/lines/${other._id}/setup-sheet/copy`).send({ from: source.sheetId }), 200));
  expect(copied.settings.map(one => one.now)).toEqual(['400 °F', '9 min', null]);
  const changes = data(await expectStatus(await admin.get(`/api/setup-sheets/${copied.sheetId}/history`), 200)).changes;
  expect(changes[0]).toMatchObject({ what: 'copied', name: 'Oven temperature', to: '400 °F' });
  await expectStatus(await admin.post(`/api/lines/${other._id}/setup-sheet/copy`).send({ from: copied.sheetId }), 400);
  await expectStatus(await technician.post(`/api/lines/${other._id}/setup-sheet/copy`).send({ from: source.sheetId }), 403);
});

test('Merlin and the connector read the settings as they stand, in words', async () => {
  await expectStatus(await change(technician, { field: 'guard', value: 'narrow', reason: 'Small pieces' }), 200);
  const said = await setupSheetService.said(line._id, { withHistory: true });
  expect(said).toMatchObject({ line: 'Oven 1', sheetFor: 'tooling Die A', count: 3, groups: ['Baking'] });
  expect(said.parameters.find(one => one.name === 'Guard')).toMatchObject({ value: 'Narrow', standard: null, changedAtTheLine: { reason: 'Small pieces' } });
  expect(said.parameters.find(one => one.name === 'Oven temperature')).toMatchObject({ value: '350 °F', standard: '350 °F', min: 300, max: 450, group: 'Baking' });
  expect((await setupSheetService.said(line._id, { name: 'temp' })).count).toBe(1);
  const sheets = await setupSheetService.sheetsSaid({ lineIds: [line._id] });
  expect(sheets.map(sheet => sheet.sheetFor).sort()).toEqual(['the line alone', 'tooling Die A', 'tooling Die B']);
});

test('a setting taken off the list is retired: its values stay on the sheets and are no longer shown', async () => {
  const now = (await AssetType.findById(kind._id).lean()).settings;
  await expectStatus(await admin.put(`/api/setup-sheets/kinds/${kind._id}`).send({ settings: now.filter(field => field.key !== 'guard') }), 200);
  expect((await sheetOf()).settings.map(one => one.key)).toEqual(['oven_temperature', 'bake_time']);
  await expectStatus(await change(technician, { field: 'guard', value: 'wide', reason: 'x' }), 400);
});
