// tests/handover.test.js
// The handover notes of a shift (services/handoverService.js): the whole plant's, and one
// for an area, a line or a trade; each save keeps the version it replaced; a reader says
// "Got it" and the note shows who has (a changed note is new to everyone again); a person's
// own areas, lines and trades come first.

const { startTestApp, stopTestApp, createAdminAgent, createAgentWithPermissions, starter } = require('./helpers/testApp');
const { expectStatus, createLine } = require('./helpers/fixtures');

let app;
let admin;
let operator;
let line;
let other;
const data = res => res.body.data;
const shift = () => require('../config/timezone.config').SHIFT_KEYS[0];
const where = () => ({ date: '2026-11-27', shift: shift() });

beforeAll(async () => {
  app = await startTestApp();
  admin = await createAdminAgent(app);
  operator = await createAgentWithPermissions(app, starter('operator'), { email: 'handover-op@test.local', roleKey: 'handover_operator' });
  line = await createLine(admin, 'Line Hand');
  other = await createLine(admin, 'Line Other');
  // The operator works on Line Hand
  await require('../models/User').updateOne({ email: 'handover-op@test.local' }, { $set: { lines: [line._id] } });
});
afterAll(stopTestApp);

const notes = async (who = operator) => data(await expectStatus(await who.get('/api/shift-handover').query(where()), 200));

test('a note for the plant, a line and a trade; only whoever may writes; the person\'s own comes first', async () => {
  await expectStatus(await operator.put('/api/shift-handover').send({ ...where(), note: 'x' }), 403);
  await expectStatus(await admin.put('/api/shift-handover').send({ ...where(), note: 'All quiet but Line 2' }), 200);
  await expectStatus(await admin.put('/api/shift-handover').send({ ...where(), about: { kind: 'line', item: String(other._id) }, note: 'Other: belt tracking off' }), 200);
  await expectStatus(await admin.put('/api/shift-handover').send({ ...where(), about: { kind: 'line', item: String(line._id) }, note: 'Hand: oven on one burner' }), 200);
  await expectStatus(await admin.put('/api/shift-handover').send({ ...where(), about: { kind: 'line', item: '000000000000000000000001' }, note: 'x' }), 400);
  await expectStatus(await admin.put('/api/shift-handover').send({ ...where(), about: { kind: 'shoe' }, note: 'x' }), 400);
  const said = await notes();
  expect(said.handover.note).toBe('All quiet but Line 2');
  expect(said.notes.map(one => [one.about.kind, one.about.name, one.mine])).toEqual([['plant', '', false], ['line', 'Line Hand', true], ['line', 'Line Other', false]]);
  const choices = data(await expectStatus(await operator.get('/api/shift-handover/choices'), 200));
  expect(choices.lines.map(one => one.name)).toEqual(expect.arrayContaining(['Line Hand', 'Line Other']));
});

test('a save keeps the version it replaced, and a changed note is new to everyone again', async () => {
  const hand = (await notes()).notes.find(one => one.about.name === 'Line Hand');
  expect(hand).toMatchObject({ readBy: [], readByMe: false, history: [] });
  const read = data(await expectStatus(await operator.post(`/api/shift-handover/${hand._id}/read`), 200)).handover;
  expect(read).toMatchObject({ readByMe: true, readBy: [{ name: expect.any(String) }] });
  // Read twice: once
  expect(data(await operator.post(`/api/shift-handover/${hand._id}/read`)).handover.readBy).toHaveLength(1);
  await expectStatus(await admin.put('/api/shift-handover').send({ ...where(), about: { kind: 'line', item: String(line._id) }, note: 'Hand: burner fixed at 21:40' }), 200);
  const now = (await notes()).notes.find(one => one.about.name === 'Line Hand');
  expect(now).toMatchObject({ note: 'Hand: burner fixed at 21:40', readBy: [], readByMe: false, history: [{ note: 'Hand: oven on one burner', by: expect.any(String) }] });
  await expectStatus(await operator.post('/api/shift-handover/000000000000000000000001/read'), 404);
});
