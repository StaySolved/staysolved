// tests/demoMode.test.js
// The public demo site (DEMO_MODE=true): no AI provider is ever called, the plant's
// setup, accounts and the history it was loaded with are view-only, uploads are
// refused, and email and Telegram stay off. A meeting copy (DEMO_MEETING) is not view only.

const { startTestApp, stopTestApp, createAdminAgent } = require('./helpers/testApp');
const { createLine, reportIssue, createResolutionOptions, reportRequest, ensureProblem } = require('./helpers/fixtures');

let app;
let agent;
let line;
let options;

const { llmRouter } = require('../services/llm');
const LLMResponse = require('../services/llm/LLMResponse');
const AnthropicProvider = require('../services/llm/AnthropicProvider');

/** A stand-in AI provider that counts its calls and costs nothing. */
function fakeProvider() {
  const calls = [];
  const response = () => new LLMResponse({
    content: '{"summary":"test"}', toolCalls: [], usage: { promptTokens: 1, completionTokens: 1 }, model: 'gpt-6-luna'
  });
  return {
    calls,
    providerName: 'openai',
    transformTools: tools => tools,
    chat: async () => { calls.push('chat'); return response(); },
    chatStream: async function* () { calls.push('chatStream'); yield* []; },
    embed: async () => { calls.push('embed'); return new Array(1536).fill(0); },
    embedBatch: async texts => { calls.push('embedBatch'); return texts.map(() => new Array(1536).fill(0)); }
  };
}

const issueId = res => (res.body.data.issue || res.body.data)._id;

// Issue analysis and embeddings run in the background after the response
const settle = () => new Promise(resolve => setTimeout(resolve, 1500));

beforeAll(async () => {
  app = await startTestApp();
  agent = await createAdminAgent(app);
  line = await createLine(agent, 'Line Demo');
  options = await createResolutionOptions(agent);
});

afterAll(async () => {
  delete process.env.DEMO_MODE;
  llmRouter.providers.clear();
  await stopTestApp();
});

describe('AI', () => {
  test('outside demo mode, reporting an issue calls the AI provider (the check below means something)', async () => {
    const provider = fakeProvider();
    llmRouter.registerProvider('openai', provider);
    expect((await reportIssue(agent, line._id, { description: 'Control issue' })).status).toBe(201);
    await settle();
    expect(provider.calls.length).toBeGreaterThan(0);
    llmRouter.providers.clear();
  });

  test('in demo mode no AI provider is called when issues are reported, noted and resolved', async () => {
    process.env.DEMO_MODE = 'true';
    const provider = fakeProvider();
    llmRouter.registerProvider('openai', provider);
    expect(llmRouter.getRegisteredProviders()).toEqual([]);

    const created = await reportIssue(agent, line._id, { description: 'Demo issue' });
    expect(created.status).toBe(201);
    const id = issueId(created);
    const base = `/api/lines/${line._id}/issues/${id}`;
    expect((await agent.put(base).send({ status: 'in_progress' })).status).toBe(200);
    expect((await agent.post(`${base}/work-notes`).field('text', 'Checked the belt')).status).toBe(200);
    expect((await agent.put(base).send({
      status: 'resolved',
      resolution: { rootCause: options.rootCause, actionsTaken: [options.actionTaken] }
    })).status).toBe(200);
    await settle();

    expect(provider.calls).toEqual([]);
    const settings = await agent.get('/api/plant-settings');
    expect(settings.body.data.settings.aiAvailable).toBe(false);
    // Merlin stays on, showing recorded answers (services/demoService.js)
    expect(settings.body.data.settings.demoMode).toBe(true);
    expect(settings.body.data.settings.modules.merlin).toBe(true);
  });
});

