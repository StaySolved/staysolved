// tests/starterSets.test.js
// The five starter sets (server/starters): each is a configuration file of this app, brought
// into a blank install through the configuration file's own compare and bring-in, and it
// leaves the plant with its words in two languages, a first list of problems, root causes
// and actions taken, its kinds of changeover, the checklist a changeover asks for (each step
// with what it waits for) and a start-of-shift check.

const mongoose = require('mongoose');
const { startTestApp, stopTestApp, createAdminAgent, createAgentWithPermissions, starter } = require('./helpers/testApp');
const { expectStatus } = require('./helpers/fixtures');
const starters = require('../starters');

let app;
let admin;
const data = res => res.body.data;
const sign = { signature_password: 'Test-Pass-123!' };

// A blank install again: everything but the people, their roles and the permission list
async function blankAgain() {
  for (const collection of await mongoose.connection.db.collections()) {
    if (!['users', 'roles', 'permissions'].includes(collection.collectionName)) await collection.deleteMany({});
  }
  require('../services/plantSettingsService').clearCache();
}

beforeAll(async () => {
  app = await startTestApp();
  admin = await createAdminAgent(app);
});
afterAll(stopTestApp);

test('five sets are offered, each with its name and what it is for in two languages, only to whoever may bring a file in', async () => {
  const listed = data(await expectStatus(await admin.get('/api/config-file/starters'), 200)).starters;
  expect(listed.map(set => set.key)).toEqual(['tooling_lines', 'assembly_cells', 'filling_packaging', 'batch_kitchens', 'machine_shops']);
  listed.forEach(set => expect([set.name, set.names.es, set.says, set.saysNames.es].every(Boolean)).toBe(true));
  await expectStatus(await admin.get('/api/config-file/starters/no_such_set'), 404);
  const operator = await createAgentWithPermissions(app, starter('operator'), { email: 'starter-op@test.local', roleKey: 'starter_operator' });
  await expectStatus(await operator.get('/api/config-file/starters'), 403);
  await expectStatus(await operator.get('/api/config-file/starters/tooling_lines'), 403);
});

describe.each(starters.KEYS)('the set %s, brought into a blank install', (key) => {
  let set;
  beforeAll(async () => {
    await blankAgain();
    set = data(await expectStatus(await admin.get(`/api/config-file/starters/${key}`), 200));
  });

  test('compared first: it adds and changes nothing yet, and only adds to what the plant has', async () => {
    const compared = data(await expectStatus(await admin.post('/api/config-file/compare').send({ file: set }), 200));
    const part = name => compared.parts.find(one => one.key === name);
    expect(part('problems').adds).toEqual(set.problems.map(problem => problem.name).sort((a, b) => a.localeCompare(b)).length ? expect.arrayContaining(set.problems.map(problem => problem.name)) : []);
    expect(part('checks').adds).toHaveLength(2);
    expect(await mongoose.model('Problem').countDocuments({})).toBe(0);
  });

  test('brought in by replacing: the words, the problems, the lists, the kinds of changeover and both checks', async () => {
    const result = data(await expectStatus(await admin.post('/api/config-file/apply').send({ file: set, mode: 'replace', ...sign }), 200));
    expect(result.skipped).toEqual([]);
    const settings = data(await expectStatus(await admin.get('/api/plant-settings'), 200)).settings;
    expect(settings.terminology.line).toEqual(set.settings.terminology.line);
    expect(settings.terminology.product).toEqual(set.settings.terminology.product);
    expect(settings.terminologyNames.es.line).toEqual(set.settings.terminologyNames.es.line);

    const problems = await mongoose.model('Problem').find({}).lean();
    expect(problems.map(problem => problem.problemName).sort()).toEqual(set.problems.map(problem => problem.name).sort());
    expect(problems.filter(problem => problem.isQualityRelated).length).toBe(set.problems.filter(problem => problem.quality).length);
    expect(problems.every(problem => problem.names && Object.keys(Object.fromEntries(Object.entries(problem.names))).includes('es'))).toBe(true);

    for (const list of set.lists) {
      const here = (await mongoose.model('ListEntry').find({ list: list.key }).lean()).map(entry => entry.key);
      list.entries.forEach(entry => expect([list.key, here]).toEqual([list.key, expect.arrayContaining([entry.key])]));
    }

    const kinds = await mongoose.model('ChangeoverKind').find({}).lean();
    set.changeoverKinds.forEach(kind => expect(kinds.find(one => one.name === kind.name)).toMatchObject({ kind: kind.kind }));

    const plans = await mongoose.model('CheckPlan').find({}).lean();
    const changeover = plans.find(plan => plan.kind === 'changeover');
    expect(changeover.when.event).toBe('changeover');
    const sent = set.checks.find(check => check.kind === 'changeover');
    const nameOf = stepKey => changeover.fields.find(field => field.key === stepKey)?.name;
    const sentName = stepKey => sent.fields.find(field => field.key === stepKey)?.name;
    expect(changeover.fields.map(field => [field.name, field.minutes, (field.after || []).map(nameOf)]))
      .toEqual(sent.fields.map(field => [field.name, field.minutes, (field.after || []).map(sentName)]));
    const shiftCheck = plans.find(plan => plan.kind === 'start_of_shift');
    expect(shiftCheck).toMatchObject({ name: 'Start-of-shift check', when: { every: 'shift', whileRunning: true }, onFail: 'action' });
  });

  test('brought in again, nothing new is added and nothing the plant changed is lost', async () => {
    await mongoose.model('Problem').create({ problemName: 'Our own problem', addedBy: new mongoose.Types.ObjectId() });
    const result = data(await expectStatus(await admin.post('/api/config-file/apply').send({ file: set, mode: 'add', ...sign }), 200));
    expect(result.done.filter(part => part.added).map(part => part.part)).toEqual([]);
    expect(await mongoose.model('Problem').countDocuments({ problemName: 'Our own problem' })).toBe(1);
  });
});
