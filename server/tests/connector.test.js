// tests/connector.test.js
// The Claude connector (services/connectorService.js), talked to the way Claude talks to
// it: the MCP project's own client over HTTP, and through the local program in connector/.
// Off means refused; a token acts as its person and no more; what the connector does not
// cover is refused for everyone; a revoked token stops; every call is on record; the demo
// site never runs it; and no AI provider is involved.

const http = require('http');
const path = require('path');
const request = require('supertest');
const { Client } = require('@modelcontextprotocol/sdk/client/index.js');
const { StreamableHTTPClientTransport } = require('@modelcontextprotocol/sdk/client/streamableHttp.js');
const { StdioClientTransport } = require('@modelcontextprotocol/sdk/client/stdio.js');
const { startTestApp, stopTestApp, createAdminAgent, createAgentWithPermissions } = require('./helpers/testApp');
const { createLine, reportIssue, expectStatus } = require('./helpers/fixtures');
const { clearCache } = require('../services/plantSettingsService');
const { llmRouter } = require('../services/llm');
const ConnectorToken = require('../models/ConnectorToken');
const AuditLog = require('../models/AuditLog');
const User = require('../models/User');

let app;
let admin;
let listener;
let base;
const open = [];

const idOf = async email => String((await User.findOne({ email }))._id);
const makeToken = async (email, label = '') => {
  const made = await expectStatus(await admin.post('/api/connector/tokens').send({ userId: await idOf(email), label }), 201);
  return made.body.data;
};
/** An MCP client connected with a token, as Claude's custom connector would be */
const connect = async (token) => {
  const client = new Client({ name: 'connector-test', version: '1.0.0' });
  await client.connect(new StreamableHTTPClientTransport(new URL(`${base}/api/mcp`), {
    requestInit: { headers: { Authorization: `Bearer ${token}` } }
  }));
  open.push(client);
  return client;
};
const read = result => JSON.parse(result.content[0].text);
const setModule = on => admin.put('/api/plant-settings/modules').send({ modules: { claude_connector: on } });

beforeAll(async () => {
  app = await startTestApp();
  admin = await createAdminAgent(app);
  listener = http.createServer(app).listen(0);
  base = `http://127.0.0.1:${listener.address().port}`;
  const line = await createLine(admin, 'Line Connector');
  await expectStatus(await reportIssue(admin, line._id, { description: 'Belt slipping' }), 201);
  await createAgentWithPermissions(app, ['VIEW_LINES'], { email: 'engineer@test.local', roleKey: 'connector_engineer' });
  await createAgentWithPermissions(app, ['VIEW_DASHBOARD'], { email: 'visitor@test.local', roleKey: 'connector_visitor' });
});

afterAll(async () => {
  await Promise.all(open.map(client => client.close().catch(() => {})));
  await new Promise(resolve => listener.close(resolve));
  delete process.env.DEMO_MODE;
  clearCache();
  await stopTestApp();
});

test('it is off until an administrator switches it on', async () => {
  const refused = await request(app).post('/api/mcp').set('Authorization', 'Bearer ssc_anything').send({ jsonrpc: '2.0', id: 1, method: 'tools/list' });
  expect(refused.status).toBe(403);
  expect(refused.body.code).toBe('MODULE_DISABLED');
  expect((await admin.get('/api/connector/tokens')).body.code).toBe('MODULE_DISABLED');
  await expectStatus(await setModule(true), 200);
  await expectStatus(await admin.get('/api/connector/tokens'), 200);
});

test('a token is shown once, and only its hash is kept', async () => {
  const { token, record } = await makeToken('engineer@test.local', 'The engineer\'s laptop');
  expect(token).toMatch(/^ssc_[0-9a-f]{64}$/);
  expect(record).toMatchObject({ label: 'The engineer\'s laptop', hint: token.slice(-4), user: { name: 'connector_engineer' } });

  const kept = await ConnectorToken.findById(record._id).select('+tokenHash').lean();
  expect(kept.tokenHash).toMatch(/^sha256:[0-9a-f]{64}$/);
  const listed = JSON.stringify((await admin.get('/api/connector/tokens')).body);
  expect(listed).not.toContain(token);
  expect(listed).not.toContain(kept.tokenHash);

  // Only someone who may manage tokens
  const other = await createAgentWithPermissions(app, ['MANAGE_PLANT_SETTINGS'], { email: 'settings@test.local', roleKey: 'connector_settings' });
  expect((await other.get('/api/connector/tokens')).status).toBe(403);
  expect((await other.post('/api/connector/tokens').send({ userId: await idOf('engineer@test.local') })).status).toBe(403);
});

test('a request with no token, or a made-up one, is refused', async () => {
  const none = await request(app).post('/api/mcp').send({ jsonrpc: '2.0', id: 1, method: 'tools/list' });
  expect(none.status).toBe(401);
  expect(none.headers['www-authenticate']).toBe('Bearer');
  expect((await request(app).post('/api/mcp').set('Authorization', `Bearer ssc_${'0'.repeat(64)}`).send({ jsonrpc: '2.0', id: 1, method: 'tools/list' })).status).toBe(401);
  // No sessions and no stream: only POST
  expect((await request(app).get('/api/mcp').set('Authorization', 'Bearer ssc_x')).status).toBe(405);
});

