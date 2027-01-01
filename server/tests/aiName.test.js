// tests/aiName.test.js
// What the plant calls the AI assistant: a word like the others, kept with
// the plant's wording, said in Help and to the assistant itself.

const { startTestApp, stopTestApp, createAdminAgent } = require('./helpers/testApp');
const { expectStatus } = require('./helpers/fixtures');
const { DEFAULT_TERMINOLOGY } = require('../constants/terminology');
const plantSettingsService = require('../services/plantSettingsService');

let admin;
const settings = async () => (await expectStatus(await admin.get('/api/plant-settings'), 200)).body.data.settings;
const save = body => admin.put('/api/plant-settings/terminology').send({ terminology: DEFAULT_TERMINOLOGY, ...body });

beforeAll(async () => {
  admin = await createAdminAgent(await startTestApp());
});
afterAll(stopTestApp);

test('the assistant is Merlin until the plant names it; the name goes to the screens, to Help and to the assistant', async () => {
  expect((await settings()).aiName).toBe('Merlin');
  expect(await plantSettingsService.buildTerminologyPromptSection()).not.toContain('Your Name');
  await expectStatus(await save({ aiName: 'x'.repeat(31) }), 400);
  await expectStatus(await save({ aiName: '<b>Sparky</b>' }), 400);

  const saved = (await expectStatus(await save({ aiName: 'Sparky' }), 200)).body.data.settings;
  expect(saved.aiName).toBe('Sparky');
  expect(await plantSettingsService.buildTerminologyPromptSection()).toContain('At this plant you are called "Sparky"');
  // Saving the words without the name leaves the name as it is
  expect((await expectStatus(await save({}), 200)).body.data.settings.aiName).toBe('Sparky');

  // Help says the plant's name wherever an article named the assistant
  const HelpArticle = require('../models/HelpArticle');
  const articles = await HelpArticle.find({}).lean();
  const said = JSON.stringify(articles.map(article => [article.title, article.overview, article.steps, article.translations]));
  expect(said).toContain('Sparky');
  expect(said).not.toContain('{{ai}}');
  expect(said).not.toMatch(/Merlin/);
});

test('6S and Kaizen are the plant\'s names too: in the settings, in Help and in what the assistant is told', async () => {
  await admin.put('/api/plant-settings/modules').send({ modules: { sixs: true, kaizen: true } });
  expect((await settings()).names).toMatchObject({ sixs: '6S', kaizen: 'Kaizen' });
  await expectStatus(await save({ names: { sixs: '<5S>' } }), 400);
  const saved = (await expectStatus(await save({ names: { sixs: '5S' } }), 200)).body.data.settings;
  expect(saved.names).toMatchObject({ ai: 'Sparky', sixs: '5S', kaizen: 'Kaizen' });
  expect(await plantSettingsService.buildTerminologyPromptSection()).toContain('This plant calls 6S "5S"');
  const HelpArticle = require('../models/HelpArticle');
  const said = JSON.stringify((await HelpArticle.find({}).lean()).map(article => [article.title, article.overview, article.steps, article.translations]));
  expect(said).toContain('5S');
  expect(said).not.toMatch(/\{\{sixs\}\}|\{\{kaizen\}\}|\b6S\b/);
});

