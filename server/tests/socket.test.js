// tests/socket.test.js
// Live updates (Socket.IO): only signed-in users with an account still in use connect, a bad
// message can't crash the server, and a client sends nothing on to other screens, so nobody
// can push made-up records onto other people's screens.

const http = require('http');
const { Server } = require('socket.io');
const { io: connect } = require('socket.io-client');
const { startTestApp, stopTestApp, createAdminAgent } = require('./helpers/testApp');
const { setupSocketHandlers, emitRealTimeUpdate, closeEndedConnections } = require('../utils/realTimeUpdates');
const { accessTokenCookie } = require('../config/cookieConfig');

let server;
let ioServer;
let url;
let cookie;
const sockets = [];

beforeAll(async () => {
  const app = await startTestApp();
  const agent = await createAdminAgent(app);
  // The agent's session cookie, as a browser would send it
  const res = await agent.get('/api/auth/me');
  expect(res.status).toBe(200);
  cookie = agent.jar.getCookies({ path: '/', domain: '127.0.0.1', secure: false, script: false })
    .map(c => `${c.name}=${c.value}`).join('; ');
  expect(cookie).toContain(accessTokenCookie);

  server = http.createServer(app);
  ioServer = new Server(server);
  setupSocketHandlers(ioServer);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  url = `http://127.0.0.1:${server.address().port}`;
});

afterAll(async () => {
  sockets.forEach(s => s.close());
  await new Promise(resolve => server.close(resolve));
  await stopTestApp();
});

/** Connect, with the session cookie when signedIn; resolves once connected or refused. */
function open(signedIn) {
  return new Promise((resolve) => {
    const socket = connect(url, {
      transports: ['websocket'],
      reconnection: false,
      extraHeaders: signedIn ? { cookie } : {}
    });
    sockets.push(socket);
    socket.on('connect', () => resolve({ socket, connected: true }));
    socket.on('connect_error', error => resolve({ socket, connected: false, error }));
  });
}

