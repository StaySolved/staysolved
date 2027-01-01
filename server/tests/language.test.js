// tests/language.test.js
// Languages: the plant's default language, a person's own language (set by
// themselves or by an admin), what sign-in returns, and the demo keeping it read-only.

const { startTestApp, stopTestApp, createAdminAgent, createAgentWithPermissions } = require('./helpers/testApp');
const { expectStatus } = require('./helpers/fixtures');

let app;
let admin;
let operator;

const plant = { plantName: 'Language Plant', timezone: 'America/New_York' };
const me = async agent => (await agent.get('/api/auth/me')).body.data.user;

beforeAll(async () => {
  app = await startTestApp();
  admin = await createAdminAgent(app);
  operator = await createAgentWithPermissions(app, ['VIEW_LINES'], { email: 'operator@test.local' });
});

afterAll(async () => {
  delete process.env.DEMO_MODE;
  await stopTestApp();
});

describe("the plant's default language", () => {
  test('is English until an admin picks another', async () => {
    const { settings } = (await operator.get('/api/plant-settings')).body.data;
    expect(settings.defaultLanguage).toBe('en');
  });

  test('an admin saves it with the plant details, and the setup wizard keeps it', async () => {
    const saved = await expectStatus(await admin.put('/api/plant-settings/plant').send({ ...plant, defaultLanguage: 'es' }), 200);
    expect(saved.body.data.settings.defaultLanguage).toBe('es');

    // The wizard sends the plant details without a language
    const wizard = await expectStatus(await admin.put('/api/plant-settings/plant').send(plant), 200);
    expect(wizard.body.data.settings.defaultLanguage).toBe('es');
  });

  test('refuses a code that is not a language', async () => {
    for (const bad of ['spanish', 'ES', 'e', 'es_MX', 7]) {
      const res = await admin.put('/api/plant-settings/plant').send({ ...plant, defaultLanguage: bad });
      expect(res.status).toBe(400);
    }
    expect((await admin.get('/api/plant-settings')).body.data.settings.defaultLanguage).toBe('es');
  });
});

describe("the plant's words in other languages", () => {
  const terminology = {
    line: { singular: 'Line', plural: 'Lines' }, tooling: { singular: 'Die', plural: 'Dies' },
    product: { singular: 'Product', plural: 'Products' }, setupSheet: { singular: 'Recipe', plural: 'Recipes' }
  };

  test('are saved with the wording, empty ones dropped so they fall back', async () => {
    const res = await expectStatus(await admin.put('/api/plant-settings/terminology').send({
      terminology,
      terminologyNames: { es: { line: { singular: ' Línea ', plural: 'Líneas' }, tooling: { singular: '', plural: '' } }, 'pt-BR': { product: { singular: '', plural: '' } } }
    }), 200);
    expect(res.body.data.settings.terminologyNames).toEqual({ es: { line: { singular: 'Línea', plural: 'Líneas' } } });
    // Saving the wording without them keeps them
    await expectStatus(await admin.put('/api/plant-settings/terminology').send({ terminology }), 200);
    expect((await operator.get('/api/plant-settings')).body.data.settings.terminologyNames).toEqual({ es: { line: { singular: 'Línea', plural: 'Líneas' } } });
  });

  test('refuses unknown languages, unknown words and markup', async () => {
    for (const terminologyNames of [{ spanish: {} }, { es: { robot: { singular: 'x', plural: 'y' } } }, { es: { line: { singular: '<b>', plural: 'x' } } }, { es: { line: { singular: 5, plural: 'x' } } }]) {
      expect((await admin.put('/api/plant-settings/terminology').send({ terminology, terminologyNames })).status).toBe(400);
    }
  });
});

describe("a person's own language", () => {
  test('starts empty (the plant default) and is returned when signed in', async () => {
    expect((await me(operator)).language).toBe('');
  });

  test('anyone signed in can set their own, and clear it again', async () => {
    const res = await expectStatus(await operator.put('/api/users/me/language').send({ language: 'pt-BR' }), 200);
    expect(res.body.data.language).toBe('pt-BR');
    expect((await me(operator)).language).toBe('pt-BR');

    await expectStatus(await operator.put('/api/users/me/language').send({ language: '' }), 200);
    expect((await me(operator)).language).toBe('');
  });

  test('refuses a missing or made-up language', async () => {
    expect((await operator.put('/api/users/me/language').send({})).status).toBe(400);
    expect((await operator.put('/api/users/me/language').send({ language: '<script>' })).status).toBe(400);
    expect((await operator.put('/api/users/me/language').send({ language: 'english' })).status).toBe(400);
  });

  test('the Add User form (register) saves it too', async () => {
    const created = await expectStatus(await admin.post('/api/auth/register').send({
      name: 'Luis Vega', email: 'luis@test.local', password: 'Test-Pass-123!x', language: 'es'
    }), 201);
    const User = require('../models/User');
    expect((await User.findById(created.body.data.user.id).lean()).language).toBe('es');
    expect((await admin.post('/api/auth/register').send({
      name: 'Bad Code', email: 'bad@test.local', password: 'Test-Pass-123!x', language: 'Spanish'
    })).status).toBe(400);
  });

  test("names in any language are accepted (José Pérez-Núñez), markup isn't", async () => {
    await expectStatus(await admin.post('/api/auth/register').send({
      name: 'José Pérez-Núñez', email: 'jose@test.local', password: 'Test-Pass-123!x', language: 'es'
    }), 201);
    expect((await admin.post('/api/auth/register').send({
      name: '<b>Bold</b>', email: 'bold@test.local', password: 'Test-Pass-123!x'
    })).status).toBe(400);
  });

  test('an admin sets it when adding someone and when editing them', async () => {
    const created = await expectStatus(await admin.post('/api/users').send({
      name: 'Rosa Diaz', email: 'rosa@test.local', password: 'Test-Pass-123!x', language: 'es'
    }), 201);
    const id = created.body.data.user._id;
    const User = require('../models/User');
    expect((await User.findById(id).lean()).language).toBe('es');

    await expectStatus(await admin.put(`/api/users/${id}`).send({ language: '' }), 200);
    expect((await User.findById(id).lean()).language).toBeUndefined();

    expect((await admin.put(`/api/users/${id}`).send({ language: 'xx-yy' })).status).toBe(400);
  });
});

describe('on the demo', () => {
  beforeAll(() => { process.env.DEMO_MODE = 'true'; });
  afterAll(() => { delete process.env.DEMO_MODE; });

  test('a shared account cannot change its language on the server (the browser keeps it)', async () => {
    const res = await operator.put('/api/users/me/language').send({ language: 'es' });
    expect(res.status).toBe(403);
    expect((await me(operator)).language).toBe('');
  });
});
