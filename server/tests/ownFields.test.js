// tests/ownFields.test.js
// The plant's own fields on a record, first on a thing in the tree:
// a type holds the fields (services/fieldService.js checks them), and each thing of that
// type holds the answers. What is typed is checked against the field it answers.

const { startTestApp, stopTestApp, createAdminAgent } = require('./helpers/testApp');
const { expectStatus, createLine } = require('./helpers/fixtures');
const AssetType = require('../models/AssetType');
const Asset = require('../models/Asset');
const { seedAssetTypes } = require('../seeds/assetTypes');
const { factsOf, saidBy } = require('../services/fieldService');

let app;
let admin;
let type;
let line;
const data = res => res.body.data;
const fieldsOf = async () => (await AssetType.findById(type._id).lean()).fields;
const press = body => admin.post('/api/asset-tree').send({ name: 'Press', key: `press_${Date.now()}_${Math.round(Math.random() * 1e6)}`, assetType: type._id, ...body });

beforeAll(async () => {
  app = await startTestApp();
  admin = await createAdminAgent(app);
  line = await createLine(admin, 'Line 1');
  type = data(await expectStatus(await admin.post('/api/asset-types').send({
    name: 'Press', key: 'press_kind', category: 'production',
    fields: [
      { name: 'Tonnage', type: 'number', unit: 't', required: true },
      { name: 'Maker', type: 'choice', options: ['Arburg', 'Engel'] },
      { name: 'Has a robot', type: 'yes_no' },
      { name: 'Bought on', type: 'date' },
      { name: 'Feeds', type: 'thing' }
    ]
  }), 201));
});
afterAll(stopTestApp);

test('a type holds the plant\'s own fields, each with a key made from its name', async () => {
  expect(type.fields.map(field => [field.key, field.type])).toEqual([
    ['tonnage', 'number'], ['maker', 'choice'], ['has_a_robot', 'yes_no'], ['bought_on', 'date'], ['feeds', 'thing']
  ]);
  expect(type.fields[1].options).toMatchObject([{ key: 'arburg', name: 'Arburg' }, { key: 'engel', name: 'Engel' }]);
});

test('what a record\'s own fields may ask is facts about it: a reading or a photo is refused', async () => {
  for (const kind of ['reading', 'photo', 'pass_fail', 'score']) {
    await expectStatus(await admin.post('/api/asset-types').send({ name: 'No', key: `no_${kind}`, category: 'other', fields: [{ name: 'X', type: kind }] }), 400);
  }
});

test('a thing answers its type\'s fields, and each answer is checked against its field', async () => {
  const made = data(await expectStatus(await press({ answers: { tonnage: '250', maker: 'engel', has_a_robot: true, bought_on: '2021-03-04', feeds: String(line._id) } }), 201));
  expect(made.answers.map(answer => [answer.field, answer.value, answer.says])).toEqual([
    ['tonnage', 250, undefined], ['maker', 'engel', 'Engel'], ['has_a_robot', true, undefined], ['bought_on', '2021-03-04', undefined], ['feeds', String(line._id), 'Line 1']
  ]);
  expect(made.answers[0]).toMatchObject({ name: 'Tonnage', unit: 't', source: 'person' });
  expect(made.answers[0].by).toBeTruthy();

  await expectStatus(await press({ answers: { tonnage: 'heavy' } }), 400);
  await expectStatus(await press({ answers: { tonnage: 250, maker: 'Krauss' } }), 400);
  await expectStatus(await press({ answers: { tonnage: 250, bought_on: '04/03/2021' } }), 400);
  await expectStatus(await press({ answers: { tonnage: 250, feeds: String(type._id) } }), 400);
  await expectStatus(await press({ answers: { tonnage: 250, colour: 'blue' } }), 400);
  // A field the type marks as needed
  const refused = await expectStatus(await press({ answers: { maker: 'engel' } }), 400);
  expect(JSON.stringify(refused.body)).toContain('Tonnage is needed');
});

test('a thing made without the form (an import, a quick add) is not asked for them yet', async () => {
  const made = data(await expectStatus(await press({}), 201));
  expect(made.answers).toEqual([]);
  // A change that says nothing about the fields leaves them alone
  await expectStatus(await admin.put(`/api/asset-tree/${made._id}`).send({ name: 'Press 9' }), 200);
  // The form does ask
  await expectStatus(await admin.put(`/api/asset-tree/${made._id}`).send({ answers: {} }), 400);
});