describe('view-only setup and accounts', () => {
  beforeAll(() => { process.env.DEMO_MODE = 'true'; });

  test.each([
    ['put', '/api/plant-settings/plant', { plantName: 'Changed' }],
    ['put', '/api/plant-settings/modules', { modules: { safety: true } }],
    ['post', '/api/users', { name: 'New', email: 'new@test.local' }],
    ['post', '/api/rbac/roles', { name: 'New role' }],
    ['put', '/api/ai/llm-config/provider/openai', { apiKey: 'x' }],
    ['post', '/api/ai/llm-config/provider/openai/test', {}],
    ['post', '/api/ai/knowledge', { title: 'x' }],
    ['post', '/api/auth/change-password', { currentPassword: 'a', newPassword: 'b' }],
    ['post', '/api/auth/admin-reset-password', { userId: 'x' }],
    ['post', '/api/setup/first-admin', {}]
  ])('%s %s is refused', async (method, url, body) => {
    const res = await agent[method](url).send(body);
    expect(res.status).toBe(403);
    expect(res.body.code || res.body.error?.code).toBe('DEMO_LOCKED');
  });

  test('many wrong passwords from other visitors don\'t lock a demo role', async () => {
    const User = require('../models/User');
    await createAdminAgent(app, { email: 'shared-role@test.local' });
    // As if visitors on other addresses had sent 60 wrong passwords just now
    await User.updateOne({ email: 'shared-role@test.local' }, { loginAttempts: 60, lastLoginAttempt: new Date() });
    const res = await require('supertest')(app).post('/api/auth/login').send({ email: 'shared-role@test.local', password: 'Test-Pass-123!' });
    expect(res.status).toBe(200);
  });

  test('reading settings and signing in still work', async () => {
    const settings = await agent.get('/api/plant-settings');
    expect(settings.status).toBe(200);
    // The client hides what the lock refuses
    expect(settings.body.data.settings.demoLocked).toBe(true);
    const visitor = await createAdminAgent(app, { email: 'visitor@test.local' }).catch(e => e);
    expect(visitor).not.toBeInstanceOf(Error);
  });
});

