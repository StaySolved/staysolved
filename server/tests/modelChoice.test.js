// tests/modelChoice.test.js
// Merlin's models: any model of a provider with a key can be chosen,
// not only a fixed list, so a plant isn't stuck when a provider retires a model. Each
// provider is asked only for what its model takes, and a model that is gone is said plainly.

const { startTestApp, stopTestApp, createAdminAgent } = require('./helpers/testApp');
const { providerForModel, calculateCost, MODEL_ASSIGNMENTS, MODEL_TIERS, MODEL_TO_PROVIDER, FALLBACK_MODELS } = require('../services/llm/modelConfig');
const { llmRouter } = require('../services/llm');
const OpenAIProvider = require('../services/llm/OpenAIProvider');
const AnthropicProvider = require('../services/llm/AnthropicProvider');
const GeminiProvider = require('../services/llm/GeminiProvider');
const MerlinLLMConfig = require('../models/MerlinLLMConfig');
const AuditLog = require('../models/AuditLog');
const aiService = require('../services/aiService');
const visionService = require('../services/documentProcessing/visionDescriptionService');

let agent;
beforeAll(async () => {
  const app = await startTestApp();
  agent = await createAdminAgent(app);
});
afterAll(async () => {
  llmRouter.providers.clear();
  await stopTestApp();
});

test('the provider is told from the name for models not on the list', () => {
  expect(providerForModel('gpt-4o')).toBe('openai');
  expect(providerForModel('gpt-6-mini')).toBe('openai');
  expect(providerForModel('o4-mini')).toBe('openai');
  expect(providerForModel('claude-opus-9')).toBe('anthropic');
  expect(providerForModel('gemini-4-pro')).toBe('google');
  expect(providerForModel('mistral-large')).toBeNull();
});

test('every model Merlin names has a price, a dated version of it too', () => {
  const named = [...Object.values(MODEL_ASSIGNMENTS), ...Object.values(FALLBACK_MODELS).flatMap(Object.values), ...Object.keys(MODEL_TO_PROVIDER)];
  for (const model of named) expect([model, calculateCost(model, 1_000_000, 1_000_000) > 0]).toEqual([model, true]);
  expect(calculateCost('gpt-6-sol-2026-12-01', 1_000_000, 1_000_000)).toBe(calculateCost('gpt-6-sol', 1_000_000, 1_000_000));
});

test.each(Object.keys(FALLBACK_MODELS))('with only a key for %s, it does every job, pages of manuals too', (name) => {
  llmRouter.providers.clear();
  expect(visionService.isAvailable()).toBe(false);
  llmRouter.providers.set(name, { providerName: name });
  for (const [role, model] of Object.entries(MODEL_ASSIGNMENTS)) {
    if (role === 'embedding') continue; // OpenAI only: without it a search matches words
    expect([role, llmRouter.resolveModel(model)]).toEqual([role, FALLBACK_MODELS[name][MODEL_TIERS[model]]]);
  }
  expect(visionService.isAvailable()).toBe(true);
});

test('choosing a newer model works when its provider has a key; otherwise it says why', async () => {
  llmRouter.providers.clear();
  llmRouter.providers.set('openai', { providerName: 'openai' });
  const put = assignments => agent.put('/api/ai/llm-config/models').send({ assignments });
  expect((await put({ data_retrieval: 'gpt-6-mini' })).status).toBe(200);
  const unknown = await put({ data_retrieval: 'mistral-large' });
  expect(unknown.status).toBe(400);
  expect(unknown.body.message).toMatch(/provider/);
  const noKey = await put({ data_retrieval: 'claude-opus-9' });
  expect(noKey.status).toBe(400);
  expect(noKey.body.message).toMatch(/key/);
});

