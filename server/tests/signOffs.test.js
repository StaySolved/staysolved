// tests/signOffs.test.js
// Who is signed off on what (services/signOffService.js): given on a line or a skill by
// whoever may, once, with a last day where it lapses; taken back with why and kept on record;
// "who can run what" lists each line and skill with who is signed off and who is on shift now.

const { startTestApp, stopTestApp, createAdminAgent, createAgentWithPermissions, starter } = require('./helpers/testApp');
const { expectStatus, createLine } = require('./helpers/fixtures');

let app;
let admin;
let operator;
let line;
let ana;
const data = res => res.body.data;

beforeAll(async () => {
  app = await startTestApp();
  admin = await createAdminAgent(app);
  await expectStatus(await admin.put('/api/plant-settings/modules').send({ modules: { training: true } }), 200);
  operator = await createAgentWithPermissions(app, starter('operator'), { email: 'signoff-op@test.local', roleKey: 'signoff_operator' });
  line = await createLine(admin, 'Wrapper Line');
  ana = await require('../models/User').findOne({ email: 'signoff-op@test.local' }).lean();
});
afterAll(stopTestApp);

test('a person is signed off on a line and on a skill, once, by whoever may', async () => {
  const forklift = data(await expectStatus(await admin.post('/api/lists/skills/entries').send({ name: 'Forklift' }), 201));
  const give = (who, sent) => who.post('/api/sign-offs').send({ person: String(ana._id), ...sent });
  await expectStatus(await give(operator, { kind: 'line', item: String(line._id) }), 403);
  await expectStatus(await give(admin, { kind: 'line', item: '000000000000000000000001' }), 400);
  await expectStatus(await give(admin, { kind: 'skill', key: 'juggling' }), 400);
  await expectStatus(await give(admin, { kind: 'line', item: String(line._id), until: '2020-01-01' }), 400);
  const onLine = data(await expectStatus(await give(admin, { kind: 'line', item: String(line._id) }), 201));
  expect(onLine).toMatchObject({ on: { kind: 'line', name: 'Wrapper Line' }, by: { name: expect.any(String) }, until: null });
  await expectStatus(await give(admin, { kind: 'line', item: String(line._id) }), 409);
  await expectStatus(await give(admin, { kind: 'skill', key: forklift.key, until: '2099-12-31' }), 201);
});

test('who can run what: each line and skill with who is signed off, and where nobody on shift is', async () => {
  await expectStatus(await operator.get('/api/sign-offs/cover'), 403);
  const said = data(await expectStatus(await admin.get('/api/sign-offs/cover'), 200));
  const wrapper = said.rows.find(row => row.kind === 'line' && row.name === 'Wrapper Line');
  expect(wrapper.people.map(person => person.name)).toEqual([ana.name]);
  expect(typeof wrapper.coveredNow).toBe('boolean');
  expect(said.rows.find(row => row.kind === 'skill' && row.name === 'Forklift').people[0]).toMatchObject({ name: ana.name, until: '2099-12-31' });
  // A line nobody is signed off on says so
  await createLine(admin, 'Oven Line');
  const oven = data(await admin.get('/api/sign-offs/cover')).rows.find(row => row.name === 'Oven Line');
  expect(oven).toMatchObject({ people: [], coveredNow: false });
});

test('taken back with why: off the cover, kept on record', async () => {
  const said = data(await admin.get('/api/sign-offs/cover'));
  const signOff = said.rows.find(row => row.name === 'Wrapper Line').people[0].signOff;
  await expectStatus(await admin.put(`/api/sign-offs/${signOff}/take-back`).send({ why: '' }), 400);
  const back = data(await expectStatus(await admin.put(`/api/sign-offs/${signOff}/take-back`).send({ why: 'Has not run it in a year' }), 200));
  expect(back.takenBack).toMatchObject({ why: 'Has not run it in a year', by: { name: expect.any(String) } });
  await expectStatus(await admin.put(`/api/sign-offs/${signOff}/take-back`).send({ why: 'Again' }), 409);
  expect(data(await admin.get('/api/sign-offs/cover')).rows.find(row => row.name === 'Wrapper Line').people).toEqual([]);
  expect(await require('../models/SignOff').countDocuments({ person: ana._id })).toBe(2);
});