describe('the shared plant', () => {
  beforeAll(() => { process.env.DEMO_MODE = 'true'; });

  test.each([
    ['post', '/api/lines', { name: 'Line 9' }],
    ['put', '/api/lines/:line', { name: 'Renamed' }],
    ['delete', '/api/lines/:line', {}],
    ['put', '/api/lines/:line/setup-sheet/standard', { answers: {} }],
    ['post', '/api/lines/:line/setup-sheet/deviations', { field: 'x', value: 1, reason: 'x' }],
    ['post', '/api/tooling', { name: 'Die X' }],
    ['post', '/api/products', { productName: 'X' }],
    ['post', '/api/problems', { name: 'X' }],
    ['post', '/api/resolution/root-causes', { key: 'x', label: 'X' }],
    // (writing a check's plan is set-up; doing a check is allowed)
    ['post', '/api/checks/plans', { name: 'X' }],
    ['put', '/api/checks/plans/0123456789abcdef01234567', { name: 'X' }],
    ['put', '/api/setup-sheets/kinds/0123456789abcdef01234567', { settings: [] }],
    ['post', '/api/asset-tree', { name: 'X' }],
    // Everything not on the allowed list, including modules and admin tools
    ['post', '/api/help/admin/articles', { title: 'X' }],
    ['post', '/api/kaizen', { title: 'X' }],
    // (who is told, and where the plant's channels send to, are set-up)
    ['post', '/api/tell/rules', { name: 'X', event: 'call.reported', channels: ['plant'] }],
    ['put', '/api/tell/channels/slack', { url: 'https://example.com/hook' }],
    ['post', '/api/tell/channels/slack/test', {}],
    ['put', '/api/tell/on-call', {}],
    // (visitors share a few sign-ins, so no view of a page is kept on the demo)
    ['put', '/api/views/last', { page: '/issue-analytics', query: 'range=90' }],
    ['post', '/api/views', { page: '/issue-analytics', name: 'Mine', query: 'range=90' }],
    ['post', '/api/ai/chat', { message: 'x' }],
    ['post', '/api/ai/knowledge/seed', {}],
    ['post', '/api/asset-tree/import', { rows: [{ name: 'Area 51', type: 'Area' }] }],
    ['put', '/api/lines/order', {}],
    ['post', '/api/Tooling', { name: 'Case trick' }]
  ])('%s %s is refused', async (method, url, body) => {
    const res = await agent[method](url.replace(':line', line._id)).send(body);
    expect(res.status).toBe(403);
    expect(res.body.code || res.body.error?.code).toBe('DEMO_LOCKED');
  });

  describe('the history the demo was loaded with', () => {
    const runs = () => require('mongoose').connection.db.collection('simulator_runs');
    let closedBefore;
    let endedBefore;

    beforeAll(async () => {
      // An issue and a changeover closed before the plant was loaded
      const created = await reportIssue(agent, line._id, { description: 'Seed issue' });
      closedBefore = issueId(created);
      await agent.put(`/api/lines/${line._id}/issues/${closedBefore}`).send({ status: 'in_progress' });
      await agent.put(`/api/lines/${line._id}/issues/${closedBefore}`).send({
        status: 'resolved', resolution: { rootCause: options.rootCause, actionsTaken: [options.actionTaken] }
      });
      await require('mongoose').model('ChangeoverExecution').collection.insertOne({
        changeoverId: 'CHG-20260101-LINE-DEMO', lineId: line._id, status: 'completed', actualCompletion: new Date(Date.now() - 60000)
      });
      // A run that ended before the plant was loaded
      endedBefore = (await require('mongoose').model('Run').create({
        line: line._id, state: 'ended', number: 'B-0001', startedAt: new Date(Date.now() - 7200000), endedAt: new Date(Date.now() - 3600000)
      }))._id;
      await runs().insertOne({ pack: 'cookie', startedAt: new Date(), finishedAt: new Date() });
    });

    afterAll(async () => { await runs().deleteMany({}); });

    test('is view only', async () => {
      const base = `/api/lines/${line._id}/issues/${closedBefore}`;
      const attempts = [
        () => agent.put(`${base}/edit`).send({ description: 'Changed' }),
        () => agent.delete(base),
        () => agent.put(base).send({ status: 'open' }),
        () => agent.post(`${base}/work-notes`).field('text', 'Note'),
        () => agent.put(`/api/quality/issues/${closedBefore}/disposition`).send({ status: 'scrap' }),
        () => agent.put('/api/changeovers/CHG-20260101-LINE-DEMO').send({ notes: 'x' }),
        () => agent.delete('/api/changeovers/CHG-20260101-LINE-DEMO'),
        // A run that ended before the plant was loaded cannot be corrected
        () => agent.put(`/api/runs/${endedBefore}`).send({ number: 'B-0002', reason: 'Changed by a visitor' })
      ];
      for (const attempt of attempts) {
        const res = await attempt();
        expect(res.status).toBe(403);
        expect(JSON.stringify(res.body)).toContain('history is view only');
      }
    });

    // Express reads "%36" as the 6 it stands for, after the lock has looked at the address
    test('is view only whatever way its id is written', async () => {
      const coded = id => `%${String(id).charCodeAt(0).toString(16)}${String(id).slice(1)}`;
      const base = `/api/lines/${line._id}/issues/${coded(closedBefore)}`;
      for (const attempt of [
        () => agent.delete(base),
        () => agent.put(`${base}/resolution`).send({ reason: 'Changed by a visitor' }),
        () => agent.put(`/api/runs/${coded(endedBefore)}`).send({ number: 'B-0002', reason: 'Changed by a visitor' }),
        () => agent.delete(`/api/changeovers/${coded('CHG-20260101-LINE-DEMO')}`)
      ]) {
        const res = await attempt();
        expect([res.status, res.body.code]).toEqual([403, 'DEMO_LOCKED']);
      }
      // One that cannot be decoded reaches nothing: Express refuses it before the route runs
      expect((await agent.delete(`/api/lines/${line._id}/issues/%`)).body.status).toBe('error');
      expect(await require('mongoose').model('Issue').exists({ _id: closedBefore })).toBeTruthy();
    });

    test('the plant\'s settings say when the history ends, so screens hide what it refuses', async () => {
      const settings = await agent.get('/api/plant-settings');
      const before = new Date(settings.body.data.settings.demoHistoryBefore);
      const run = await runs().findOne({});
      expect(before.getTime()).toBe(run.startedAt.getTime());
    });

    test('issues reported and closed since still work', async () => {
      const created = await reportIssue(agent, line._id, { description: 'Visitor issue' });
      expect(created.status).toBe(201);
      const base = `/api/lines/${line._id}/issues/${issueId(created)}`;
      expect((await agent.put(base).send({ status: 'in_progress' })).status).toBe(200);
      expect((await agent.put(base).send({
        status: 'resolved', resolution: { rootCause: options.rootCause, actionsTaken: [options.actionTaken] }
      })).status).toBe(200);
      expect((await agent.post(`${base}/work-notes`).field('text', 'Checked again')).status).toBe(200);
    });

    test('a visitor works changeovers, but the plant\'s list of kinds is set-up: view only', async () => {
      expect((await agent.get('/api/changeovers/kinds')).status).toBe(200);
      const refused = await agent.post('/api/changeovers/kinds').send({ name: 'Visitor kind', kind: 'inside' });
      expect([refused.status, refused.body.code]).toEqual([403, 'DEMO_LOCKED']);
      // (Express takes capitals to the same route)
      const capitals = await agent.post('/api/changeovers/KINDS').send({ name: 'Visitor kind', kind: 'inside' });
      expect([capitals.status, capitals.body.code]).toEqual([403, 'DEMO_LOCKED']);
      const kind = (await agent.get('/api/changeovers/kinds')).body.data.kinds[0];
      expect((await agent.delete(`/api/changeovers/kinds/${kind._id}`)).body.code).toBe('DEMO_LOCKED');
      // A changeover itself is everyday work
      const scheduled = await agent.post('/api/changeovers').send({ lineId: line._id, kindId: kind._id, scheduledStart: new Date(Date.now() + 3600000).toISOString() });
      expect(scheduled.status).toBe(201);
      const id = scheduled.body.data.changeover.changeoverId;
      expect((await agent.post(`/api/changeovers/${id}/start`).send({})).status).toBe(200);
      expect((await agent.post(`/api/changeovers/${id}/abandon`).send({ reason: 'Tried by a visitor' })).status).toBe(200);
    });

    test('what a line is making can be started, ended and corrected by a visitor: it is everyday work', async () => {
      const started = await agent.post('/api/runs').send({ lineId: line._id, number: 'B-0100' });
      expect(started.status).toBe(201);
      const id = started.body.data._id;
      expect((await agent.post(`/api/runs/${id}/lots`).send({ note: 'New roll of film' })).status).toBe(200);
      expect((await agent.post(`/api/runs/${id}/end`)).status).toBe(200);
      expect((await agent.put(`/api/runs/${id}`).send({ number: 'B-0101', reason: 'Typed it wrong' })).status).toBe(200);
    });

    test('a visitor adds an action and marks it done: it is everyday work', async () => {
      const added = await agent.post('/api/actions').send({ what: 'Check the guard on the depositor', due: { date: '2099-01-01' } });
      expect(added.status).toBe(201);
      expect((await agent.post(`/api/actions/${added.body.data._id}/done`).send({})).status).toBe(200);
    });
  });
});

