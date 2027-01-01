// server/simulator/index.js
// Load a demo plant into its own database:  npm run seed  (from server/)
//
//   node simulator/index.js [--pack cookie|medical|automotive] [--db staysolved-cookie]
//
// - Uses MONGO_URI from server/.env, with the database name replaced by --db
//   (default "staysolved-<pack>", so staysolved-cookie for the cookie plant).
// - Wipes and rebuilds the database each run, but only if it is empty or was built
//   by this simulator (it keeps a "simulator_runs" marker). It refuses any other
//   database, so it can never wipe real plant data.
// - Demo users share one password: DEMO_PASSWORD, or the default in demoConfig.js.
// - Every setting that reaches an outside service (AI, the plant's channels, email, file
//   storage: config/outsideServices.js) is blanked for the run, so loading costs nothing
//   and sends nothing.

const path = require('path');

require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

require('../config/outsideServices').switchOffOutsideServices();

const mongoose = require('mongoose');

const { MARKER, demoPassword } = require('./demoConfig');
const { loadModels } = require('./loadModels');
// Never touch these, whatever the marker says: a plant's own database under its usual name,
// MongoDB's own, and any named in SEED_PROTECTED_DBS (a developer's own, comma-separated)
const PROTECTED_DBS = ['staysolved', 'admin', 'local', 'config',
  ...(process.env.SEED_PROTECTED_DBS || '').split(',').map(name => name.trim()).filter(Boolean)];

function parseArgs(argv) {
  const args = { pack: 'cookie', db: null };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--pack') args.pack = argv[++i];
    else if (argv[i] === '--db') args.db = argv[++i];
  }
  args.db = args.db || `staysolved-${args.pack}`;
  if (!/^[a-z0-9-]+$/.test(args.pack || '')) throw new Error(`Invalid pack name "${args.pack}"`);
  if (!/^[a-zA-Z0-9_-]+$/.test(args.db || '')) throw new Error(`Invalid database name "${args.db}"`);
  return args;
}

/** Make sure the database is empty or ours, then clear it. */
async function prepareDatabase(dbName) {
  if (PROTECTED_DBS.includes(dbName)) throw new Error(`Refusing to load a demo plant into "${dbName}"`);
  const db = mongoose.connection.db;
  const collections = (await db.listCollections({}, { nameOnly: true }).toArray()).map(c => c.name);
  if (collections.length > 0) {
    const marker = collections.includes(MARKER) && await db.collection(MARKER).findOne({});
    if (!marker) {
      throw new Error(`Database "${dbName}" already has data and was not built by the simulator. Nothing was changed.`);
    }
    // Drop collection by collection: needs only readWrite on this database, not dbAdmin
    for (const name of collections) await db.collection(name).drop();
  }
}

async function main() {
  const { pack: packName, db: dbName } = parseArgs(process.argv.slice(2));
  if (!process.env.MONGO_URI) throw new Error('MONGO_URI is not set (server/.env)');

  const pack = require(`./packs/${packName}`);
  const { buildPlant } = require('./engine');

  // No collection or index is made as the connection opens: mongoose would start building
  // them on the old plant's collections while prepareDatabase drops those, and an index
  // build cut off by a drop failed the whole load, leaving the database empty
  await mongoose.connect(process.env.MONGO_URI, { dbName, serverSelectionTimeoutMS: 30000, autoIndex: false, autoCreate: false });
  console.log(`Loading "${pack.name}" into database "${mongoose.connection.name}"`);

  await prepareDatabase(dbName);
  await mongoose.connection.db.collection(MARKER).insertOne({ pack: pack.key, startedAt: new Date() });

  // Load every model and build its collection and indexes first, as server.js does. Here
  // and not as the connection opens (see the connection above): the database is empty now
  loadModels();
  await Promise.all(Object.values(mongoose.models).map(async (model) => {
    await model.createCollection();
    await model.ensureIndexes();
  }));

  const password = demoPassword();
  const result = await buildPlant(pack, { password, log: line => console.log(line) });
  await mongoose.connection.db.collection(MARKER).updateOne({}, { $set: { finishedAt: new Date(), result: { issues: result.issues, changeovers: result.changeovers } } });

  // Someone who had just run the seed had the names and no password: it was in a file of the
  // code. The built-in one is printed; one you set yourself is not.
  const passwordLine = process.env.DEMO_PASSWORD
    ? 'They share the password you set as DEMO_PASSWORD.'
    : `They share one password: ${password}`;
  console.log('\nDone. Sign in as any of these:');
  result.logins.forEach(u => console.log(`  ${u.role.padEnd(14)} ${u.email}`));
  console.log(passwordLine);
  // Opened as a demo: its setup and accounts are view only (config/demoMode.js). Without
  // demo mode the administrator listed above signs in to an app where nothing is locked.
  console.log('\nOpen it as a demo:');
  console.log(`  with Docker: set DEMO_MODE=true in server/.env (and back to false for your own plant), then  MONGO_DB_NAME=${dbName} docker compose up -d`);
  console.log(`  from the code: "DEMO_DB_NAME=${dbName} npm run dev:demo" in the repo root`);
  if (!process.env.DEMO_PASSWORD) {
    console.log('On a server others can reach, set DEMO_PASSWORD in server/.env before loading, or keep demo mode on: the password above is the same on every install.');
  }
}

main()
  .then(() => mongoose.disconnect())
  .catch(async (err) => {
    console.error(`\nSimulator failed: ${err.message}`);
    await mongoose.disconnect().catch(() => {});
    process.exit(1);
  });
