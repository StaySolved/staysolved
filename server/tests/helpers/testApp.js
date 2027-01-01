// tests/helpers/testApp.js
// Starts the Express app (app.js) against a throwaway in-memory MongoDB.
//
// - Never touches Atlas or a developer's own database: MONGO_URI points at the in-memory server,
//   and startTestApp() refuses to continue if mongoose is connected anywhere else.
// - AI, Telegram, Cloudinary, S3, email and alert settings are blank, so tests call no
//   outside service and cost nothing.
// - A single-node replica set, because login uses a MongoDB transaction.

// Settings must be in place before app.js (and config.js) are loaded
process.env.NODE_ENV = 'test';
process.env.SETUP_CODE = 'off'; // tests/setup.test.js turns it on for its own checks
process.env.JWT_SECRET = 'test-only-jwt-secret-0123456789abcdef';
process.env.MONGO_URI = 'mongodb://127.0.0.1:1/not-used-yet';
// Fixed plant clock, so times in tests mean the same everywhere
process.env.FACILITY_TIMEZONE = 'America/New_York';
process.env.FACILITY_SHIFT_STARTS = '8,16,0';
for (const key of [
  'OPENAI_API_KEY', 'ANTHROPIC_API_KEY', 'GOOGLE_API_KEY',
  'TELEGRAM_BOT_TOKEN', 'TELEGRAM_CHAT_ID',
  'CLOUDINARY_CLOUD_NAME', 'CLOUDINARY_API_KEY', 'CLOUDINARY_API_SECRET',
  'EMAIL_SMTP_HOST', 'EMAIL_SMTP_USER', 'EMAIL_SMTP_PASS',
  'S3_BUCKET', 'S3_ENDPOINT', 'S3_ACCESS_KEY_ID', 'S3_SECRET_ACCESS_KEY',
  'SLACK_WEBHOOK_URL', 'TEAMS_WEBHOOK_URL', 'ALERT_WEBHOOK_URL', 'ALERT_WEBHOOK_SECRET',
  'SITE_URL'
]) {
  process.env[key] = '';
}

// Repeating timers the app starts as it loads (caches, rate-limit stores, queues, the token
// clean-up) outlive a test file and keep that file's whole copy of the app in memory: about
// 50 MB each, which ran the single test process out of memory once there were 55 files.
// Remember every one started from here on, and stop them when the file is done.
const startedIntervals = new Set();
const realSetInterval = global.setInterval;
global.setInterval = (...args) => {
  const timer = realSetInterval(...args);
  startedIntervals.add(timer);
  return timer;
};

const mongoose = require('mongoose');
const request = require('supertest');
const { MongoMemoryReplSet } = require('mongodb-memory-server');

let replSet;

// How many database operations the app has in flight. Work it starts after answering (the
// audit entry for a sign-in, issue analysis, embeddings) is cut off when the connection
// closes, and its failure then fails a file whose tests all passed. Waiting a fixed 300 ms
// was not enough on a busy computer (a full run lost safetyNames that way).
let inFlight = 0;
function countOperations() {
  const client = mongoose.connection.getClient();
  client.on('connectionCheckedOut', () => { inFlight += 1; });
  client.on('connectionCheckedIn', () => { inFlight = Math.max(0, inFlight - 1); });
}

/** Resolves once nothing has been in flight for `quiet` ms, or after `atMost` ms. */
async function databaseIdle({ quiet = 300, atMost = 5000 } = {}) {
  const giveUp = Date.now() + atMost;
  let quietSince = Date.now();
  while (Date.now() < giveUp) {
    if (inFlight > 0) quietSince = Date.now();
    else if (Date.now() - quietSince >= quiet) return true;
    await new Promise(resolve => setTimeout(resolve, 25));
  }
  return false;
}

/**
 * Start the in-memory database and return the Express app.
 */
async function startTestApp() {
  // The same major version as the bundled database (docker-compose.yml)
  replSet = await MongoMemoryReplSet.create({ binary: { version: process.env.MONGOMS_VERSION || '8.0.4' }, replSet: { count: 1, storageEngine: 'wiredTiger' } });
  const uri = replSet.getUri('staysolved-test');
  process.env.MONGO_URI = uri;

  // The driver loads Node's os module with a dynamic import, which Jest refuses without its
  // ES-module flag (left off: it kept every file's app in memory); given here, it needs none
  await mongoose.connect(uri, { runtimeAdapters: { os: require('os') } });
  countOperations();
  const { host } = mongoose.connection;
  if (!['127.0.0.1', 'localhost'].includes(host)) {
    throw new Error(`Refusing to run tests: connected to ${host}, not the in-memory database`);
  }

  const app = require('../../app');

  // Create every collection and index now. On a fresh database Mongoose builds them
  // lazily, and a build that overlaps a transaction (login uses one) fails with
  // "Unable to acquire IX lock".
  await Promise.all(Object.values(mongoose.models).map(model => model.init()));
  // Stand-ins for what server.js sets at startup
  const io = { emit: () => {}, to: () => io, in: () => io };
  app.locals.io = io;
  app.locals.services = {};
  return app;
}