test('Claude lists the tools and reads the plant\'s records as that person, with no AI on the plant\'s side', async () => {
  expect(llmRouter.getRegisteredProviders()).toEqual([]);
  const { token } = await makeToken('engineer@test.local');
  const claude = await connect(token);

  expect(claude.getServerVersion()).toMatchObject({ name: 'staysolved' });
  const { tools } = await claude.listTools();
  expect(tools.map(tool => tool.name)).toEqual(expect.arrayContaining(['query_records', 'get_line_overview', 'get_statistics', 'get_issue_notes']));
  tools.forEach(tool => expect(tool.annotations).toMatchObject({ readOnlyHint: true }));
  // Only what the connector covers is offered
  const collections = tools.find(tool => tool.name === 'query_records').inputSchema.properties.collection.enum;
  expect(collections).toEqual(expect.arrayContaining(['issues', 'pm_tasks', 'changeovers', 'quality_holds', 'root_causes']));
  ['people', 'training', 'safety_incidents', 'purchase_requests'].forEach(c => expect(collections).not.toContain(c));

  const issues = await claude.callTool({ name: 'query_records', arguments: { collection: 'issues', filters: { status: 'open' } } });
  expect(issues.isError).toBeFalsy();
  expect(issues.content[0].text).toContain('Belt slipping');

  const overview = await claude.callTool({ name: 'get_line_overview', arguments: { lineName: 'Line Connector' } });
  expect(overview.isError).toBeFalsy();
  expect(overview.content[0].text).toContain('Line Connector');
  // A line with no run is making nothing that anyone said
  expect(read(overview).line).toMatchObject({ making: null, next: null });

  // What a line is making: its run, through the overview and as records
  const lineId = (await require('../models/Line').findOne({ name: 'Line Connector' }).lean())._id;
  await require('../services/runService').start({ lineId, number: 'WO-7', userId: null });
  expect(read(await claude.callTool({ name: 'get_line_overview', arguments: { lineName: 'Line Connector' } })).line.making).toMatchObject({ number: 'WO-7', products: [] });
  expect(collections).toContain('runs');
  const made = await claude.callTool({ name: 'query_records', arguments: { collection: 'runs', filters: { state: 'open' } } });
  expect(made.isError).toBeFalsy();
  expect(made.content[0].text).toContain('WO-7');

  const numbers = await claude.callTool({ name: 'get_statistics', arguments: { domain: 'issues', days: 30 } });
  expect(numbers.isError).toBeFalsy();
  expect(read(numbers).summary).toHaveProperty('waitingForParts');
  // The line's overview says what waits for parts and which temporary fixes are in place
  expect(read(overview).temporaryFixes).toMatchObject({ count: 0, fixes: [] });
  expect(llmRouter.getRegisteredProviders()).toEqual([]);
});

test('the suggested PM tasks are read by the people who see them on the PM Overview', async () => {
  const domains = (await (await connect((await makeToken('admin@test.local')).token)).listTools())
    .tools.find(tool => tool.name === 'get_statistics').inputSchema.properties.domain.enum;
  expect(domains).toEqual(['issues', 'changeovers', 'pm_suggestions']);

  const admin = await connect((await makeToken('admin@test.local')).token);
  const suggested = await admin.callTool({ name: 'get_statistics', arguments: { domain: 'pm_suggestions' } });
  expect(suggested.isError).toBeFalsy();
  expect(read(suggested)).toMatchObject({ domain: 'pm_suggestions', openSuggestions: { count: 0, suggestions: [] } });

  const engineer = await connect((await makeToken('engineer@test.local')).token);
  expect((await engineer.callTool({ name: 'get_statistics', arguments: { domain: 'pm_suggestions' } })).isError).toBe(true);
});

test('a token reads no more than its person may', async () => {
  const { token } = await makeToken('visitor@test.local');
  const claude = await connect(token);
  const names = (await claude.listTools()).tools.map(tool => tool.name);
  expect(names).not.toContain('get_line_overview');
  expect(names).not.toContain('get_issue_notes');

  const issues = await claude.callTool({ name: 'query_records', arguments: { collection: 'issues' } });
  expect(issues.isError).toBe(true);
  expect(issues.content[0].text).not.toContain('Belt slipping');
  expect((await claude.callTool({ name: 'get_line_overview', arguments: { lineName: 'Line Connector' } })).isError).toBe(true);
});

test('what the connector does not cover is refused, for an administrator too', async () => {
  const { token } = await makeToken('admin@test.local');
  const claude = await connect(token);
  const people = await claude.callTool({ name: 'query_records', arguments: { collection: 'people' } });
  expect(people.isError).toBe(true);
  expect(read(people).error).toMatch(/does not cover "people"/);
  expect((await claude.callTool({ name: 'get_statistics', arguments: { domain: 'safety' } })).isError).toBe(true);
  // Merlin's other tools (memory, proposals, the search that asks an AI) are not there at all
  expect((await claude.callTool({ name: 'search_everything', arguments: { query: 'belt' } })).isError).toBe(true);
  expect((await claude.callTool({ name: 'remember_insight', arguments: { insight: 'x' } })).isError).toBe(true);
});

