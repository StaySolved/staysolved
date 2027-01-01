// tests/look.test.js
// The plant's look (services/lookService.js): one accent colour that can be read, light
// or dark by default, and a logo.

const { startTestApp, stopTestApp, createAdminAgent, createAgentWithPermissions, starter } = require('./helpers/testApp');
const { expectStatus } = require('./helpers/fixtures');

let admin;
let operator;
const look = async () => (await admin.get('/api/plant-settings')).body.data.settings.look;
const save = body => admin.put('/api/plant-settings/look').send(body);
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

beforeAll(async () => {
  const app = await startTestApp();
  admin = await createAdminAgent(app);
  operator = await createAgentWithPermissions(app, starter('operator'), { email: 'look-op@test.local', roleKey: 'look_operator' });
});
afterAll(stopTestApp);

test('a new install has the app\'s own colour, follows the device, and has no logo', async () => {
  expect(await look()).toEqual({ accent: '', mode: 'system', logo: '' });
});

test('an accent colour is saved when it can be read on a light and a dark screen, and refused when it cannot', async () => {
  await expectStatus(await operator.put('/api/plant-settings/look').send({ accent: '#0a7d4f' }), 403);
  await expectStatus(await save({ accent: 'green' }), 400);
  await expectStatus(await save({ accent: '#0a7d4' }), 400);
  // Too light to read on white, too dark to read on a dark screen
  for (const colour of ['#ffffff', '#ffe600', '#000000', '#03063d']) {
    const refused = await save({ accent: colour });
    expect(refused.status).toBe(400);
    expect(refused.body.details).toEqual([expect.objectContaining({ field: 'accent', message: 'UNREADABLE' })]);
  }
  expect((await expectStatus(await save({ accent: '#0A7D4F' }), 200)).body.data.look.accent).toBe('#0a7d4f');
  // The app's own orange is allowed, as it always was
  await expectStatus(await save({ accent: '#ff6900' }), 200);
  // '' goes back to the app's own
  expect((await expectStatus(await save({ accent: '' }), 200)).body.data.look.accent).toBe('');
});

test('the plant sets light or dark in place of "the same as the device"', async () => {
  await expectStatus(await save({ mode: 'sepia' }), 400);
  await expectStatus(await save({ mode: 'dark' }), 200);
  expect(await look()).toMatchObject({ mode: 'dark', accent: '' });
  // One thing saved leaves the other as it was
  await expectStatus(await save({ accent: '#1a73e8' }), 200);
  expect(await look()).toMatchObject({ mode: 'dark', accent: '#1a73e8' });
  await expectStatus(await save({ mode: 'system' }), 200);
});

test('a logo is a picture, kept with the app\'s files, and can be taken away', async () => {
  expect((await operator.post('/api/plant-settings/logo').attach('logo', PNG, 'logo.png')).status).toBe(403);
  expect((await admin.post('/api/plant-settings/logo')).status).toBe(400);
  expect((await admin.post('/api/plant-settings/logo').attach('logo', Buffer.from('not a picture'), 'notes.txt')).status).toBeGreaterThanOrEqual(400);
  const saved = await admin.post('/api/plant-settings/logo').attach('logo', PNG, 'logo.png');
  expect(saved.status).toBe(200);
  expect(saved.body.data.look.logo).toMatch(/logo/);
  expect((await look()).logo).toBe(saved.body.data.look.logo);
  await expectStatus(await admin.delete('/api/plant-settings/logo'), 200);
  expect((await look()).logo).toBe('');
});