describe('live updates', () => {
  test('refuse a connection without a sign-in', async () => {
    const { connected, error } = await open(false);
    expect(connected).toBe(false);
    expect(error.message).toBe('unauthorized');
  });

  test('a signed-in user connects, and bad messages do not crash the server', async () => {
    const { socket, connected } = await open(true);
    expect(connected).toBe(true);
    // These used to throw inside the handler, and the crash handler shut the server down
    socket.emit('issueCreated');
    socket.emit('issueCreated', {});
    socket.emit('checklistItemUpdated', null);
    socket.emit('joinPMArea', { $gt: '' });
    await new Promise(resolve => setTimeout(resolve, 300));
    const pong = new Promise(resolve => socket.once('pong', resolve));
    socket.emit('ping');
    await pong;
  });

  test('a client sends no update to other screens, not even into a room it is in', async () => {
    const sender = (await open(true)).socket;
    const receiver = (await open(true)).socket;
    sender.emit('joinChangeover', 'CHG-1');
    receiver.emit('joinChangeover', 'CHG-1');
    receiver.emit('joinQualityDashboard');
    await new Promise(resolve => setTimeout(resolve, 200));
    const received = [];
    receiver.on('realTimeUpdate', update => received.push(update.type));
    sender.emit('issueCreated', { lineId: 'm1', issue: { _id: 'x', description: 'Fake issue' } });
    sender.emit('checklistItemUpdated', { changeoverId: 'CHG-1', itemId: 'i1', status: 'completed' });
    sender.emit('qualityHoldCompleted', { issueId: 'x' });
    await new Promise(resolve => setTimeout(resolve, 300));
    expect(received).toEqual([]);
  });

  test('an account that has ended, or was removed, cannot connect with the cookie it still has', async () => {
    const User = require('../models/User');
    const { createAgentWithPermissions } = require('./helpers/testApp');
    const temp = await createAgentWithPermissions(require('../app'), ['VIEW_LINES'], { email: 'socket-temp@test.local', roleKey: 'socket_temp' });
    await temp.get('/api/auth/me');
    const tempCookie = temp.jar.getCookies({ path: '/', domain: '127.0.0.1', secure: false, script: false }).map(c => `${c.name}=${c.value}`).join('; ');
    const tryConnect = () => new Promise((resolve) => {
      const s = connect(url, { transports: ['websocket'], reconnection: false, extraHeaders: { cookie: tempCookie } });
      sockets.push(s);
      s.on('connect', () => resolve(true));
      s.on('connect_error', () => resolve(false));
    });
    expect(await tryConnect()).toBe(true);
    await User.updateOne({ email: 'socket-temp@test.local' }, { $set: { endsOn: '2020-01-01' } });
    expect(await tryConnect()).toBe(false);
  });

  /** Connects with these cookies: the socket, or null when it was refused */
  const openWith = cookies => new Promise((resolve) => {
    const s = connect(url, { transports: ['websocket'], reconnection: false, extraHeaders: { cookie: cookies } });
    sockets.push(s);
    s.on('connect', () => resolve(s));
    s.on('connect_error', () => resolve(null));
  });
  const cookiesOf = agent => agent.jar.getCookies({ path: '/', domain: '127.0.0.1', secure: false, script: false }).map(c => `${c.name}=${c.value}`).join('; ');
  const closed = s => new Promise((resolve) => { if (!s.connected) resolve(true); s.on('disconnect', () => resolve(true)); setTimeout(() => resolve(false), 2000); });

  test('a cookie that cannot be decoded is refused like any other, and does not hide the sign-in beside it', async () => {
    expect(await openWith('a=%')).toBeNull();
    expect(await openWith(`a=%; ${cookie}`)).not.toBeNull();
  });

  test('a token that signs nobody in opens no live updates: one waiting for the two-factor code, a refresh token, a limited one', async () => {
    const jwt = require('jsonwebtoken');
    const { JWT_SECRET } = require('../config');
    const { _id } = await require('../models/User').findOne({ email: 'admin@test.local' });
    const id = String(_id);
    const openAs = payload => openWith(`${accessTokenCookie}=${jwt.sign(payload, JWT_SECRET, { expiresIn: '5m' })}`);
    expect(await openAs({ user: { id } })).not.toBeNull();
    expect(await openAs({ pendingMFA: true, user: { id } })).toBeNull();
    expect(await openAs({ user: { id, type: 'refresh' } })).toBeNull();
    expect(await openAs({ user: { id }, twoFactorSetupRequired: true })).toBeNull();
    expect(await openAs({ user: { id }, passwordChangeRequired: true })).toBeNull();
  });

  // A connection is checked as it opens, and then stays open as long as the page does
  test('an open connection closes once its person was removed or has ended, and at once when their password is reset', async () => {
    const User = require('../models/User');
    const { createAgentWithPermissions } = require('./helpers/testApp');
    const person = async (name) => {
      const email = `${name}@test.local`;
      const agent = await createAgentWithPermissions(require('../app'), ['VIEW_LINES'], { email, roleKey: 'socket_watched' });
      return { id: String((await User.findOne({ email }))._id), socket: await openWith(cookiesOf(agent)) };
    };
    const [stays, ends, goes, reset] = [await person('socket-stays'), await person('socket-ends'), await person('socket-goes'), await person('socket-reset')];
    await User.updateOne({ _id: ends.id }, { $set: { endsOn: '2020-01-01' } });
    await User.updateOne({ _id: goes.id }, { $set: { deletedAt: new Date() } });
    await closeEndedConnections(ioServer);
    expect([await closed(ends.socket), await closed(goes.socket)]).toEqual([true, true]);
    expect(stays.socket.connected).toBe(true);

    const admin = await createAdminAgent(require('../app'), { email: 'socket-admin@test.local' });
    expect((await admin.post('/api/auth/admin-reset-password').send({ userId: reset.id, newPassword: 'Reset-Pass-456!', signature_password: 'Test-Pass-123!', signature_reason: 'Taken over' })).status).toBe(200);
    expect(await closed(reset.socket)).toBe(true);
    expect(stays.socket.connected).toBe(true);
  });

  test('a board gets each event once, though it sits in several rooms', async () => {
    const { socket } = await open(true);
    const received = [];
    socket.on('realTimeUpdate', update => received.push(update.type));
    // Goes to the dashboard, maintenance and quality rooms; every signed-in socket is in the first two
    emitRealTimeUpdate(ioServer, 'ISSUE_CREATED', { isQualityRelated: true });
    await new Promise(resolve => setTimeout(resolve, 300));
    expect(received).toEqual(['ISSUE_CREATED']);
  });

  test('restricted rooms only for those allowed', async () => {
    const { createAgentWithPermissions } = require('./helpers/testApp');
    const operator = await createAgentWithPermissions(require('../app'), ['VIEW_LINES'], { email: 'socket-op@test.local' });
    await operator.get('/api/auth/me');
    const opCookie = operator.jar.getCookies({ path: '/', domain: '127.0.0.1', secure: false, script: false }).map(c => `${c.name}=${c.value}`).join('; ');
    const socket = await new Promise((resolve) => {
      const s = connect(url, { transports: ['websocket'], reconnection: false, extraHeaders: { cookie: opCookie } });
      sockets.push(s);
      s.on('connect', () => resolve(s));
    });
    const received = [];
    socket.on('realTimeUpdate', u => received.push(u.type));
    socket.emit('joinQualityDashboard');
    await new Promise(resolve => setTimeout(resolve, 200));
    emitRealTimeUpdate(ioServer, 'SECURITY_EVENT_ALERT', {}, 'security');
    emitRealTimeUpdate(ioServer, 'QUALITY_HOLD_COMPLETED', {}, 'quality_dashboard');
    emitRealTimeUpdate(ioServer, 'LINE_CREATED', {});
    await new Promise(resolve => setTimeout(resolve, 300));
    expect(received).toEqual(['LINE_CREATED']);
  });
});
