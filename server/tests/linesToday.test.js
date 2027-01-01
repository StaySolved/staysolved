// tests/linesToday.test.js
// Which lines a person is on today: the person says it, for the plant's
// day. On another day it says nothing and their usual lines stand.

const { startTestApp, stopTestApp, createAdminAgent, createAgentWithPermissions, starter } = require('./helpers/testApp');
const { expectStatus, createLine } = require('./helpers/fixtures');
const tz = require('../config/timezone.config');
const User = require('../models/User');
const peopleService = require('../services/peopleService');

let app;
let admin;
let operator;
let me;
let one;
let two;
let three;
const names = answer => answer.lines.map(line => line.name);
const mine = async () => (await expectStatus(await operator.get('/api/users/me/lines-today'), 200)).body.data;
const say = lines => operator.put('/api/users/me/lines-today').send({ lines });

beforeAll(async () => {
  app = await startTestApp();
  admin = await createAdminAgent(app);
  [one, two, three] = [await createLine(admin, 'Line 1'), await createLine(admin, 'Line 2'), await createLine(admin, 'Line 3')];
  operator = await createAgentWithPermissions(app, starter('operator'), { email: 'op@test.local', roleKey: 'today_operator' });
  me = await User.findOne({ email: 'op@test.local' });
  await User.updateOne({ _id: me._id }, { lines: [one._id] });
});
afterAll(stopTestApp);

test('until a person says otherwise, they are on their usual lines', async () => {
  expect(await mine()).toMatchObject({ said: false, lines: [{ name: 'Line 1' }] });
});

test('a person says which lines they are on today, and can say none', async () => {
  const said = (await expectStatus(await say([String(two._id), String(three._id)]), 200)).body.data;
  expect(said.said).toBe(true);
  expect(names(said)).toEqual(['Line 2', 'Line 3']);
  expect(names(await mine())).toEqual(['Line 2', 'Line 3']);
  // Their usual lines are not changed by it
  expect((await User.findById(me._id).lean()).lines.map(String)).toEqual([String(one._id)]);
  expect(await mine().then(() => say([])).then(res => res.body.data)).toMatchObject({ said: true, lines: [] });
});

test('it holds for the plant\'s day only: tomorrow the usual lines stand again', async () => {
  await expectStatus(await say([String(two._id)]), 200);
  const yesterday = tz.plantToday(new Date(Date.now() - 24 * 60 * 60 * 1000));
  await User.updateOne({ _id: me._id }, { 'onToday.day': yesterday });
  expect(await mine()).toMatchObject({ said: false, lines: [{ name: 'Line 1' }] });
});

test('back to the usual lines with one call', async () => {
  await expectStatus(await say([String(three._id)]), 200);
  const back = (await expectStatus(await operator.delete('/api/users/me/lines-today'), 200)).body.data;
  expect(back).toMatchObject({ said: false, lines: [{ name: 'Line 1' }] });
});

test('what is refused: something that is not a line, a retired line, a list that is no list', async () => {
  await expectStatus(await say([String(me._id)]), 400);
  await expectStatus(await say('Line 2'), 400);
  await expectStatus(await admin.post(`/api/lines/${three._id}/retire`), 200);
  expect((await expectStatus(await say([String(three._id)]), 400)).body.message).toMatch(/not one of the plant's lines/);
});

test('a line retired since is left out of what a person said', async () => {
  const four = await createLine(admin, 'Line 4');
  await expectStatus(await say([String(two._id), String(four._id)]), 200);
  await expectStatus(await admin.post(`/api/lines/${four._id}/retire`), 200);
  expect(names(await peopleService.linesToday(me._id))).toEqual(['Line 2']);
});

test('it is each person\'s own, and needs a sign-in that sees the lines', async () => {
  const other = await createAgentWithPermissions(app, starter('technician'), { email: 'tech@test.local', roleKey: 'today_tech' });
  expect((await other.get('/api/users/me/lines-today')).body.data).toEqual({ said: false, lines: [] });
  const none = await createAgentWithPermissions(app, ['VIEW_SHIFT_REPORTS'], { email: 'none@test.local', roleKey: 'today_none' });
  expect((await none.put('/api/users/me/lines-today').send({ lines: [] })).status).toBe(403);
});
