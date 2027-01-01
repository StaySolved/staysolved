// tests/localAI.test.js
// Merlin on the plant's own AI server: any server that speaks the OpenAI API.
// A stand-in server on this machine plays Ollama: it records what it is asked and answers
// like one. With AI_BASE_URL set it must be the only AI Merlin uses, even with a cloud key
// still in .env, because the promise is that no plant data leaves the building.

const http = require('http');

const MAIN_MODEL = 'plant-model:32b';
const LIGHT_MODEL = 'plant-model:7b';
const EMBEDDING_MODEL = 'plant-embed';
const EMBEDDING_SIZE = 8;
const SETTINGS = ['AI_BASE_URL', 'AI_MODEL', 'AI_MODEL_LIGHT', 'AI_MODEL_EMBEDDING', 'AI_EMBEDDING_DIMENSIONS', 'OPENAI_API_KEY'];

let app;
let admin;
let helper;
let fake;
const asked = [];           // every request the stand-in server got: { path, body }
let embeddingSize = EMBEDDING_SIZE;

/** What an OpenAI-compatible server sends back for a chat */
function chatAnswer(body) {
  const first = String(body.messages[0]?.content || '');
  const last = body.messages[body.messages.length - 1];
  let message = { role: 'assistant', content: 'No tools offered.' };
  let finish = 'stop';
  if (first.includes('classify user intent')) {
    message.content = JSON.stringify({ intent: 'status_check', dataPlan: { collections: [], entities: { lines: [] } } });
  } else if (last.role === 'tool') {
    message.content = 'One problem is open: the belt is slipping on Line Local.';
  } else if (body.tools?.some(t => t.function.name === 'query_data')) {
    message = { role: 'assistant', content: null, tool_calls: [{ id: 'call_1', type: 'function', function: { name: 'query_data', arguments: JSON.stringify({ collection: 'issues', filters: { status: 'active' } }) } }] };
    finish = 'tool_calls';
  }
  return { message, finish };
}

function startFakeServer() {
  const server = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (chunk) => { raw += chunk; });
    req.on('end', () => {
      const body = raw ? JSON.parse(raw) : {};
      asked.push({ path: req.url, body, authorization: req.headers.authorization });
      // A model that is stuck: no answer (the test's client gives up long before this)
      if (req.url.startsWith('/stuck/')) return setTimeout(() => res.end('{}'), 3000);
      if (req.url === '/v1/embeddings') {
        const inputs = Array.isArray(body.input) ? body.input : [body.input];
        res.setHeader('Content-Type', 'application/json');
        return res.end(JSON.stringify({ object: 'list', model: body.model, data: inputs.map((_, index) => ({ object: 'embedding', index, embedding: new Array(embeddingSize).fill(0.5) })), usage: { prompt_tokens: 1, total_tokens: 1 } }));
      }
      if (req.url !== '/v1/chat/completions') { res.statusCode = 404; return res.end('{}'); }
      const { message, finish } = chatAnswer(body);
      const usage = { prompt_tokens: 3, completion_tokens: 5, total_tokens: 8 };
      if (body.stream) {
        res.setHeader('Content-Type', 'text/event-stream');
        const chunk = (delta, finishReason = null) => res.write(`data: ${JSON.stringify({ id: 'c1', object: 'chat.completion.chunk', model: body.model, choices: [{ index: 0, delta, finish_reason: finishReason }] })}\n\n`);
        chunk({ role: 'assistant', content: '' });
        for (const word of String(message.content || '').split(/(?<= )/)) chunk({ content: word });
        chunk({}, finish);
        res.write(`data: ${JSON.stringify({ id: 'c1', object: 'chat.completion.chunk', model: body.model, choices: [], usage })}\n\n`);
        res.write('data: [DONE]\n\n');
        return res.end();
      }
      res.setHeader('Content-Type', 'application/json');
      return res.end(JSON.stringify({ id: 'c1', object: 'chat.completion', model: body.model, choices: [{ index: 0, message, finish_reason: finish }], usage }));
    });
  });
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(server)));
}

const ask = (agent, message) => agent.post('/api/ai/chat/stream').send({ message })
  .buffer(true).parse((res, done) => { let body = ''; res.on('data', (c) => { body += c; }); res.on('end', () => done(null, body)); });
const chats = () => asked.filter(call => call.path === '/v1/chat/completions');

