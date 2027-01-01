// tests/merlinProfile.test.js
// Merlin's memory of a person: no skill levels, gaps or misconceptions;
// each person can see and clear what is kept about them.

const { startTestApp, stopTestApp, createAgentWithPermissions } = require('./helpers/testApp');
const { expectStatus } = require('./helpers/fixtures');
const userProfileService = require('../services/userProfileService');
const MerlinUserProfile = require('../models/MerlinUserProfile');
const User = require('../models/User');

let agent;
let userId;
beforeAll(async () => {
  const app = await startTestApp();
  agent = await createAgentWithPermissions(app, ['VIEW_LINES'], { email: 'remembered@test.local' });
  userId = (await User.findOne({ email: 'remembered@test.local' }))._id;
});
afterAll(stopTestApp);

test('judgements about a person are not kept; interests and preferences are', async () => {
  for (const type of ['strength', 'gap', 'misconception']) {
    await userProfileService.addObservation(userId, { note: `a ${type}`, type, domain: 'quality' });
  }
  expect(await MerlinUserProfile.findOne({ userId })).toBeNull();
  await userProfileService.addObservation(userId, { note: 'Likes step-by-step answers', type: 'preference', domain: 'general' });
  const saved = await MerlinUserProfile.findOne({ userId }).lean();
  expect(saved.knowledgeObservations.map(o => o.type)).toEqual(['preference']);
  expect(saved.expertise || []).toEqual([]);
});

test('the record itself refuses a judgement, whoever writes it', async () => {
  const noted = type => new MerlinUserProfile({ userId, knowledgeObservations: [{ observation: 'x', type }] }).validate();
  await expect(noted('interest')).resolves.toBeUndefined();
  for (const type of ['strength', 'gap', 'misconception']) await expect(noted(type)).rejects.toThrow('not a valid enum value');
});

test('the person sees what is kept and can clear it', async () => {
  const { profile } = (await expectStatus(await agent.get('/api/users/me/merlin-memory'), 200)).body.data;
  expect(profile.notes).toContain('Likes step-by-step answers');
  expect(JSON.stringify(profile)).not.toMatch(/expertise|novice|expert/);
  await expectStatus(await agent.delete('/api/users/me/merlin-memory'), 200);
  expect((await agent.get('/api/users/me/merlin-memory')).body.data.profile).toBeNull();
});

test('what Merlin remembered about the plant goes with a later question, with how well it fits', async () => {
  const MerlinMemory = require('../models/MerlinMemory');
  const { buildGenerationPrompt } = require('../config/promptTemplates');
  for (const n of [1, 2, 3, 4]) {
    await MerlinMemory.create({ type: 'learning', content: `The splice table was realigned, time ${n}`, summary: 'splice table', context: { topic: 'general' } });
  }
  const prompt = await buildGenerationPrompt({
    riskTier: 'low', intentResult: {}, contextSufficiency: { sufficient: true },
    evidencePackage: { data: {}, documents: {}, gaps: [] }, sufficiencyResult: { confidenceFlags: [] },
    contextObject: { user: { id: userId, name: 'Ana' }, conversation: { messageCount: 2, recentMessages: [{ role: 'assistant', content: 'The film breaks at the splice table.' }] } }
  });
  expect(prompt.match(/The splice table was realigned/g)).toHaveLength(3);
  expect(prompt).toContain('relevance: 60%');
});
