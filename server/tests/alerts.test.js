// tests/alerts.test.js
// A new issue, and the same problem reported again, reach Slack, Microsoft Teams and a
// plain webhook (services/alertService.js). The three addresses point at a small server
// inside this test, so nothing leaves the machine. Nothing is sent on the demo site.

const http = require('http');
const crypto = require('crypto');
const { startTestApp, stopTestApp, createAdminAgent, createAgentWithPermissions } = require('./helpers/testApp');
const { createLine, reportIssue } = require('./helpers/fixtures');
const alertService = require('../services/alertService');

const SECRET = 'test-webhook-secret';
let app;
let agent;
let line;
let received = [];
const receiver = http.createServer((req, res) => {
  const chunks = [];
  req.on('data', c => chunks.push(c));
  req.on('end', () => {
    const body = Buffer.concat(chunks).toString();
    received.push({ path: req.url, headers: req.headers, raw: body, body: JSON.parse(body) });
    res.writeHead(200).end('ok');
  });
});

/** Wait until the receiver has this many alerts (they're sent in the background) */
async function waitFor(count) {
  for (let i = 0; i < 100 && received.length < count; i++) await new Promise(r => setTimeout(r, 50));
  expect(received).toHaveLength(count);
}

const byPath = path => received.find(r => r.path === path);