describe('Merlin\'s recorded answers', () => {
  test('dates move forward by whole weeks, written the same way', () => {
    const { shiftDates } = require('../services/demoService');
    const recordedAt = '2026-11-20T15:00:00Z';
    expect(shiftDates('Week of Nov 2, last done on October 24, 2026, due Dec 29', 1, recordedAt))
      .toBe('Week of Nov 9, last done on October 31, 2026, due Jan 5');
    expect(shiftDates('"weekStarting":"2026-11-09","at":"2026-11-12T14:05:00.000Z"', 2, recordedAt))
      .toBe('"weekStarting":"2026-11-23","at":"2026-11-26T14:05:00.000Z"');
    expect(shiftDates('Sept 28, May 5th, on Monday', 1, recordedAt)).toBe('Oct 5, May 12th, on Monday');
    // A December date recorded in January is from the December before
    expect(shiftDates('Dec 28', 1, '2027-01-05T15:00:00Z')).toBe('Jan 4');
    expect(shiftDates('Nov 2', 0, recordedAt)).toBe('Nov 2');
  });
});

describe('uploads, email and Telegram', () => {
  beforeAll(() => { process.env.DEMO_MODE = 'true'; });

  test('a report with a photo is refused, the same report without one works', async () => {
    await ensureProblem('Photo issue');
    const withPhoto = reportRequest(agent, line._id, { description: 'Photo issue' })
      .attach('images', Buffer.from('fake image'), 'photo.jpg');
    const refused = await withPhoto;
    expect(refused.status).toBe(403);
    expect(JSON.stringify(refused.body)).toContain('Photo uploads are off on the demo');

    const plain = await reportIssue(agent, line._id, { description: 'Photo issue', additionalComments: 'No photo' });
    expect(plain.status).toBe(201);
    expect((plain.body.data.issue || plain.body.data).additionalComments).toBe('No photo');
  });

  test('email and Telegram stay off even when configured', async () => {
    process.env.TELEGRAM_BOT_TOKEN = 'not-a-real-token';
    process.env.TELEGRAM_CHAT_ID = '1';
    const telegram = require('../services/telegramService');
    const email = require('../services/emailService');
    expect(await telegram.initialize()).toBe(false);
    expect(telegram.isEnabled).toBe(false);
    expect(await email.initialize()).toBe(false);
    expect(email.isEnabled).toBe(false);
    process.env.TELEGRAM_BOT_TOKEN = '';
    process.env.TELEGRAM_CHAT_ID = '';
  });
});

