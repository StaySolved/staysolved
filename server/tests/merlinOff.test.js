// tests/merlinOff.test.js
// Switching Merlin off in Plant Settings stops every AI call, even with a key saved
//: issue analysis, embeddings and anything else that reaches a provider.

const { startTestApp, stopTestApp, createAdminAgent } = require('./helpers/testApp');
const { createLine, reportIssue, expectStatus } = require('./helpers/fixtures');
const { llmRouter } = require('../services/llm');
const LLMResponse = require('../services/llm/LLMResponse');

let agent;
let line;
const calls = [];
const provider = {
  providerName: 'openai',
  transformTools: tools => tools,
  chat: async () => { calls.push('chat'); return new LLMResponse({ content: '{"summary":"x"}', toolCalls: [], usage: { promptTokens: 1, completionTokens: 1 }, model: 'gpt-6-luna' }); },
  chatStream: async function* () { calls.push('chatStream'); yield* []; },
  embed: async () => { calls.push('embed'); return new Array(1536).fill(0); },
  embedBatch: async texts => { calls.push('embedBatch'); return texts.map(() => new Array(1536).fill(0)); }
};
const settle = () => new Promise(resolve => setTimeout(resolve, 1500));

beforeAll(async () => {
  const app = await startTestApp();
  agent = await createAdminAgent(app);
  line = await createLine(agent, 'Line Off');
  llmRouter.registerProvider('openai', provider);
});
afterAll(async () => {
  llmRouter.providers.clear();
  await stopTestApp();
});

test('with Merlin on, a new issue reaches the provider (so the next check means something)', async () => {
  await expectStatus(await reportIssue(agent, line._id, { description: 'Belt slip' }), 201);
  await settle();
  expect(calls.length).toBeGreaterThan(0);
});

test('with Merlin switched off, nothing does, and a direct call is refused', async () => {
  await expectStatus(await agent.put('/api/plant-settings/modules').send({ modules: { merlin: false } }), 200);
  calls.length = 0;
  await expectStatus(await reportIssue(agent, line._id, { description: 'Seal leak' }), 201);
  await settle();
  expect(calls).toEqual([]);
  await expect(llmRouter.chat({ model: 'gpt-6-luna', messages: [] })).rejects.toMatchObject({ code: 'MERLIN_OFF' });
  await expect(llmRouter.embed('text')).rejects.toMatchObject({ code: 'MERLIN_OFF' });
  expect(calls).toEqual([]);
});
