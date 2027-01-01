// tests/outsideServices.test.js
// The one list of the settings that reach a service outside the server
// (config/outsideServices.js). Loading a demo plant, the demo shown in person and recording
// Merlin's answers blank them so that nothing is spent and nothing is sent. The seed once
// blanked SMTP_HOST, a name the server never reads (it reads EMAIL_SMTP_HOST), and left
// Slack, Teams, the alert webhook and S3 set. This file fails when the list and what the
// server reads drift apart again. It reads the code; it starts no app and no database.

const fs = require('fs');
const path = require('path');

const { OUTSIDE_SERVICES, outsideServiceSettings, switchOffOutsideServices } = require('../config/outsideServices');

const root = path.join(__dirname, '..');
const SKIP = new Set(['node_modules', 'coverage', 'logs', 'uploads', 'tests']);

function jsFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (entry.name.startsWith('.') || SKIP.has(entry.name)) return [];
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return jsFiles(full);
    return entry.name.endsWith('.js') ? [full] : [];
  });
}

/** Every setting a file reads: process.env.X, env.X, { X, Y } = process.env, and a channel's env: 'X' */
function settingsRead(source) {
  const names = new Set();
  for (const one of source.matchAll(/\benv\.([A-Z][A-Z0-9_]+)\b/g)) names.add(one[1]);
  for (const one of source.matchAll(/\benv:\s*'([A-Z][A-Z0-9_]+)'/g)) names.add(one[1]);
  for (const one of source.matchAll(/\{([^{}]+)\}\s*=\s*process\.env\b/g)) {
    one[1].split(',').map(name => name.trim()).filter(Boolean).forEach(name => names.add(name));
  }
  return names;
}

const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const serverReads = new Set(jsFiles(root).flatMap(file => [...settingsRead(fs.readFileSync(file, 'utf8'))]));
const listed = outsideServiceSettings();

// A setting named like a key, a password or an address that reaches nothing outside
const STAYS = new Set([
  'JWT_SECRET', 'LLM_CONFIG_SECRET', // the server's own secrets, sent nowhere
  'MONGO_URI', 'MONGODB_URI', // the database: each script points it where it means to
  'SITE_URL', 'API_URL', 'GITHUB_URL', // addresses written into pages and links; nothing is sent to them
  'DEMO_PASSWORD' // the demo people's password
]);
const LOOKS_LIKE_A_KEY_OR_AN_ADDRESS = /_(KEY|KEY_ID|TOKEN|SECRET|PASS|PASSWORD|USER|URL|URI|HOST|ENDPOINT|BUCKET|WEBHOOK|CHAT_ID|CLOUD_NAME)$/;

test('the search finds the settings the server reads (the checks below mean something)', () => {
  expect(serverReads.size).toBeGreaterThan(80);
  ['JWT_SECRET', 'EMAIL_SMTP_HOST', 'AI_BASE_URL', 'S3_ENDPOINT', 'SLACK_WEBHOOK_URL'].forEach(name => expect([...serverReads]).toContain(name));
});

test('every setting in the list is one the server reads, and one server/.env.example names', () => {
  expect(listed.length).toBe(new Set(listed).size);
  expect(listed.filter(name => !serverReads.has(name))).toEqual([]);
  const example = read('.env.example');
  expect(listed.filter(name => !new RegExp(`^${name}=`, 'm').test(example))).toEqual([]);
});

test('every key or address the server reads is in the list, or is known to reach nothing outside', () => {
  const unplaced = [...serverReads].filter(name => LOOKS_LIKE_A_KEY_OR_AN_ADDRESS.test(name) && !listed.includes(name) && !STAYS.has(name));
  expect(unplaced).toEqual([]);
  // (and nothing is in both)
  expect(listed.filter(name => STAYS.has(name))).toEqual([]);
});

test('email, the channels, file storage and the AI are in it by the names their code reads', () => {
  // Email: what config.js reads to switch it on (the port only tunes it)
  const email = [...settingsRead(read('config.js'))].filter(name => /^EMAIL_SMTP_/.test(name) && name !== 'EMAIL_SMTP_PORT');
  expect(email.sort()).toEqual(['EMAIL_SMTP_HOST', 'EMAIL_SMTP_PASS', 'EMAIL_SMTP_USER']);
  expect(OUTSIDE_SERVICES.email.slice().sort()).toEqual(email);

  // The channels: each field's setting in services/channelService.js (Slack, Teams, the webhook, Telegram)
  const channels = [...read('services/channelService.js').matchAll(/\benv:\s*'([A-Z0-9_]+)'/g)].map(one => one[1]);
  expect(channels).toEqual(expect.arrayContaining(['SLACK_WEBHOOK_URL', 'TEAMS_WEBHOOK_URL', 'ALERT_WEBHOOK_URL', 'TELEGRAM_BOT_TOKEN']));
  expect(OUTSIDE_SERVICES.channels.slice().sort()).toEqual(channels.sort());

  // File storage: S3 and Cloudinary (utils/fileStorage.js)
  expect(OUTSIDE_SERVICES.files).toEqual(expect.arrayContaining([
    'S3_BUCKET', 'S3_ENDPOINT', 'S3_ACCESS_KEY_ID', 'S3_SECRET_ACCESS_KEY',
    'CLOUDINARY_CLOUD_NAME', 'CLOUDINARY_API_KEY', 'CLOUDINARY_API_SECRET'
  ]));

  // The AI: the paid providers' keys and a plant's own AI server
  expect(OUTSIDE_SERVICES.ai).toEqual(expect.arrayContaining(['OPENAI_API_KEY', 'ANTHROPIC_API_KEY', 'GOOGLE_API_KEY', 'AI_BASE_URL']));
});

test('switching them off blanks every one, and recording Merlin keeps only the AI', () => {
  const set = () => Object.fromEntries([...listed, 'JWT_SECRET', 'MONGO_URI'].map(name => [name, 'set']));

  const all = switchOffOutsideServices(set());
  expect(listed.filter(name => all[name] !== '')).toEqual([]);
  expect(all).toMatchObject({ JWT_SECRET: 'set', MONGO_URI: 'set' });

  const recording = switchOffOutsideServices(set(), { keep: ['ai'] });
  expect(listed.filter(name => recording[name] === 'set')).toEqual(OUTSIDE_SERVICES.ai);

  // With nothing set beforehand the names are there and blank, so server/.env cannot fill them
  expect(Object.keys(switchOffOutsideServices({})).sort()).toEqual(listed.slice().sort());
});

test('the seed, the meeting and the recording take the list, and dev:demo blanks only real names', () => {
  for (const file of ['simulator/index.js', 'scripts/meeting.js', 'simulator/merlinSession.js']) {
    const source = read(file);
    expect(`${file}: ${/require\('\.\.\/config\/outsideServices'\)/.test(source)}`).toBe(`${file}: true`);
    // (no list of its own beside it)
    expect(`${file}: ${listed.filter(name => source.includes(`'${name}'`))}`).toBe(`${file}: `);
  }

  const { scripts } = JSON.parse(fs.readFileSync(path.join(root, '..', 'package.json'), 'utf8'));
  const blanked = [...scripts['dev:demo'].matchAll(/(?:^|\s)([A-Z][A-Z0-9_]+)=(?=\s)/g)].map(one => one[1]);
  expect(blanked).toEqual(expect.arrayContaining(['EMAIL_SMTP_HOST', 'TELEGRAM_BOT_TOKEN']));
  expect(blanked.filter(name => !listed.includes(name))).toEqual([]);
});
