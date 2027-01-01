// tests/merlinChat.test.js
// Merlin's chat as the app uses it (POST /api/ai/chat/stream), with a stand-in AI
// that costs nothing: it reads the question, looks data up with a tool, and answers.
// The tool only returns what the person's permissions allow.

const mongoose = require('mongoose');
const { startTestApp, stopTestApp, createAdminAgent, createAgentWithPermissions } = require('./helpers/testApp');
const { createLine, reportIssue } = require('./helpers/fixtures');
const { llmRouter } = require('../services/llm');
const LLMResponse = require('../services/llm/LLMResponse');
const conversationService = require('../services/conversationService');
const MerlinConversation = require('../models/MerlinConversation');
const MerlinMessage = require('../models/MerlinMessage');

let app;

/**
 * A stand-in AI provider. The intent step gets a plain status question; the answer
 * step first asks for the active issues, then answers with what the tool returned.
 */
function fakeProvider() {
  const toolReplies = [];
  const respond = fields => new LLMResponse({ usage: { promptTokens: 1, completionTokens: 1 }, model: 'gpt-6-sol', ...fields });
  return {
    toolReplies,
    providerName: 'openai',
    transformTools: tools => tools,
    chat: async ({ messages, tools }) => {
      if (messages[0].content.includes('classify user intent')) {
        return respond({ content: JSON.stringify({ intent: 'status_check', dataPlan: { collections: [], entities: { lines: [] } } }) });
      }
      const last = messages[messages.length - 1];
      if (last.role === 'tool') {
        toolReplies.push(JSON.parse(last.content));
        return respond({ content: 'Here is what is open right now.' });
      }
      if (!tools?.some(t => t.function.name === 'query_data')) return respond({ content: 'No tools offered.' });
      return respond({ toolCalls: [{ id: 'call_1', name: 'query_data', arguments: { collection: 'issues', filters: { status: 'active' } } }] });
    },
    chatStream: async function* () {},
    embed: async () => new Array(1536).fill(0),
    embedBatch: async texts => texts.map(() => new Array(1536).fill(0))
  };
}

/** The SSE events of a streamed reply, as [{ event, data }]. */
const events = text => text.split('\n\n').filter(Boolean).map((block) => {
  const event = block.match(/^event: (.*)$/m)?.[1];
  const data = block.match(/^data: (.*)$/m)?.[1];
  return { event, data: data ? JSON.parse(data) : null };
});

const ask = (agent, message) => agent.post('/api/ai/chat/stream').send({ message })
  .buffer(true).parse((res, done) => { let body = ''; res.on('data', (c) => { body += c; }); res.on('end', () => done(null, body)); });

beforeAll(async () => {
  app = await startTestApp();
  const admin = await createAdminAgent(app);
  const line = await createLine(admin, 'Line Chat');
  await reportIssue(admin, line._id, { description: 'Belt slipping' });
});

afterEach(() => llmRouter.providers.clear());
afterAll(stopTestApp);