test('every call is on record: who, which tool, with what', async () => {
  const { token, record } = await makeToken('engineer@test.local', 'For the audit check');
  const claude = await connect(token);
  await claude.callTool({ name: 'query_records', arguments: { collection: 'problems' } });
  let entry;
  for (let i = 0; i < 20 && !entry; i += 1) {
    await new Promise(resolve => setTimeout(resolve, 100));
    entry = await AuditLog.findOne({ entityType: 'ConnectorCall', entityId: record._id }).lean();
  }
  expect(entry).toMatchObject({ action: 'VIEW', entityName: 'query_records', performedByName: 'connector_engineer' });
  expect(entry.after.arguments).toEqual({ collection: 'problems' });
  expect(String(entry.performedBy)).toBe(await idOf('engineer@test.local'));
});

test('the local program passes the same requests on from Claude Desktop', async () => {
  const { token } = await makeToken('engineer@test.local', 'Local program');
  const program = path.join(__dirname, '..', '..', 'connector', 'staysolved-connector.js');
  const env = { ...process.env, NODE_PATH: path.join(__dirname, '..', 'node_modules') };
  const start = async (settings) => {
    const client = new Client({ name: 'desktop-test', version: '1.0.0' });
    await client.connect(new StdioClientTransport({ command: process.execPath, args: [program], env: { ...env, ...settings }, stderr: 'ignore' }));
    open.push(client);
    return client;
  };

  const desktop = await start({ STAYSOLVED_URL: base, STAYSOLVED_TOKEN: token });
  expect((await desktop.listTools()).tools.map(tool => tool.name)).toContain('query_records');
  const issues = await desktop.callTool({ name: 'query_records', arguments: { collection: 'issues' } });
  expect(issues.content[0].text).toContain('Belt slipping');

  // With a token StaySolved does not know, the person is told why
  await expect(start({ STAYSOLVED_URL: base, STAYSOLVED_TOKEN: `ssc_${'1'.repeat(64)}` })).rejects.toThrow(/did not accept the connector token/);
}, 60000);

test('a revoked token stops at once, and so does a token whose person was removed or has ended', async () => {
  const first = await makeToken('engineer@test.local', 'To revoke');
  const claude = await connect(first.token);
  await claude.listTools();
  await expectStatus(await admin.delete(`/api/connector/tokens/${first.record._id}`), 200);
  await expect(claude.listTools()).rejects.toThrow();
  const listed = (await admin.get('/api/connector/tokens')).body.data.tokens.find(t => t._id === first.record._id);
  expect(listed.revokedAt).toBeTruthy();

  const second = await makeToken('visitor@test.local', 'Person leaves');
  const visitor = await connect(second.token);
  await visitor.listTools();
  await User.updateOne({ email: 'visitor@test.local' }, { $set: { deletedAt: new Date() } });
  await expect(visitor.listTools()).rejects.toThrow();

  // ...and a token whose person is past their last day
  const third = await makeToken('engineer@test.local', 'Contract ends');
  const engineer = await connect(third.token);
  await engineer.listTools();
  await User.updateOne({ email: 'engineer@test.local' }, { $set: { endsOn: '2020-01-01' } });
  await expect(engineer.listTools()).rejects.toThrow();
  await User.updateOne({ email: 'engineer@test.local' }, { $unset: { endsOn: 1 } });
});

test('switching it off stops every connection, and the demo site never runs it', async () => {
  const { token } = await makeToken('engineer@test.local', 'Switch');
  const claude = await connect(token);
  await claude.listTools();

  await expectStatus(await setModule(false), 200);
  await expect(claude.listTools()).rejects.toThrow();
  // ...and by any way of writing its address: Express takes capitals to the same route
  const capitals = await request(app).post('/api/MCP').set('Authorization', `Bearer ${token}`)
    .set('Accept', 'application/json, text/event-stream').send({ jsonrpc: '2.0', id: 1, method: 'tools/list' });
  expect([capitals.status, capitals.body.code]).toEqual([403, 'MODULE_DISABLED']);

  await expectStatus(await setModule(true), 200);
  await claude.listTools();
  process.env.DEMO_MODE = 'true';
  clearCache();
  // Refused twice over: the demo lets no such request through, and the module is off there
  const demo = await request(app).post('/api/mcp').set('Authorization', `Bearer ${token}`).send({ jsonrpc: '2.0', id: 1, method: 'tools/list' });
  expect(demo.status).toBe(403);
  expect(demo.body.code).toBe('DEMO_LOCKED');
  expect((await admin.get('/api/connector/tokens')).body.code).toBe('MODULE_DISABLED');
  const settings = (await admin.get('/api/plant-settings')).body.data;
  expect((settings.settings || settings).modules.claude_connector).toBe(false);
});
