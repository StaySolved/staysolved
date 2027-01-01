// tests/peopleImport.test.js
// The plant's people from a spreadsheet saved as CSV: one row for each person,
// checked and answered by itself before anything is saved. The file holds no passwords: a
// first PIN or a first password comes back once, for the supervisor to hand out. Running
// the same file again adds nobody twice.

const request = require('supertest');
const { startTestApp, stopTestApp, createAdminAgent, createAgentWithPermissions } = require('./helpers/testApp');
const { createLine, expectStatus } = require('./helpers/fixtures');
const User = require('../models/User');
const Role = require('../models/Role');

let app;
let admin;
const bring = (rows, check) => admin.post('/api/users/import').send({ rows, ...(check && { check: true }) });
const said = res => res.body.data.rows.map(row => [row.line, row.action, row.reason || '']);
const person = name => User.findOne({ name }).populate('dynamicRole crew trades areas lines reportsTo', 'name').lean();

const file = [
  { name: 'Pam Lopez', email: 'pam@plant.test', role: 'Shift Lead', crew: 'A crew', trades: '', lines: '', reportsTo: '' },
  { name: 'Jo Carter', badge: 'B1001', role: 'Line Operator', crew: 'A crew', lines: 'Line 1; Line 2', reportsTo: 'Pam Lopez', language: 'es' },
  { name: 'Eli Sparks', badge: 'B1002', shift: 'Second Shift', trades: 'Electrician; Mechanic', areas: 'Bakery', reportsTo: 'pam@plant.test', lastDay: '2027-06-30' },
  { name: 'Acme Electric', trades: 'Electrician' }
];

beforeAll(async () => {
  app = await startTestApp();
  admin = await createAdminAgent(app);
  await createLine(admin, 'Line 1');
  await createLine(admin, 'Line 2');
  await admin.get('/api/asset-types');
  const AssetType = require('../models/AssetType');
  const typeOf = async key => String((await AssetType.findOne({ key }).lean())._id);
  const plant = (await expectStatus(await admin.post('/api/asset-tree').send({ name: 'File Plant', key: 'file_plant', assetType: await typeOf('plant') }), 201)).body.data;
  await expectStatus(await admin.post('/api/asset-tree').send({ name: 'Bakery', key: 'bakery', assetType: await typeOf('area'), parent: String((plant.asset || plant)._id) }), 201);
  await expectStatus(await admin.post('/api/crews').send({ name: 'A crew', shift: 'first' }), 201);
  await expectStatus(await admin.post('/api/trades').send({ name: 'Electrician' }), 201);
  await expectStatus(await admin.post('/api/trades').send({ name: 'Mechanic' }), 201);
  await Role.create({ name: 'Shift Lead', key: 'shift_lead', description: 'Leads', permissions: [] });
  await Role.create({ name: 'Line Operator', key: 'line_operator', description: 'Runs', permissions: [] });
});
afterAll(stopTestApp);

test('a file is checked first: every row is answered, and nothing is saved', async () => {
  const before = await User.countDocuments({});
  const checked = await expectStatus(await bring(file, true), 200);
  expect(said(checked)).toEqual([[2, 'add', ''], [3, 'add', ''], [4, 'add', ''], [5, 'add', '']]);
  expect(checked.body.data).toMatchObject({ add: 4, same: 0, refused: 0, added: 0, created: [] });
  expect(await User.countDocuments({})).toBe(before);
});

test('what a row is refused for, each by itself and in words the screen can say', async () => {
  const rows = [
    { name: '' },
    { name: 'Both Ways', email: 'both@plant.test', badge: 'B9' },
    { name: 'Bad Email', email: 'not an email' },
    { name: 'Bad Badge', badge: 'has a space' },
    { name: 'No Such Role', email: 'r@plant.test', role: 'Wizard' },
    { name: 'Role, No Sign-in', role: 'Line Operator' },
    { name: 'Crew And Shift', email: 'c@plant.test', crew: 'A crew', shift: 'First Shift' },
    { name: 'No Such Crew', email: 'd@plant.test', crew: 'Z crew' },
    { name: 'No Such Shift', email: 'e@plant.test', shift: 'Graveyard' },
    { name: 'No Such Trade', email: 'f@plant.test', trades: 'Electrician; Plumber' },
    { name: 'No Such Area', email: 'g@plant.test', areas: 'Moon' },
    { name: 'No Such Line', email: 'h@plant.test', lines: 'Line 9' },
    { name: 'Bad Language', email: 'i@plant.test', language: 'Klingon' },
    { name: 'Bad Day', email: 'j@plant.test', lastDay: '30/06/2027' },
    { name: 'No Such Boss', email: 'k@plant.test', reportsTo: 'Nobody Here' },
    { name: 'Fine', email: 'fine@plant.test' }
  ];
  const checked = await expectStatus(await bring(rows, true), 200);
  expect(checked.body.data.rows.map(row => row.reason || row.action)).toEqual([
    'NO_NAME', 'EMAIL_AND_BADGE', 'BAD_EMAIL', 'BAD_BADGE', 'ROLE_NOT_FOUND', 'NO_ROLE_WITHOUT_SIGN_IN', 'CREW_AND_SHIFT', 'CREW_NOT_FOUND',
    'SHIFT_NOT_FOUND', 'TRADE_NOT_FOUND', 'AREA_NOT_FOUND', 'LINE_NOT_FOUND', 'LANGUAGE_NOT_FOUND', 'BAD_LAST_DAY', 'REPORTS_TO_NOT_FOUND', 'add'
  ]);
  expect(checked.body.data.rows.find(row => row.reason === 'TRADE_NOT_FOUND').values).toEqual({ trade: 'Plumber' });
  expect(checked.body.data.rows.find(row => row.reason === 'ROLE_NOT_FOUND').values).toEqual({ role: 'Wizard' });
});