async function stopTestApp() {
  // Work the app starts after answering may still be mid-query: wait until the database is
  // idle, and don't fail a finished suite because closing interrupted what was left
  const idle = await databaseIdle();
  if (!idle) console.warn(`Test clean-up: the database was still busy after 5 s (${inFlight} in flight)`);
  await mongoose.disconnect().catch((error) => {
    if (!/client was closed/i.test(error.message)) throw error;
  });
  if (replSet) await replSet.stop();
  for (const timer of startedIntervals) clearInterval(timer);
  startedIntervals.clear();
  withdrawModules();
}

// ---------- Modules a plant is not offered yet ----------
// A module can be declared and kept working without being offered (modules/index.js). Its
// tests offer it for the length of their file; nothing outside the tests can.

const offeredForTest = new Map(); // key -> what its declaration said

/** Switch a module on or off without going through the API */
async function switchModule(key, on) {
  await require('../../models/PlantSettings').updateModules({ [key]: on });
  require('../../services/plantSettingsService').clearCache();
}

/** Offer a module plants are not offered yet, and switch it on, to test it */
async function offerModule(key) {
  const declaration = require('../../modules').getModule(key);
  if (!offeredForTest.has(key)) offeredForTest.set(key, declaration.offered);
  declaration.offered = true;
  await switchModule(key, true);
}

/**
 * Hold a module back as "declared, not offered yet", to test that case (no module is so
 * today). Returns what offers it again; stopTestApp does it too.
 */
function withholdModule(key) {
  const declaration = require('../../modules').getModule(key);
  const was = declaration.offered;
  if (!offeredForTest.has(key)) offeredForTest.set(key, was);
  declaration.offered = false;
  require('../../services/plantSettingsService').clearCache();
  return () => { declaration.offered = was; require('../../services/plantSettingsService').clearCache(); };
}

/** Put the declarations back as they were (stopTestApp does this) */
function withdrawModules() {
  const { getModule } = require('../../modules');
  for (const [key, was] of offeredForTest) getModule(key).offered = was;
  offeredForTest.clear();
  require('../../services/plantSettingsService').clearCache();
}

/**
 * Create a user whose role holds the given permissions, and return a supertest
 * agent logged in with the app's own cookies.
 * @param {string[]} permissionKeys - keys from config/permissions.js
 */
async function createAgentWithPermissions(app, permissionKeys, { email, password = 'Test-Pass-123!', roleKey } = {}) {
  const Permission = require('../../models/Permission');
  const Role = require('../../models/Role');
  const User = require('../../models/User');
  const { SYSTEM_PERMISSIONS } = require('../../config/permissions');

  const permissions = await Promise.all(permissionKeys.map((key) => {
    const p = SYSTEM_PERMISSIONS[key];
    return Permission.findOneAndUpdate(
      { key },
      { name: p.name, key, description: p.description, category: p.category, module: p.module, isSystem: true },
      { upsert: true, returnDocument: 'after' }
    );
  }));
  const key = roleKey || `test_${permissionKeys.join('_').toLowerCase()}`.slice(0, 50);
  const role = await Role.findOneAndUpdate(
    { key },
    { name: key, key, description: 'Test role', permissions: permissions.map(p => p._id) },
    { upsert: true, returnDocument: 'after' }
  );
  await User.create({ name: key, email: email || `${key}@test.local`, password, dynamicRole: role._id, isVerified: true });

  const agent = request.agent(app);
  const res = await agent.post('/api/auth/login').send({ email: email || `${key}@test.local`, password });
  if (res.status !== 200) {
    throw new Error(`Test login failed (${res.status}): ${JSON.stringify(res.body)}`);
  }
  return agent;
}

/** A Super Admin user, logged in. */
function createAdminAgent(app, { email = 'admin@test.local', password = 'Test-Pass-123!' } = {}) {
  return createAgentWithPermissions(app, ['SUPER_ADMIN'], { email, password, roleKey: 'test_admin' });
}

/**
 * What a person of a starter role may do on a new install, as a list of permissions: a test
 * that acts as a technician holds what a technician holds (modules/, starterRoles.js).
 * @param {'plant_manager'|'supervisor'|'technician'|'quality_tech'|'operator'} role
 */
const starter = role => require('../../modules').starterPermissions(role);

module.exports = { starter, startTestApp, stopTestApp, createAdminAgent, createAgentWithPermissions, offerModule, withholdModule, switchModule };