describe('Merlin chat', () => {
  test('streams an answer after looking up the active issues', async () => {
    const provider = fakeProvider();
    llmRouter.registerProvider('openai', provider);
    const agent = await createAgentWithPermissions(app, ['ACCESS_AI_CHAT', 'VIEW_LINES'], { email: 'viewer@test.local' });

    const res = await ask(agent, 'What is going on right now?');
    expect(res.status).toBe(200);
    const list = events(res.body);
    const names = list.map(e => e.event);
    expect(names).toEqual(expect.arrayContaining(['status', 'risk_tier', 'tool_result', 'token', 'agent_metadata', 'done']));

    expect(provider.toolReplies[0].total).toBe(1);
    expect(provider.toolReplies[0].items[0].description).toBe('Belt slipping');
    const done = list.find(e => e.event === 'done').data;
    expect(done.fullText).toContain('Here is what is open right now.');
    expect(done.context.toolResults[0].toolName).toBe('query_data');
  });

  test('the tool returns nothing a person may not see', async () => {
    const provider = fakeProvider();
    llmRouter.registerProvider('openai', provider);
    const agent = await createAgentWithPermissions(app, ['ACCESS_AI_CHAT'], { email: 'chat.only@test.local' });

    const res = await ask(agent, 'What is going on right now?');
    expect(res.status).toBe(200);
    expect(provider.toolReplies[0].error).toMatch(/Insufficient permissions/);
    expect(JSON.stringify(provider.toolReplies)).not.toContain('Belt slipping');
  });

  // OpenAI refuses an image it can't fetch, and the whole question with it: a photo on this
  // server's disk or in its S3 has a path, not a web address
  test('a note with a photo is read; only a photo with a web address goes with the question', async () => {
    const line = await mongoose.model('Line').findOne({ name: 'Line Chat' });
    const issue = await mongoose.model('Issue').findOne({ line: line._id });
    const by = (await mongoose.model('User').findOne())._id;
    issue.workNotes.push({ text: 'Splice was crooked, see the photo', createdBy: by, photo: { url: '/uploads/staysolved-issues/a.jpg' } });
    issue.workNotes.push({ text: 'Splice put straight', createdBy: by, photo: { url: 'https://res.cloudinary.com/x/b.jpg' } });
    await issue.save();

    const questions = [];
    const provider = fakeProvider();
    const chat = provider.chat;
    provider.chat = async (params) => {
      if (params.messages[0].content.includes('classify user intent')) {
        return new LLMResponse({ content: JSON.stringify({ intent: 'troubleshooting', keywords: ['splice'], dataPlan: { collections: ['issues'], entities: { lines: ['Line Chat'] } } }) });
      }
      questions.push(params.messages);
      return chat(params);
    };
    llmRouter.registerProvider('openai', provider);
    const agent = await createAgentWithPermissions(app, ['ACCESS_AI_CHAT', 'VIEW_LINES'], { email: 'photos@test.local' });
    await ask(agent, 'The splice on Line Chat is crooked again, what was done before?');

    const sent = JSON.stringify(questions[0]);
    expect(sent).toContain('Splice was crooked');
    const images = questions[0].flatMap(m => (Array.isArray(m.content) ? m.content : [])).filter(b => b.type === 'image_url');
    expect(images.map(b => b.image_url.url)).toEqual(['https://res.cloudinary.com/x/b.jpg']);
  });

  test('what an administrator wrote for Merlin goes with the question, to the roles it is for', async () => {
    const entry = { category: 'operations', lastEditedBy: (await mongoose.model('User').findOne())._id };
    await mongoose.model('PulseKnowledge').create([
      { ...entry, key: 'for_all', title: 'Oven', content: 'The oven needs 40 minutes to heat.' },
      { ...entry, key: 'for_managers', title: 'Budget', content: 'Spare parts over 500 dollars need approval.', includeFor: ['plant_manager'] }
    ]);
    require('../services/merlinKnowledgeLoader').invalidateCache();
    const prompts = [];
    const provider = fakeProvider();
    const chat = provider.chat;
    provider.chat = async (params) => { prompts.push(params.messages[0].content); return chat(params); };
    llmRouter.registerProvider('openai', provider);
    const agent = await createAgentWithPermissions(app, ['ACCESS_AI_CHAT', 'VIEW_LINES'], { email: 'knowledge@test.local' });
    await ask(agent, 'What is going on right now?');

    const answered = prompts.find(p => p.includes('EVIDENCE'));
    expect(answered).toContain('The oven needs 40 minutes to heat.');
    expect(answered).not.toContain('Spare parts over 500 dollars');
  });

  // (this database, like every install's own MongoDB, has no search by meaning)
  test('what Merlin is asked to remember is found again, by its words', async () => {
    llmRouter.registerProvider('openai', fakeProvider());
    const memoryService = require('../services/memoryService');
    await memoryService.remember({ type: 'learning', content: 'The splice table on Line Chat was realigned on Nov 2', importance: 4 });
    const found = await memoryService.recall('film breaks at the splice table');
    expect(found.map(memory => memory.content)).toEqual(['The splice table on Line Chat was realigned on Nov 2']);
  });

  test('a question goes into the person\'s own conversation only, by either way of asking', async () => {
    const provider = fakeProvider();
    llmRouter.registerProvider('openai', provider);
    const owner = await createAgentWithPermissions(app, ['ACCESS_AI_CHAT'], { email: 'chat.owner@test.local', roleKey: 'chat_person' });
    const other = await createAgentWithPermissions(app, ['ACCESS_AI_CHAT'], { email: 'chat.other@test.local', roleKey: 'chat_person' });
    const conversationId = (await owner.post('/api/ai/conversations')).body.data._id;
    const kept = () => MerlinMessage.countDocuments({ conversationId });

    for (const path of ['/api/ai/chat', '/api/ai/chat/stream']) {
      const refused = await other.post(path).send({ message: 'What did they ask?', conversationId });
      expect([path, refused.status]).toEqual([path, 404]);
      expect([path, (await other.post(path).send({ message: 'What did they ask?', conversationId: 'not-an-id' })).status]).toEqual([path, 400]);
    }
    expect(await kept()).toBe(0);

    expect((await owner.post('/api/ai/chat').send({ message: 'What is going on right now?', conversationId })).status).toBe(200);
    expect(await kept()).toBe(2);
  });

  // A model that thinks can use up its limit before it writes a word
  test('an empty answer to the summary job leaves the conversation as it was', async () => {
    llmRouter.registerProvider('openai', { ...fakeProvider(), chat: async () => new LLMResponse({ content: '' }) });
    const conversation = await MerlinConversation.create({ userId: new mongoose.Types.ObjectId(), runningSummary: 'The belt on Line 3 slips.' });
    await MerlinMessage.create(Array.from({ length: 10 }, (_, i) => ({ conversationId: conversation._id, role: i % 2 ? 'assistant' : 'user', content: `Message ${i}` })));

    await conversationService.summarizeIfNeeded(conversation._id);
    expect((await MerlinConversation.findById(conversation._id)).runningSummary).toBe('The belt on Line 3 slips.');
    expect(await MerlinMessage.countDocuments({ conversationId: conversation._id, isSummarized: true })).toBe(0);
  });
});