beforeAll(async () => {
  fake = await startFakeServer();
  process.env.AI_BASE_URL = `http://127.0.0.1:${fake.address().port}/v1/`;
  process.env.AI_MODEL = MAIN_MODEL;
  process.env.AI_MODEL_LIGHT = LIGHT_MODEL;
  process.env.AI_MODEL_EMBEDDING = EMBEDDING_MODEL;
  process.env.AI_EMBEDDING_DIMENSIONS = String(EMBEDDING_SIZE);
  helper = require('./helpers/testApp');
  // A cloud key left in .env: it must never be used
  process.env.OPENAI_API_KEY = 'sk-a-cloud-key-that-must-not-be-used';
  app = await helper.startTestApp();
  admin = await helper.createAdminAgent(app);
  const { createLine, reportIssue } = require('./helpers/fixtures');
  const line = await createLine(admin, 'Line Local');
  await reportIssue(admin, line._id, { description: 'Belt slipping' });
});

afterAll(async () => {
  for (const key of SETTINGS) delete process.env[key];
  await helper.stopTestApp();
  await new Promise(resolve => fake.close(resolve));
});

test('the plant\'s own server is the only AI, even with a cloud key in .env', async () => {
  const { llmRouter, localAI, reinitProvider } = require('../services/llm');
  expect(llmRouter.getRegisteredProviders()).toEqual(['local']);
  expect(localAI).toMatchObject({ model: MAIN_MODEL, lightModel: LIGHT_MODEL, embeddingModel: EMBEDDING_MODEL, problem: null });
  expect(localAI.address).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/v1$/);

  // A key saved later in the app's AI settings changes nothing
  reinitProvider('openai', 'sk-saved-in-the-app');
  expect(llmRouter.getRegisteredProviders()).toEqual(['local']);

  const settings = (await admin.get('/api/plant-settings')).body.data.settings;
  expect(settings.aiAvailable).toBe(true);
  expect(settings.modules.merlin).toBe(true);
});

test('a question is answered by the local model, which looks the data up with a tool', async () => {
  asked.length = 0;
  const reply = await ask(admin, 'What is open right now?');
  expect(reply.status).toBe(200);
  expect(reply.body).toContain('belt is slipping on Line Local');

  // Every call went to the plant's server, to the models it named
  expect(chats().length).toBeGreaterThanOrEqual(2);
  for (const call of chats()) expect([MAIN_MODEL, LIGHT_MODEL]).toContain(call.body.model);
  // The quick job (reading the intent) went to the light model, the answer to the main one
  expect(chats().find(call => String(call.body.messages[0].content).includes('classify user intent')).body.model).toBe(LIGHT_MODEL);
  expect(chats().some(call => call.body.model === MAIN_MODEL)).toBe(true);
  // The tool's result came back to the model, with the issue in it
  const withTool = chats().find(call => call.body.messages.some(m => m.role === 'tool'));
  expect(JSON.stringify(withTool.body.messages)).toContain('Belt slipping');
  // Nothing OpenAI-only is sent to another server
  for (const call of chats()) {
    expect(call.body).toMatchObject({ max_tokens: expect.any(Number), temperature: expect.any(Number) });
    for (const field of ['user', 'max_completion_tokens', 'reasoning_effort']) expect(call.body).not.toHaveProperty(field);
    expect(call.body.messages[0].role).toBe('system');
  }
});

test('search by meaning uses the local embedding model and its own vector size', async () => {
  const embeddingService = require('../services/embeddingService');
  const { EMBEDDING_CONFIG } = require('../config/aiChatConstants');
  expect(EMBEDDING_CONFIG).toMatchObject({ MODEL: EMBEDDING_MODEL, DIMENSIONS: EMBEDDING_SIZE });
  expect(embeddingService.canEmbed()).toBe(true);

  asked.length = 0;
  const vector = await embeddingService.generateEmbedding('worn infeed guide');
  expect(vector).toHaveLength(EMBEDDING_SIZE);
  const call = asked.find(c => c.path === '/v1/embeddings');
  expect(call.body.model).toBe(EMBEDDING_MODEL);
  expect(call.body.dimensions).toBeUndefined();   // other servers may refuse it

  // A model that returns another size than the setting says: dropped, never stored
  embeddingSize = 5;
  expect(await embeddingService.generateEmbedding('film break')).toBeNull();
  expect(await embeddingService.generateEmbeddingsBatch(['a', 'b'])).toEqual([]);
  embeddingSize = EMBEDDING_SIZE;
});