test('changing an answer keeps the others as they were given; an empty one is taken away', async () => {
  const made = data(await expectStatus(await press({ answers: { tonnage: 250, maker: 'engel' } }), 201));
  const before = made.answers.find(answer => answer.field === 'maker');
  const after = data(await expectStatus(await admin.put(`/api/asset-tree/${made._id}`).send({ answers: { tonnage: 300, maker: 'engel', has_a_robot: '' } }), 200));
  expect(after.answers.find(answer => answer.field === 'tonnage').value).toBe(300);
  expect(after.answers.find(answer => answer.field === 'maker').at).toBe(before.at);
  const cleared = data(await expectStatus(await admin.put(`/api/asset-tree/${made._id}`).send({ answers: { tonnage: 300, maker: '' } }), 200));
  expect(cleared.answers.map(answer => answer.field)).toEqual(['tonnage']);
});

test('a field keeps its kind, and one taken off the list is retired with its answers kept', async () => {
  const made = data(await expectStatus(await press({ answers: { tonnage: 250, maker: 'arburg', bought_on: '2020-01-02' } }), 201));
  const now = await fieldsOf();
  await expectStatus(await admin.put(`/api/asset-types/${type._id}`).send({ fields: now.map(field => (field.key === 'tonnage' ? { ...field, type: 'text' } : field)) }), 400);

  // "Bought on" goes; "Maker" is renamed and loses Arburg as an option to pick
  const sent = now.filter(field => field.key !== 'bought_on').map(field => (field.key === 'maker'
    ? { ...field, name: 'Made by', options: field.options.map(option => (option.key === 'arburg' ? { ...option, retired: true } : option)) }
    : field));
  const changed = data(await expectStatus(await admin.put(`/api/asset-types/${type._id}`).send({ fields: sent }), 200));
  expect(changed.fields.find(field => field.key === 'bought_on')).toMatchObject({ retired: true });

  // The thing still says what it was asked then
  const kept = await Asset.findById(made._id).lean();
  expect(saidBy(kept.answers)).toEqual({ Tonnage: '250 t', Maker: 'Arburg', 'Bought on': '2020-01-02' });
  // Saving its form again keeps the retired option it already had, and the retired field's answer
  const saved = data(await expectStatus(await admin.put(`/api/asset-tree/${made._id}`).send({ answers: { tonnage: 250, maker: 'arburg' } }), 200));
  expect(saved.answers.map(answer => answer.field).sort()).toEqual(['bought_on', 'maker', 'tonnage']);
  // A retired option is not picked anew, and a retired field is not answered
  await expectStatus(await press({ answers: { tonnage: 100, maker: 'arburg' } }), 400);
  await expectStatus(await press({ answers: { tonnage: 100, bought_on: '2022-02-02' } }), 400);
});

test('a rule reads a choice by its words; Merlin reads every answer in words', async () => {
  const made = data(await expectStatus(await press({ answers: { tonnage: 80, maker: 'engel', has_a_robot: false } }), 201));
  const kept = await Asset.findById(made._id).lean();
  expect(factsOf(kept.answers)).toEqual({ tonnage: 80, maker: 'Engel', has_a_robot: false });
  expect(saidBy(kept.answers)).toEqual({ Tonnage: '80 t', 'Made by': 'Engel', 'Has a robot': 'no' });
});

test('the types the app comes with hold their fields in the same shape, and a new seed leaves the plant\'s own alone', async () => {
  const robot = await AssetType.findOne({ key: 'robot' });
  expect(robot.fields.length).toBeGreaterThan(3);
  expect(robot.fields.every(field => field.key && field.name && !field.retired)).toBe(true);
  expect(robot.fields.find(field => field.key === 'manufacturer')).toMatchObject({ type: 'choice' });

  const mine = robot.toObject().fields.filter(field => field.key !== 'manufacturer').map(field => (field.key === 'model' ? { ...field, name: 'Model number' } : field));
  await expectStatus(await admin.put(`/api/asset-types/${robot._id}`).send({ fields: [...mine, { name: 'Gripper', type: 'text' }] }), 200);
  await seedAssetTypes(robot.createdBy);
  const after = (await AssetType.findOne({ key: 'robot' }).lean()).fields;
  expect(after.find(field => field.key === 'model').name).toBe('Model number');
  expect(after.find(field => field.key === 'gripper')).toMatchObject({ retired: false });
  // The plant retired "manufacturer": it has that key, so the seed does not bring it back
  expect(after.find(field => field.key === 'manufacturer')).toMatchObject({ retired: true });
});
