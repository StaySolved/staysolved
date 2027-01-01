// tests/staysUp.test.js
// The server itself (server.js), started as a plant starts it, over real HTTP and a real
// socket: a request nobody signed in for, however it is written, never stops it, and neither
// does a promise somewhere that failed with nobody listening.

const fs = require('fs');
const os = require('os');
const net = require('net');
const path = require('path');
const { fork } = require('child_process');
const { io: connect } = require('socket.io-client');
const { startTestApp, stopTestApp, createAdminAgent } = require('./helpers/testApp');
const { switchOffOutsideServices } = require('../config/outsideServices');

let server;
let url;
let cookie;
let output = '';
// An empty folder to run in: server.js reads the settings beside it (.env) from there, so a
// developer's own are never read, and its log files go there
const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'staysolved-stays-up-'));
const sockets = [];

const freePort = () => new Promise((resolve) => {
  const probe = net.createServer().listen(0, '127.0.0.1', () => {
    const { port } = probe.address();
    probe.close(() => resolve(port));
  });
});

/** What came back for a request with these cookies, or the error when nothing did */
const ask = (address, cookies) => fetch(url + address, { headers: { ...(cookies && { cookie: cookies }), connection: 'close' }, signal: AbortSignal.timeout(5000) })
  .then(res => res.status, error => error.message);

/** Whether a live-update connection with these cookies was let in: 'connected', or why not */
const open = cookies => new Promise((resolve) => {
  const socket = connect(url, { transports: ['websocket'], reconnection: false, timeout: 5000, extraHeaders: { cookie: cookies } });
  sockets.push(socket);
  socket.on('connect', () => resolve('connected'));
  socket.on('connect_error', error => resolve(error.message));
});

const until = async (found, atMost = 10000) => {
  for (const giveUp = Date.now() + atMost; Date.now() < giveUp;) {
    if (found()) return true;
    await new Promise(resolve => setTimeout(resolve, 50));
  }
  return false;
};

beforeAll(async () => {
  const agent = await createAdminAgent(await startTestApp());
  cookie = agent.jar.getCookies({ path: '/', domain: '127.0.0.1', secure: false, script: false }).map(c => `${c.name}=${c.value}`).join('; ');

  const port = await freePort();
  url = `http://127.0.0.1:${port}`;
  server = fork(path.join(__dirname, '..', 'server.js'), [], {
    cwd: folder,
    silent: true,
    execArgv: ['--require', path.join(__dirname, 'helpers', 'mistakes.js')],
    env: { ...switchOffOutsideServices({ ...process.env }), NODE_ENV: 'production', LOG_TO_CONSOLE: 'true', PORT: String(port), UPLOADS_DIR: path.join(folder, 'uploads'), CORS_ORIGIN: url }
  });
  server.stdout.on('data', (chunk) => { output += chunk; });
  server.stderr.on('data', (chunk) => { output += chunk; });
  await new Promise((resolve, reject) => {
    // (server.js says so once it listens, as it does to a process manager)
    server.on('message', message => message === 'ready' && resolve());
    server.on('exit', code => reject(new Error(`The server stopped as it started (${code}): ${output.slice(-2000)}`)));
  });
}, 90000);

afterAll(async () => {
  sockets.forEach(socket => socket.close());
  if (server && server.exitCode === null) server.kill('SIGKILL');
  fs.rmSync(folder, { recursive: true, force: true });
  await stopTestApp();
});

test('a cookie that cannot be decoded is answered, over HTTP and as a socket, and the server stays up', async () => {
  expect(await ask('/uploads/x', 'a=%')).toBe(401);
  expect(await open('a=%')).toBe('unauthorized');
  expect(await ask('/api/auth/me', 'a=%')).toBe(401);
  // Beside a sign-in, it does not hide it
  expect(await ask('/uploads/x', `a=%; ${cookie}`)).toBe(404);
  expect(await open(`a=%; ${cookie}`)).toBe('connected');
  // Addresses that cannot be decoded
  for (const address of ['/uploads/%', '/%', '/api/lines/%/issues', '/api/%']) {
    expect([address, typeof await ask(address, cookie)]).toEqual([address, 'number']);
  }
  expect(await ask('/api/health')).toBe(200);
  expect(output).not.toContain('UNHANDLED REJECTION');
  expect(server.exitCode).toBeNull();
});

test('a promise that fails with nobody listening is logged as an error, and the server stays up', async () => {
  server.send('promise');
  expect(await until(() => output.includes('A promise nobody caught'))).toBe(true);
  expect(output).toMatch(/"level":"error","message":"UNHANDLED REJECTION/);
  expect(await ask('/api/health')).toBe(200);
  // ...and whoever was connected still is
  expect(sockets.some(socket => socket.connected)).toBe(true);
});

test('an exception nobody caught still ends it: what it left half done is not known', async () => {
  sockets.forEach(socket => socket.close());
  const ended = new Promise(resolve => server.once('exit', resolve));
  server.send('exception');
  await ended;
  expect(output).toContain('An exception nobody caught');
  expect(await ask('/api/health')).not.toBe(200);
}, 40000);