test('the script that embeds issues from before runs on the plant\'s own model, and says so when the vectors are of the wrong size', async () => {
  const mongoose = require('mongoose');
  const Issue = require('../models/Issue');
  const IssueEmbedding = require('../models/IssueEmbedding');
  const { runScript } = require('./helpers/runScript');
  const old = ['Film break', 'Seal leak'].map(description => ({ _id: new mongoose.Types.ObjectId(), description, status: 'resolved', resolution: { rootCause: 'worn_guide' }, deletedAt: null, createdAt: new Date() }));
  await Issue.collection.insertMany(old);
  // (no cloud key: the script once asked for one whatever else was set)
  const env = { OPENAI_API_KEY: '' };

  // Another size than AI_EMBEDDING_DIMENSIONS says: nothing is stored, and nothing is called done
  embeddingSize = 5;
  const wrong = await runScript('scripts/backfillEmbeddings.js', { env });
  embeddingSize = EMBEDDING_SIZE;
  expect(wrong.output).toContain('0 issues embedded, 2 failed');
  expect(await IssueEmbedding.countDocuments({})).toBe(0);

  asked.length = 0;
  const done = await runScript('scripts/backfillEmbeddings.js', { env });
  expect(done.output).toContain('Done! 2 issues embedded, 0 failed');
  expect(done.code).toBe(0);
  expect(asked.filter(call => call.path === '/v1/embeddings').map(call => [call.body.model, call.body.input.length])).toEqual([[EMBEDDING_MODEL, 2]]);
  const kept = await IssueEmbedding.find({ issue: { $in: old.map(issue => issue._id) } }).lean();
  expect(kept.map(one => [one.status, one.embedding.length])).toEqual([['resolved', EMBEDDING_SIZE], ['resolved', EMBEDDING_SIZE]]);

  expect((await runScript('scripts/backfillEmbeddings.js', { env })).output).toContain('Nothing to do');
}, 120000);

test('a server that stops answering is given up on at the deadline, once', async () => {
  const OpenAIProvider = require('../services/llm/OpenAIProvider');
  const stuck = new OpenAIProvider('not-needed', { baseURL: `http://127.0.0.1:${fake.address().port}/stuck/v1`, name: 'local', timeoutMs: 300 });
  asked.length = 0;
  const started = Date.now();
  // (the client says "Request timed out." when it gives up; under Jest its abort is not
  // recognised as one, so it says "Connection error.": either way it gave up, once, in time)
  await expect(stuck.chat({ model: MAIN_MODEL, messages: [{ role: 'user', content: 'Hello?' }] })).rejects.toThrow(/timed out|connection error/i);
  expect(Date.now() - started).toBeLessThan(2000);
  expect(asked.filter(call => call.path.startsWith('/stuck/'))).toHaveLength(1);   // no second try
});

describe('the settings', () => {
  const { localAIConfig, embeddingDimensions, safeAddress } = require('../services/llm/localAI');

  test('nothing is set: no local server', () => {
    expect(localAIConfig({})).toBeNull();
    expect(embeddingDimensions({})).toBe(1536);
  });

  test('one model does every job unless others are named', () => {
    expect(localAIConfig({ AI_BASE_URL: 'http://ai.plant.local:11434/v1', AI_MODEL: 'qwen' }))
      .toMatchObject({ baseURL: 'http://ai.plant.local:11434/v1', strong: 'qwen', light: 'qwen', embedding: null, vision: null, problem: null });
  });

  test('an address with no model, or something that is not an address, is said plainly', () => {
    expect(localAIConfig({ AI_BASE_URL: 'http://ai.plant.local/v1' }).problem).toMatch(/AI_MODEL/);
    expect(localAIConfig({ AI_BASE_URL: 'ai.plant.local', AI_MODEL: 'qwen' }).problem).toMatch(/http/);
    expect(embeddingDimensions({ AI_EMBEDDING_DIMENSIONS: 'lots' })).toBe(1536);
    expect(embeddingDimensions({ AI_EMBEDDING_DIMENSIONS: '768' })).toBe(768);
  });

  test('one call may take five minutes unless the plant says otherwise', () => {
    expect(localAIConfig({ AI_BASE_URL: 'http://ai/v1', AI_MODEL: 'qwen' }).timeoutMs).toBe(300000);
    expect(localAIConfig({ AI_BASE_URL: 'http://ai/v1', AI_MODEL: 'qwen', AI_TIMEOUT_SECONDS: '45' }).timeoutMs).toBe(45000);
    expect(localAIConfig({ AI_BASE_URL: 'http://ai/v1', AI_MODEL: 'qwen', AI_TIMEOUT_SECONDS: 'soon' }).timeoutMs).toBe(300000);
  });

  test('a password in the address never reaches a log or a screen', () => {
    expect(safeAddress('http://user:secret@ai.plant.local:8000/v1/')).toBe('http://ai.plant.local:8000/v1');
  });
});