// What each provider is asked, with its SDK's client faked: nothing leaves this process.
describe('what a request holds', () => {
  const QUESTION = [{ role: 'system', content: 'You answer from the records.' }, { role: 'user', content: 'What is open?' }];
  const PARAMETERS = { type: 'object', properties: { collection: { type: 'string' } }, required: ['collection'] };
  const TOOLS = [{ type: 'function', function: { name: 'query_data', description: 'Look records up', parameters: PARAMETERS } }];
  const ARGUMENTS = { collection: 'issues' };

  // How each provider says "look this up" and "here is the answer", and where a fake client goes
  const FAKES = {
    openai: {
      make: create => Object.assign(new OpenAIProvider('no-key'), { client: { chat: { completions: { create } } } }),
      answer: text => ({ choices: [{ message: { content: text }, finish_reason: 'stop' }] }),
      lookUp: n => ({ choices: [{ finish_reason: 'tool_calls', message: { content: null, tool_calls: [{ id: `call_${n}`, type: 'function', function: { name: 'query_data', arguments: JSON.stringify(ARGUMENTS) } }] } }] })
    },
    anthropic: {
      make: create => Object.assign(new AnthropicProvider('no-key'), { client: { messages: { create } } }),
      answer: text => ({ stop_reason: 'end_turn', content: [{ type: 'text', text }] }),
      lookUp: n => ({
        stop_reason: 'tool_use',
        content: [{ type: 'thinking', thinking: '', signature: `signed_${n}` }, { type: 'tool_use', id: `toolu_${n}`, name: 'query_data', input: ARGUMENTS }]
      })
    },
    google: {
      make: generateContent => Object.assign(new GeminiProvider('no-key'), { _client: { models: { generateContent } } }),
      answer: text => ({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text }] } }] }),
      // Two at once: only the first carries the signature, and neither has an id
      lookUp: n => ({
        candidates: [{
          finishReason: 'STOP',
          content: { parts: [{ functionCall: { name: 'query_data', args: ARGUMENTS }, thoughtSignature: `signed_${n}` }, { functionCall: { name: 'get_line_context', args: {} } }] }
        }]
      })
    }
  };

  /** Only this provider has a key. `replies` are given in order, the last one from then on. */
  function onlyKey(name, replies) {
    const sent = [];
    const client = async (body) => {
      sent.push(structuredClone(body));
      return replies.length > 1 ? replies.shift() : replies[0];
    };
    llmRouter.providers.clear();
    llmRouter.providers.set(name, FAKES[name].make(client));
    return sent;
  }

  /** The two kinds of call Merlin makes: the answer, with look-ups, and a quick job in JSON */
  async function strongAndLight(name) {
    const sent = onlyKey(name, [FAKES[name].answer('{}')]);
    await llmRouter.chat({ model: MODEL_ASSIGNMENTS.cognitive, messages: QUESTION, tools: TOOLS, toolChoice: 'auto', temperature: 0.4, maxTokens: 1200 });
    await llmRouter.chat({ model: MODEL_ASSIGNMENTS.intent_analysis, messages: QUESTION, responseFormat: { type: 'json_object' }, temperature: 0.2, maxTokens: 30 });
    return sent;
  }

  test('OpenAI: no thinking first, which tools and a small limit both need', async () => {
    const [strong, light] = await strongAndLight('openai');
    expect(strong).toMatchObject({ model: FALLBACK_MODELS.openai.strong, reasoning_effort: 'none', temperature: 0.4, tools: TOOLS, tool_choice: 'auto' });
    expect(strong.messages[0].role).toBe('developer');
    expect(strong.max_completion_tokens).toBeGreaterThanOrEqual(1200);
    expect(light).toMatchObject({ model: FALLBACK_MODELS.openai.light, reasoning_effort: 'none', response_format: { type: 'json_object' } });
    expect(light.max_completion_tokens).toBeGreaterThan(30);
    for (const body of [strong, light]) expect(body).not.toHaveProperty('max_tokens');
  });

  test('Anthropic: no temperature, an effort instead, and room to think before a short answer', async () => {
    const [strong, light] = await strongAndLight('anthropic');
    expect(strong).toMatchObject({ model: FALLBACK_MODELS.anthropic.strong, output_config: { effort: 'medium' }, tool_choice: { type: 'auto' } });
    expect(strong.tools).toEqual([{ name: 'query_data', description: 'Look records up', input_schema: PARAMETERS }]);
    expect(light).toMatchObject({ model: FALLBACK_MODELS.anthropic.light, output_config: { effort: 'low' } });
    expect(light.max_tokens).toBeGreaterThan(1000);
    // Room for Merlin's longest answer (4,096) too, under what the SDK takes without streaming
    expect(strong.max_tokens - 1200).toBeGreaterThanOrEqual(16000);
    expect(strong.max_tokens - 1200 + 4096).toBeLessThanOrEqual(21333);
    for (const body of [strong, light]) {
      expect(body).not.toHaveProperty('temperature');
      expect(body).not.toHaveProperty('thinking');
    }
  });

  test('Google: no temperature, a level of thinking instead, and the tools by name', async () => {
    const [strong, light] = await strongAndLight('google');
    expect(strong).toMatchObject({ model: FALLBACK_MODELS.google.strong, config: { thinkingConfig: { thinkingLevel: 'MEDIUM' } } });
    expect(strong.config.tools).toEqual([{ functionDeclarations: [{ name: 'query_data', description: 'Look records up', parametersJsonSchema: PARAMETERS }] }]);
    expect(light).toMatchObject({ model: FALLBACK_MODELS.google.light, config: { thinkingConfig: { thinkingLevel: 'MINIMAL' }, responseMimeType: 'application/json' } });
    expect(light.config.maxOutputTokens).toBeGreaterThan(1000);
    // Google calls 8,192 too low for a model that thinks; 65,536 is the most one answer may have
    expect(strong.config.maxOutputTokens).toBeGreaterThan(16000);
    expect(strong.config.maxOutputTokens - 1200 + 4096).toBeLessThanOrEqual(65536);
    for (const body of [strong, light]) expect(body.config).not.toHaveProperty('temperature');
  });

  test('a model that only thinks first gets room for it, and no temperature', async () => {
    const sent = onlyKey('openai', [FAKES.openai.answer('{}')]);
    await llmRouter.chat({ model: 'gpt-7-sol', messages: QUESTION, temperature: 0.2, maxTokens: 30 });
    expect(sent[0]).toMatchObject({ model: 'gpt-7-sol', reasoning_effort: 'low' });
    expect(sent[0].max_completion_tokens).toBeGreaterThanOrEqual(25000);
    expect(sent[0]).not.toHaveProperty('temperature');
  });

  test('an older model a plant chose, and a plant\'s own server, keep the older way of asking', async () => {
    const call = { messages: QUESTION, temperature: 0.2, maxTokens: 30 };
    const openai = onlyKey('openai', [FAKES.openai.answer('{}')]);
    await llmRouter.chat({ model: 'gpt-4.1', ...call });
    expect(openai[0]).toEqual({ model: 'gpt-4.1', messages: QUESTION, temperature: 0.2, max_tokens: 30 });

    const anthropic = onlyKey('anthropic', [FAKES.anthropic.answer('{}')]);
    for (const model of ['claude-haiku-4-5-20251001', 'claude-sonnet-4-6', 'claude-opus-4-7']) await llmRouter.chat({ model, ...call });
    for (const body of anthropic.slice(0, 2)) expect(body).toEqual({ model: body.model, system: QUESTION[0].content, messages: [QUESTION[1]], temperature: 0.2, max_tokens: 30 });
    expect(anthropic[2]).not.toHaveProperty('temperature'); // the first that refuses one

    const google = onlyKey('google', [FAKES.google.answer('{}')]);
    await llmRouter.chat({ model: 'gemini-2.5-flash', ...call });
    expect(google[0].config).toEqual({ systemInstruction: QUESTION[0].content, temperature: 0.2, maxOutputTokens: 30 });

    // Its own server, with a model that happens to be called like one of OpenAI's
    const sent = [];
    const own = new OpenAIProvider('not-needed', { baseURL: 'http://ai.plant.local/v1', name: 'local' });
    own.client = { chat: { completions: { create: async (body) => { sent.push(body); return FAKES.openai.answer('{}'); } } } };
    await own.chat({ model: 'gpt-6-sol', ...call, tools: TOOLS, toolChoice: 'auto' });
    expect(sent[0]).toEqual({ model: 'gpt-6-sol', messages: QUESTION, temperature: 0.2, max_tokens: 30, tools: TOOLS, tool_choice: 'auto' });
  });

  /** A question Merlin looks up twice before it answers, as aiService runs it */
  async function lookUpTwice(name) {
    const { lookUp, answer } = FAKES[name];
    const replies = [lookUp(1), lookUp(2), answer('Nothing is open.')];
    const turns = structuredClone(replies);
    const sent = onlyKey(name, replies);
    const messages = [...QUESTION];
    const first = await llmRouter.chat({ model: MODEL_ASSIGNMENTS.cognitive, messages, tools: TOOLS, toolChoice: 'auto' });
    const { responseText } = await aiService._handleToolLoop(first, messages, TOOLS, { permissions: [] }, { maxRounds: 2 });
    expect(responseText).toBe('Nothing is open.');
    expect(sent).toHaveLength(3);
    return { sent, turns };
  }

  test('Claude gets its thinking back in a tool loop, and the same tools to the end', async () => {
    const { sent, turns } = await lookUpTwice('anthropic');
    const last = sent[2];
    expect(last.messages.filter(m => m.role === 'assistant').map(m => m.content)).toEqual([turns[0].content, turns[1].content]);
    expect(last.messages[2].content[0]).toMatchObject({ type: 'tool_result', tool_use_id: 'toolu_1' });
    // The last round has to answer: the tools are switched off, not taken away
    expect(sent.map(body => body.tool_choice.type)).toEqual(['auto', 'auto', 'none']);
    for (const body of sent) expect(body.tools).toEqual(sent[0].tools);
  });

  test('Gemini gets the signature of its call back, and the results together by name', async () => {
    const { sent } = await lookUpTwice('google');
    const [, call, results] = sent[1].contents;
    expect(call.role).toBe('model');
    expect(call.parts.map(part => part.thoughtSignature)).toEqual(['signed_1', undefined]);
    expect(results.parts.map(part => part.functionResponse.name)).toEqual(['query_data', 'get_line_context']);
    expect(results.parts.map(part => part.functionResponse.id)).toEqual(call.parts.map(part => part.functionCall.id));
    expect(sent[2].config.toolConfig).toEqual({ functionCallingConfig: { mode: 'NONE' } });
    expect(sent[2].config.tools).toEqual(sent[0].config.tools);
  });

  test('OpenAI gets its calls in its own shape, and no tools on the last round', async () => {
    const { sent } = await lookUpTwice('openai');
    expect(sent[1].messages[2]).toEqual({ role: 'assistant', content: null, tool_calls: [{ id: 'call_1', type: 'function', function: { name: 'query_data', arguments: JSON.stringify(ARGUMENTS) } }] });
    expect(sent[1].messages[3]).toMatchObject({ role: 'tool', tool_call_id: 'call_1' });
    expect(sent.map(body => !!body.tools)).toEqual([true, true, false]);
  });

  test('the test buttons ask the light model in the way it takes', async () => {
    const google = [];
    jest.spyOn(GeminiProvider.prototype, '_getClient').mockResolvedValue({ models: { generateContent: async (body) => { google.push(body); return FAKES.google.answer('Hi'); } } });
    const anthropic = jest.spyOn(AnthropicProvider.prototype, 'chat').mockResolvedValue({});
    for (const provider of ['google', 'anthropic']) {
      const res = await agent.post(`/api/ai/llm-config/provider/${provider}/test`).send({ apiKey: 'no-key' });
      expect(res.body.data).toEqual({ success: true, provider });
    }
    expect(google[0]).toMatchObject({ model: FALLBACK_MODELS.google.light, config: { thinkingConfig: { thinkingLevel: 'MINIMAL' } } });
    expect(anthropic.mock.calls[0][0].model).toBe(FALLBACK_MODELS.anthropic.light);
    jest.restoreAllMocks();
  });
});

