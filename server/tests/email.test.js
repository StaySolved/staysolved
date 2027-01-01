// tests/email.test.js
// Email (services/emailService.js): on when the server's settings name a mail server, with
// or without a sign-in, whether or not that server answers as the app starts. A stand-in
// mail server on this computer receives what is sent.

require('./helpers/testApp'); // the test settings, before config.js reads them (no database here)
const net = require('net');
const config = require('../config');
const emailService = require('../services/emailService');

const AS_SET = { ...config.EMAIL_SMTP };
const TIMES = { ...emailService.config };
let server = null;
let signInTries = 0;
let received = [];   // each email: { said: [every line the app said], body }

/**
 * A mail server that takes anything; with `signIn` it offers one. One that `hangsUp` takes an
 * email and closes without a word; one that `refuses` says no to every sign-in.
 */
function startMailServer(port = 0, { signIn = false, hangsUp = false, refuses = false } = {}) {
  server = net.createServer((socket) => {
    const email = { said: [], body: '' };
    let inBody = false;
    socket.on('error', () => {});
    socket.write('220 plant-mail ESMTP\r\n');
    socket.on('data', (chunk) => {
      if (inBody) {
        email.body += chunk;
        if (!email.body.endsWith('\r\n.\r\n')) return;
        inBody = false;
        received.push({ said: [...email.said], body: email.body });
        email.body = '';
        if (hangsUp) return socket.destroy();
        socket.write('250 taken\r\n');
        return;
      }
      for (const line of String(chunk).split('\r\n').filter(Boolean)) {
        email.said.push(line);
        if (/^EHLO/i.test(line)) socket.write(signIn ? '250-plant-mail\r\n250 AUTH PLAIN\r\n' : '250 plant-mail\r\n');
        else if (/^AUTH/i.test(line)) { signInTries += 1; socket.write(refuses ? '535 wrong password\r\n' : '235 welcome\r\n'); }
        else if (/^DATA/i.test(line)) { inBody = true; socket.write('354 go on\r\n'); }
        else if (/^QUIT/i.test(line)) socket.end('221 bye\r\n');
        else socket.write('250 ok\r\n');
      }
    });
  });
  return new Promise(resolve => server.listen(port, '127.0.0.1', () => resolve(server.address().port)));
}
const stopMailServer = () => new Promise((resolve) => {
  if (!server) return resolve();
  server.close(resolve);
  server = null;
});
const email = { to: 'pat@plant.example', subject: 'Late: change the belt', text: 'Line 3' };

beforeEach(() => {
  received = [];
  signInTries = 0;
  Object.assign(config.EMAIL_SMTP, { host: '127.0.0.1', port: 1, secure: false, user: '', pass: '' });
  // (no waiting between tries, and the test works the queue itself)
  Object.assign(emailService.config, { retryDelay: 1, queueProcessInterval: 3600000, unreachableRetryDelay: 0 });
});
afterEach(async () => {
  emailService.cleanup();
  await stopMailServer();
  Object.assign(config.EMAIL_SMTP, AS_SET);
  Object.assign(emailService.config, TIMES);
  delete process.env.DEMO_MODE;
  delete process.env.TEST_COPY;
});

test('with no mail server named, email is off', async () => {
  config.EMAIL_SMTP.host = '';
  expect(await emailService.initialize()).toBe(false);
  expect(emailService.isEnabled).toBe(false);
  expect(emailService.queue(email)).toBe(false);
});

test('a mail server that asks for no sign-in needs only its address', async () => {
  config.EMAIL_SMTP.port = await startMailServer();
  expect(await emailService.initialize()).toBe(true);
  expect(emailService.queue(email)).toBe(true);
  await emailService.processQueue();
  expect(received).toHaveLength(1);
  expect(received[0].body).toContain('Subject: Late: change the belt');
  expect(received[0].said).toContain('RCPT TO:<pat@plant.example>');
  expect(received[0].said.filter(line => /^AUTH/i.test(line))).toEqual([]);
});

test('with a user and a password it signs in; with only one of the two it stays off', async () => {
  config.EMAIL_SMTP.port = await startMailServer(0, { signIn: true });
  Object.assign(config.EMAIL_SMTP, { user: 'plant', pass: 'secret' });
  expect(await emailService.initialize()).toBe(true);
  await emailService.send(email);
  expect(received[0].said.filter(line => /^AUTH PLAIN/i.test(line))).toHaveLength(1);
  emailService.cleanup();

  config.EMAIL_SMTP.pass = '';
  expect(await emailService.initialize()).toBe(false);
  expect(emailService.isEnabled).toBe(false);
});

// After a power cut the app is often up before the mail server
test('a mail server that is not up yet: email stays on, and what waited is sent once it is', async () => {
  const port = await startMailServer();
  await stopMailServer();
  config.EMAIL_SMTP.port = port;
  expect(await emailService.initialize()).toBe(true);
  expect(emailService.isEnabled).toBe(true);

  expect(emailService.queue(email)).toBe(true);
  // (tried more often than an email the server refuses would be)
  for (let i = 0; i < 5; i++) await emailService.processQueue();
  expect(emailService.getStatus().queueLength).toBe(1);

  await startMailServer(port);
  await emailService.processQueue();
  expect(emailService.getStatus().queueLength).toBe(0);
  expect(received).toHaveLength(1);
});

// It may have been delivered: waiting for such a server would send it again every minute
test('a server that takes the email and hangs up gets it no more than the usual tries', async () => {
  config.EMAIL_SMTP.port = await startMailServer(0, { hangsUp: true });
  await emailService.initialize();
  const givenUp = jest.fn();
  emailService.queue(email, givenUp);
  for (let i = 0; i < 10; i++) await emailService.processQueue();
  expect(received.length).toBeLessThanOrEqual(emailService.config.retryAttempts);
  expect(emailService.getStatus().queueLength).toBe(0);
  expect(givenUp).toHaveBeenCalledTimes(1);
});

test('a refused sign-in is given up at once: trying a wrong password again can lock the mailbox', async () => {
  config.EMAIL_SMTP.port = await startMailServer(0, { signIn: true, refuses: true });
  Object.assign(config.EMAIL_SMTP, { user: 'plant', pass: 'wrong' });
  await emailService.initialize();
  const tries = signInTries;
  const givenUp = jest.fn();
  emailService.queue(email, givenUp);
  for (let i = 0; i < 5; i++) await emailService.processQueue();
  expect(signInTries - tries).toBe(1);
  expect(givenUp.mock.calls[0][0].message).toMatch(/535/);
});

test('an email is not kept for ever while the mail server is away', async () => {
  const port = await startMailServer();
  await stopMailServer();
  config.EMAIL_SMTP.port = port;
  await emailService.initialize();
  emailService.queue(email);
  emailService.messageQueue[0].timestamp = new Date(Date.now() - emailService.config.unreachableKeepFor - 1000);
  for (let i = 0; i < 5; i++) await emailService.processQueue();
  expect(emailService.getStatus().queueLength).toBe(0);
});

test.each(['DEMO_MODE', 'TEST_COPY'])('nothing is sent with %s on, whatever is set', async (setting) => {
  config.EMAIL_SMTP.port = await startMailServer();
  let connections = 0;
  server.on('connection', () => { connections += 1; });
  process.env[setting] = 'true';
  expect(await emailService.initialize()).toBe(false);
  expect(emailService.queue(email)).toBe(false);
  expect(connections).toBe(0);
});
