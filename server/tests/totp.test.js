// tests/totp.test.js
// Two-factor codes without speakeasy: RFC 6238's own test values, and
// secrets stay base32, so existing setups keep working (checked against speakeasy when
// it was replaced).

const totp = require('../utils/totp');

// RFC 6238 appendix B: the ASCII secret "12345678901234567890", SHA-1, 8 digits
const RFC_SECRET = Buffer.from('12345678901234567890');
test.each([
  [59, '94287082'], [1111111109, '07081804'], [1111111111, '14050471'],
  [1234567890, '89005924'], [2000000000, '69279037'], [20000000000, '65353130']
])('RFC 6238 at %i s gives %s', (seconds, expected) => {
  expect(totp.codeAt(RFC_SECRET, Math.floor(seconds / 30), 8)).toBe(expected);
});

test('base32 round-trips, and a code verifies now and one step either side', () => {
  const { base32, otpauthUrl } = totp.generateSecret({ label: 'StaySolved:jo@test.local', issuer: 'StaySolved' });
  expect(totp.base32Decode(base32)).toHaveLength(20);
  expect(otpauthUrl).toContain(`secret=${base32}`);
  const now = Date.now();
  const key = totp.base32Decode(base32);
  const counter = Math.floor(now / 30000);
  expect(totp.verify({ secret: base32, token: totp.codeAt(key, counter), time: now })).toBe(true);
  expect(totp.verify({ secret: base32, token: totp.codeAt(key, counter - 1), time: now })).toBe(true);
  expect(totp.verify({ secret: base32, token: totp.codeAt(key, counter - 3), time: now })).toBe(false);
  expect(totp.verify({ secret: base32, token: 'abcdef', time: now })).toBe(false);
});

describe('setting up two-factor through the API', () => {
  const { startTestApp, stopTestApp, createAgentWithPermissions } = require('./helpers/testApp');
  let agent;
  beforeAll(async () => {
    const app = await startTestApp();
    agent = await createAgentWithPermissions(app, ['VIEW_LINES'], { email: 'twofactor@test.local' });
  });
  afterAll(stopTestApp);

  test('the key it gives works in an authenticator, and a wrong code is refused', async () => {
    const setup = await agent.post('/api/auth/setup-2fa');
    expect(setup.status).toBe(200);
    const key = setup.body.data.manualEntryKey;
    expect((await agent.post('/api/auth/verify-setup-2fa').send({ code: '000000' })).status).toBeGreaterThanOrEqual(400);
    const code = totp.codeAt(totp.base32Decode(key), Math.floor(Date.now() / 30000));
    expect((await agent.post('/api/auth/verify-setup-2fa').send({ code })).status).toBe(200);
  });
});
