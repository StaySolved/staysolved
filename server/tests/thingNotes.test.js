// tests/thingNotes.test.js
// A note on a line or anything in the tree, with no call: written by anyone who sees the
// lines, kept with who and when, on the line it is under, and shown on the line's timeline.

const { startTestApp, stopTestApp, createAdminAgent, createAgentWithPermissions, starter } = require('./helpers/testApp');
const { expectStatus, createLine } = require('./helpers/fixtures');

let app;
let admin;
let operator;
let line;
const data = res => res.body.data;

beforeAll(async () => {
  app = await startTestApp();
  admin = await createAdminAgent(app);
  operator = await createAgentWithPermissions(app, starter('operator'), { email: 'note-op@test.local', roleKey: 'note_operator' });
  line = await createLine(admin, 'Noted Line');
});
afterAll(stopTestApp);

test('anyone who sees the lines writes a note on a line; it is kept with who and when', async () => {
  await expectStatus(await operator.post('/api/thing-notes').send({ thing: String(line._id), words: '' }), 400);
  await expectStatus(await operator.post('/api/thing-notes').send({ thing: String(line._id), words: ['a', 'list'] }), 400);
  await expectStatus(await operator.post('/api/thing-notes').send({ thing: String(line._id), words: '<script>x</script>' }), 400);
  await expectStatus(await operator.post('/api/thing-notes').send({ thing: '000000000000000000000001', words: 'Nowhere' }), 400);
  const note = data(await expectStatus(await operator.post('/api/thing-notes').send({ thing: String(line._id), words: '  Contractor checked the extraction fan  ' }), 201));
  expect(note).toMatchObject({ words: 'Contractor checked the extraction fan', by: { name: expect.any(String) }, thing: { name: 'Noted Line' }, line: String(line._id) });
  const listed = data(await expectStatus(await operator.get('/api/thing-notes').query({ line: String(line._id) }), 200)).notes;
  expect(listed.map(one => one.words)).toEqual(['Contractor checked the extraction fan']);
  await expectStatus(await operator.get('/api/thing-notes'), 400);
});

test('a note on something under a line is on that line too', async () => {
  const type = await require('../models/AssetType').findOne({ role: 'station' }).lean();
  const made = data(await expectStatus(await admin.post('/api/asset-tree').send({ name: 'Wrapper', key: 'wrapper', assetType: String(type._id), parent: String(line._id) }), 201));
  const stationId = (made.asset || made)._id;
  const note = data(await expectStatus(await operator.post('/api/thing-notes').send({ thing: String(stationId), words: 'Guard off for cleaning, back on at 14:00' }), 201));
  expect(note).toMatchObject({ thing: { name: 'Wrapper' }, line: String(line._id) });
  expect(data(await operator.get('/api/thing-notes').query({ thing: String(stationId) })).notes).toHaveLength(1);
  expect(data(await operator.get('/api/thing-notes').query({ line: String(line._id) })).notes).toHaveLength(2);
});

test('the line\'s timeline shows the notes, and can be narrowed to them', async () => {
  const said = data(await expectStatus(await admin.get('/api/timeline').query({ lineId: String(line._id) }), 200));
  const notes = said.events.filter(event => event.eventType === 'thing_note');
  expect(notes.map(event => event.description).sort()).toEqual(['Contractor checked the extraction fan', 'Guard off for cleaning, back on at 14:00']);
  expect(notes.find(event => event.description.startsWith('Guard'))).toMatchObject({ category: 'note', titleKey: 'thingNote', titleValues: { thing: 'Wrapper' } });
  expect(said.summary.notes).toBe(2);
  const only = data(await admin.get('/api/timeline').query({ lineId: String(line._id), eventTypes: 'issues' }));
  expect(only.events.some(event => event.eventType === 'thing_note')).toBe(false);
});