beforeAll(async () => {
  await new Promise(resolve => receiver.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${receiver.address().port}`;
  Object.assign(process.env, {
    SLACK_WEBHOOK_URL: `${base}/slack`,
    TEAMS_WEBHOOK_URL: `${base}/teams`,
    ALERT_WEBHOOK_URL: `${base}/hook`,
    ALERT_WEBHOOK_SECRET: SECRET,
    SITE_URL: 'https://staysolved.example.com/'
  });
  app = await startTestApp();
  agent = await createAdminAgent(app);
  line = await createLine(agent, 'Line Alerts');
});

afterAll(async () => {
  for (const key of ['SLACK_WEBHOOK_URL', 'TEAMS_WEBHOOK_URL', 'ALERT_WEBHOOK_URL', 'ALERT_WEBHOOK_SECRET', 'SITE_URL', 'DEMO_MODE']) {
    delete process.env[key];
  }
  await new Promise(resolve => receiver.close(resolve));
  await stopTestApp();
});

beforeEach(() => { received = []; });

describe('issue alerts', () => {
  test('a new issue reaches Slack, Teams and the webhook', async () => {
    expect(alertService.channels()).toEqual(['slack', 'teams', 'webhook']);
    const res = await reportIssue(agent, line._id, { description: 'Oven <temp> low', additionalComments: 'Zone 3 & 4' });
    expect(res.status).toBe(201);
    await waitFor(3);

    const slack = byPath('/slack').body;
    expect(slack.text).toBe('New issue on Line Alerts: Oven <temp> low');
    expect(slack.blocks[0].text.text).toContain('Oven &lt;temp&gt; low');
    expect(slack.blocks[0].text.text).toContain('Details: Zone 3 &amp; 4');
    expect(slack.blocks[1].elements[0].url).toBe('https://staysolved.example.com/dashboard');

    const card = byPath('/teams').body.attachments[0];
    expect(card.contentType).toBe('application/vnd.microsoft.card.adaptive');
    expect(card.content.body[0].text).toBe('New issue on Line Alerts');
    expect(card.content.body[2].facts).toContainEqual({ title: 'Details', value: 'Zone 3 & 4' });

    const hook = byPath('/hook');
    expect(hook.body).toMatchObject({
      event: 'issue.reported', priority: 'HIGH', description: 'Oven <temp> low',
      line: { id: line._id, name: 'Line Alerts' }, url: 'https://staysolved.example.com/dashboard'
    });
    const expected = `sha256=${crypto.createHmac('sha256', SECRET).update(hook.raw).digest('hex')}`;
    expect(hook.headers['x-staysolved-signature']).toBe(expected);
  });

  test('the same problem reported again sends a "back on" alert', async () => {
    const res = await reportIssue(agent, line._id, { description: 'Oven <temp> low', additionalComments: 'Again after lunch' });
    expect(res.status).toBe(200);
    await waitFor(3);
    expect(byPath('/hook').body).toMatchObject({ event: 'issue.recurred', recurrenceCount: 1, details: 'Again after lunch' });
    expect(byPath('/teams').body.attachments[0].content.body[0].text).toBe('Issue back on Line Alerts');
  });

  test("alerts are written in the plant's default language, with its names in it", async () => {
    const Line = require('../models/Line');
    await Line.updateOne({ _id: line._id }, { $set: { 'names.es': 'Línea de alertas' } });
    const plant = (await agent.get('/api/plant-settings')).body.data.settings;
    const set = await agent.put('/api/plant-settings/plant')
      .send({ plantName: plant.plantName, timezone: plant.timezone, defaultLanguage: 'es' });
    expect(set.status).toBe(200);
    try {
      const res = await reportIssue(agent, line._id, { description: 'Belt slipping' });
      expect(res.status).toBe(201);
      await waitFor(3);
      expect(byPath('/slack').body.text).toBe('Problema nuevo en Línea de alertas: Belt slipping');
      expect(byPath('/teams').body.attachments[0].content.actions[0].title).toBe('Abrir StaySolved');
    } finally {
      await agent.put('/api/plant-settings/plant')
        .send({ plantName: plant.plantName, timezone: plant.timezone, defaultLanguage: 'en' });
    }
  });

  test('nothing is sent on the demo site', async () => {
    process.env.DEMO_MODE = 'true';
    expect(alertService.channels()).toEqual([]);
    await alertService.send({ event: 'issue.reported', priority: 'HIGH', lineName: 'X', description: 'Y' });
    delete process.env.DEMO_MODE;
    await new Promise(r => setTimeout(r, 200));
    expect(received).toHaveLength(0);
  });
});

describe('the channels as set in the app', () => {
  const base = () => `http://127.0.0.1:${receiver.address().port}`;
  const channels = async () => (await agent.get('/api/tell/channels')).body.data.channels;
  const named = async name => (await channels()).find(channel => channel.name === name);

  test('each channel says whether it is set and where from, with its address masked; a role needs its own permission to see them', async () => {
    expect(await named('slack')).toMatchObject({ set: true, from: 'server', fields: [{ field: 'url', shows: expect.stringContaining('...') }] });
    expect(await named('telegram')).toMatchObject({ set: false, from: null });
    const manager = await createAgentWithPermissions(app, ['MANAGE_TELL_RULES', 'MANAGE_PLANT_SETTINGS'], { email: 'channels-pm@test.local', roleKey: 'channels_pm' });
    expect((await manager.get('/api/tell/channels')).status).toBe(403);
    expect((await manager.put('/api/tell/channels/slack').send({ url: `${base()}/elsewhere` })).status).toBe(403);
    expect((await manager.post('/api/tell/channels/slack/test').send({})).status).toBe(403);
  });

  test('set in the app, a channel sends there and no longer where the server said; it is kept encrypted', async () => {
    expect((await agent.put('/api/tell/channels/slack').send({ url: 'not an address' })).status).toBe(400);
    expect((await agent.put('/api/tell/channels/pager').send({ url: `${base()}/x` })).status).toBe(404);
    expect((await agent.put('/api/tell/channels/telegram').send({ token: '123:abc' })).status).toBe(400);
    expect((await agent.put('/api/tell/channels/telegram').send({ token: 'no', chat: '-100' })).status).toBe(400);
    const saved = await agent.put('/api/tell/channels/slack').send({ url: `${base()}/slack-from-the-app` });
    expect(saved.status).toBe(200);
    expect(saved.body.data.channels.find(channel => channel.name === 'slack')).toMatchObject({ set: true, from: 'app' });
    // Nothing in the answer or in the database is the address itself
    expect(JSON.stringify(saved.body)).not.toContain('slack-from-the-app');
    const kept = await require('../models/ChannelSettings').findOne({ key: 'main' }).lean();
    expect(JSON.stringify(kept)).not.toContain('slack-from-the-app');
    expect(kept.channels.slack.url).toMatch(/^[0-9a-f]{32}:[0-9a-f]+$/);

    expect((await reportIssue(agent, line._id, { description: 'Glue nozzle blocked' })).status).toBe(201);
    await waitFor(3);
    expect(byPath('/slack-from-the-app').body.text).toBe('New issue on Line Alerts: Glue nozzle blocked');
    expect(byPath('/slack')).toBeUndefined();
  });

  test('"Send a test" says whether it went, at once', async () => {
    const went = await agent.post('/api/tell/channels/slack/test').send({});
    expect(went.body.data).toEqual({ ok: true });
    expect(received).toHaveLength(1);
    expect(byPath('/slack-from-the-app').body.text).toContain('a test');
    expect((await agent.post('/api/tell/channels/telegram/test').send({})).body.data).toEqual({ ok: false, why: 'Telegram is not set up' });
    // An address nothing answers at: it says so (one try, no waiting)
    await agent.put('/api/tell/channels/teams').send({ url: 'http://127.0.0.1:9/nobody' });
    expect((await agent.post('/api/tell/channels/teams/test').send({})).body.data).toEqual({ ok: false, why: 'The address did not accept the message' });
  });

  test('emptied in the app, a channel follows the server\'s setting again', async () => {
    for (const name of ['slack', 'teams']) expect((await agent.put(`/api/tell/channels/${name}`).send({ url: '' })).status).toBe(200);
    expect(await named('slack')).toMatchObject({ set: true, from: 'server' });
    expect((await reportIssue(agent, line._id, { description: 'Carton flap open' })).status).toBe(201);
    await waitFor(3);
    expect(byPath('/slack').body.text).toBe('New issue on Line Alerts: Carton flap open');
  });
});