describe('a model its provider has switched off', () => {
  const gone = () => Object.assign(new Error('404 The model `gpt-4o` does not exist or you do not have access to it.'), { status: 404, code: 'model_not_found' });
  const PLAIN = /no longer available.*administrator.*AI settings/;
  const chosen = { ...MODEL_ASSIGNMENTS };

  beforeEach(() => {
    llmRouter.providers.clear();
    const provider = new OpenAIProvider('no-key');
    provider.client = { chat: { completions: { create: async () => { throw gone(); } } } };
    llmRouter.providers.set('openai', provider);
  });
  afterEach(() => Object.assign(MODEL_ASSIGNMENTS, chosen));

  test('the person is told so, and who can put it right', async () => {
    const res = await agent.post('/api/ai/chat').send({ message: 'What is going on right now?' });
    expect(res.status).toBe(503);
    expect(res.body.code).toBe('AI_MODEL_UNAVAILABLE');
    expect(res.body.message).toMatch(PLAIN);

    const stream = await agent.post('/api/ai/chat/stream').send({ message: 'What is going on right now?' })
      .buffer(true).parse((r, done) => { let body = ''; r.on('data', (c) => { body += c; }); r.on('end', () => done(null, body)); });
    expect(stream.body).toMatch(/event: error\ndata: .*AI_MODEL_UNAVAILABLE/);
    expect(stream.body).toMatch(PLAIN);
  });

  test('it is not taken for an outage, which would stop the provider\'s other models too', async () => {
    for (let i = 0; i < 6; i++) {
      await expect(llmRouter.chat({ model: 'gpt-4o', messages: [] })).rejects.toMatchObject({ code: 'AI_MODEL_UNAVAILABLE' });
    }
    expect(llmRouter.getCircuitBreakerStatus().openai.state).toBe('CLOSED');
  });

  test('an administrator with one provider\'s key picks another, and the choice is kept', async () => {
    // As the screen sends it: every role, most of them naming a provider with no key
    const shown = (await agent.get('/api/ai/llm-config')).body.data.modelAssignments;
    const put = model => agent.put('/api/ai/llm-config/models').send({ assignments: { ...shown, cognitive: model } });
    const noTools = await put('gpt-6.2-sol');
    expect(noTools.status).toBe(400);
    expect(noTools.body.message).toMatch(/can't look up/);

    expect((await put('gpt-5.4')).status).toBe(200);
    expect(MODEL_ASSIGNMENTS.cognitive).toBe('gpt-5.4');
    const saved = (await MerlinLLMConfig.getConfig()).modelAssignments.toObject();
    expect(saved.cognitive).toBe('gpt-5.4');
    expect(saved.analysis).toBeUndefined(); // not chosen: it keeps following the default
  });
});

test('a change of model, and of an AI key, is in the audit log, without the key', async () => {
  llmRouter.providers.set('openai', { name: 'openai' });
  expect((await agent.put('/api/ai/llm-config/models').send({ assignments: { analysis: 'gpt-6-sol' } })).status).toBe(200);
  const key = 'sk-made-up-for-this-test-1234567890';
  expect((await agent.put('/api/ai/llm-config/provider/openai').send({ apiKey: key })).status).toBe(200);

  const { _id: entityId } = await MerlinLLMConfig.getConfig();
  let entries = [];
  const choice = () => entries.find(e => e.after?.assignments?.analysis === 'gpt-6-sol');
  const keyChange = () => entries.find(e => e.after?.provider === 'openai');
  for (let i = 0; i < 50 && !(choice() && keyChange()); i++) { // written after the answer is sent
    await new Promise(resolve => setTimeout(resolve, 50));
    entries = await AuditLog.find({ entityType: 'MerlinLLMConfig', entityId }).lean();
  }
  expect(choice()).toBeTruthy();
  expect(keyChange()).toBeTruthy();
  expect(JSON.stringify(entries)).not.toContain(key);
});