describe('trying the improvement modules', () => {
  beforeAll(() => { process.env.DEMO_MODE = 'true'; });
  const id = '0123456789abcdef01234567';
  const lockedOut = res => res.status === 403 && (res.body.code || res.body.error?.code) === 'DEMO_LOCKED';

  test('a visitor may vote on a kaizen idea, say they read a document and write in a problem-solving record', async () => {
    expect(lockedOut(await agent.post(`/api/kaizen/${id}/vote`).send({ voteType: 'up' }))).toBe(false);
    expect(lockedOut(await agent.post(`/api/documents/documents/${id}/read`).send({}))).toBe(false);
    expect(lockedOut(await agent.put(`/api/problem-solving/${id}`).send({ answers: {} }))).toBe(false);
  });

  test('opening, closing, approving and deleting stay set-up', async () => {
    expect(lockedOut(await agent.post('/api/problem-solving').send({ title: 'x' }))).toBe(true);
    expect(lockedOut(await agent.post(`/api/problem-solving/${id}/close`).send({}))).toBe(true);
    expect(lockedOut(await agent.post(`/api/documents/documents/${id}/approve`).send({}))).toBe(true);
    expect(lockedOut(await agent.put(`/api/kaizen/${id}/status`).send({ status: 'approved' }))).toBe(true);
    expect(lockedOut(await agent.delete(`/api/kaizen/${id}`))).toBe(true);
  });
});

describe('a meeting copy (the demo shown in person, npm run meeting)', () => {
  beforeAll(() => { process.env.DEMO_MODE = 'true'; process.env.DEMO_MEETING = 'true'; });
  afterAll(() => { delete process.env.DEMO_MEETING; });

  test('nothing is view only: the plant\'s setup can be changed, and the client is told it is not locked', async () => {
    const settings = await agent.get('/api/plant-settings');
    expect(settings.body.data.settings.demoMode).toBe(true);
    expect(settings.body.data.settings.demoLocked).toBe(false);
    const res = await agent.post('/api/rbac/roles').send({ name: 'Made in the meeting' });
    expect(res.body.code || res.body.error?.code).not.toBe('DEMO_LOCKED');
  });

  test('no AI is asked, not even to try a key somebody types in', async () => {
    const asked = jest.spyOn(AnthropicProvider.prototype, 'chat').mockResolvedValue({});
    const refused = await agent.post('/api/ai/llm-config/provider/anthropic/test').send({ apiKey: 'typed-in' });
    expect(refused.status).toBe(403);
    expect(asked).not.toHaveBeenCalled();
    asked.mockRestore();
  });

  test('uploads are still refused', async () => {
    await ensureProblem('Meeting photo');
    const refused = await reportRequest(agent, line._id, { description: 'Meeting photo' }).attach('images', Buffer.from('fake image'), 'photo.jpg');
    expect(refused.status).toBe(403);
  });

  test('on a database that is not on this computer, the flag is ignored and the demo is locked', async () => {
    const local = process.env.MONGO_URI;
    process.env.MONGO_URI = 'mongodb+srv://someone:secret@cluster0.example.mongodb.net/staysolved-cookie';
    try {
      const { isMeeting, isDemoLocked } = require('../config/demoMode');
      expect(isMeeting()).toBe(false);
      expect(isDemoLocked()).toBe(true);
    } finally {
      process.env.MONGO_URI = local;
    }
  });
});

// Last: it uses up this address's change limit
describe('the demo\'s change limit', () => {
  beforeAll(() => { process.env.DEMO_MODE = 'true'; });

  test('a visitor gets a friendly limit after many changes; signing in still works', async () => {
    let res;
    for (let i = 0; i < 70; i += 1) {
      res = await agent.put(`/api/lines/${line._id}/issues/0123456789abcdef01234567`).send({ status: 'in_progress' });
      if (res.status === 429) break;
    }
    expect(res.status).toBe(429);
    expect(res.body.message).toMatch(/lot of changes for the demo/);
    const signIn = await require('supertest')(app).post('/api/auth/login').send({ email: 'nobody@test.local', password: 'wrong' });
    expect(signIn.status).not.toBe(429);
  });
});