test('brought in: each person with what the file says, a first PIN or password once, and who they report to', async () => {
  const brought = await expectStatus(await bring(file), 200);
  expect(brought.body.data).toMatchObject({ add: 4, added: 4, refused: 0 });
  const created = Object.fromEntries(brought.body.data.created.map(one => [one.name, one]));
  // A badge gets a first PIN of six digits, an email a first password, a person with no sign-in neither
  expect(created['Jo Carter'].firstPin).toMatch(/^\d{6}$/);
  expect(created['Pam Lopez'].firstPassword).toMatch(/^[A-Z][a-z].{10}[2-9]!$/);
  expect(created['Acme Electric']).toMatchObject({ signIn: null });
  expect(created['Acme Electric'].firstPin || created['Acme Electric'].firstPassword).toBeUndefined();

  expect(await person('Jo Carter')).toMatchObject({
    badgeNumber: 'b1001', language: 'es', dynamicRole: { name: 'Line Operator' }, crew: { name: 'A crew' }, reportsTo: { name: 'Pam Lopez' }
  });
  expect((await person('Jo Carter')).lines.map(line => line.name).sort()).toEqual(['Line 1', 'Line 2']);
  const eli = await person('Eli Sparks');
  expect(eli).toMatchObject({ shift: 'second', endsOn: '2027-06-30', reportsTo: { name: 'Pam Lopez' } });
  expect(eli.trades.map(trade => trade.name).sort()).toEqual(['Electrician', 'Mechanic']);
  expect(eli.areas.map(area => area.name)).toEqual(['Bakery']);
  expect(await person('Acme Electric')).toMatchObject({ noSignIn: true });

  // The first PIN signs Jo in; Pam's first password signs her in and she is told to change it
  expect((await request(app).post('/api/auth/login').send({ email: 'B1001', password: created['Jo Carter'].firstPin })).status).toBe(200);
  const pam = await request(app).post('/api/auth/login').send({ email: 'pam@plant.test', password: created['Pam Lopez'].firstPassword });
  expect(pam.status).toBe(200);
  expect(JSON.stringify(pam.body)).toMatch(/mustChangePassword|passwordChangeRequired|change/i);
});

test('the same file again adds nobody twice and changes nobody', async () => {
  const count = await User.countDocuments({});
  const again = await expectStatus(await bring(file), 200);
  expect(again.body.data).toMatchObject({ add: 0, same: 4, added: 0, created: [] });
  expect(await User.countDocuments({})).toBe(count);
  // With one new row and the same person twice in the file: one is added
  const more = await expectStatus(await bring([...file, { name: 'New Hand', badge: 'B2000' }, { name: 'New Hand Again', badge: 'b2000' }]), 200);
  expect(more.body.data).toMatchObject({ add: 1, same: 5, added: 1 });
});

test('a name two people share cannot say who someone reports to; an email or a badge number can', async () => {
  await expectStatus(await bring([{ name: 'Sam Twin', badge: 'T1' }, { name: 'Sam Twin', badge: 'T2' }]), 200);
  const checked = await expectStatus(await bring([{ name: 'Under A Twin', badge: 'U1', reportsTo: 'Sam Twin' }, { name: 'Under One Twin', badge: 'U2', reportsTo: 'T2' }], true), 200);
  expect(checked.body.data.rows.map(row => row.reason || row.action)).toEqual(['REPORTS_TO_AMBIGUOUS', 'add']);
});

test('only someone who may give roles brings roles in, and only someone who manages people brings a file in', async () => {
  const noRoles = await createAgentWithPermissions(app, ['MANAGE_USERS'], { email: 'people.only@test.local', roleKey: 'import_people_only' });
  const checked = await expectStatus(await noRoles.post('/api/users/import').send({ rows: [{ name: 'With Role', badge: 'R1', role: 'Line Operator' }, { name: 'Without', badge: 'R2' }], check: true }), 200);
  expect(checked.body.data.rows.map(row => row.reason || row.action)).toEqual(['MAY_NOT_GIVE_ROLES', 'add']);
  const onlooker = await createAgentWithPermissions(app, ['VIEW_LINES'], { email: 'import.looker@test.local', roleKey: 'import_looker' });
  expect((await onlooker.post('/api/users/import').send({ rows: [{ name: 'X' }] })).status).toBe(403);
  await expectStatus(await bring([], true), 400);
  await expectStatus(await bring([{ name: ['not', 'text'] }], true), 400);
});
