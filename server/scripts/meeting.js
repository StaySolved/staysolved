// server/scripts/meeting.js
// The demo shown in person: `npm run meeting` from the repo root.
//
// A fresh cookie plant on this computer, with the history ending now, the role buttons and
// Merlin's recorded answers, and nothing view only (config/demoMode.js, isMeeting): one
// person drives it, so everything can be clicked. It needs no internet: the database is
// in memory and the client is built here, so a plant's Wi-Fi doesn't matter. Nothing goes
// to Atlas, and whatever was done is gone when it stops (Ctrl+C); the next one starts clean.
//
// AI, email, Telegram, the plant's channels and uploads stay off, as on the demo site.
// MEETING_PORT picks the port (4000), MEETING_PACK the plant (cookie).

const path = require('path');
const { spawn } = require('child_process');

const { switchOffOutsideServices } = require('../config/outsideServices');

const SERVER = path.join(__dirname, '..');
const CLIENT = path.join(SERVER, '..', 'client');
const PORT = process.env.MEETING_PORT || '4000';
const PACK = process.env.MEETING_PACK || 'cookie';
const DB = 'staysolved-meeting';

const say = message => console.log(`[meeting] ${message}`);

/** Runs a program to its end; rejects when it fails */
const run = (command, args, options) => new Promise((resolve, reject) => {
  // (spawn, not spawnSync: the in-memory database writes its log to this process, and
  // stalls when nobody reads it)
  const child = spawn(command, args, { stdio: 'inherit', ...options });
  child.on('exit', code => (code === 0 ? resolve() : reject(new Error(`${command} ${args.join(' ')} failed (${code})`))));
});

// Every outside service blank, so server/.env's keys are never read (dotenv leaves a set
// variable alone, an empty one too)
const NO_OUTSIDE = switchOffOutsideServices({});

async function main() {
  let MongoMemoryReplSet;
  try {
    ({ MongoMemoryReplSet } = require('mongodb-memory-server'));
  } catch (error) {
    say('The in-memory database is not installed: run `npm install` in server/ first.');
    process.exit(1);
  }

  say('Building the screens...');
  await run('npm', ['run', 'build'], { cwd: CLIENT });

  say('Starting a database on this computer...');
  // (a replica set of one: the app uses transactions)
  const mongo = await MongoMemoryReplSet.create({ replSet: { name: 'meeting', count: 1 } });
  const uri = mongo.getUri();
  const env = { ...process.env, ...NO_OUTSIDE, MONGO_URI: uri };

  let server = null;
  let stopping = false;
  const stop = async (code = 0) => {
    if (stopping) return;
    stopping = true;
    say('Stopping: everything done in this meeting is thrown away.');
    if (server && server.exitCode === null) {
      server.kill('SIGTERM');
      await new Promise(resolve => { server.on('exit', resolve); setTimeout(resolve, 5000); });
    }
    await mongo.stop();
    process.exit(code);
  };
  process.on('SIGINT', () => stop());
  process.on('SIGTERM', () => stop());

  try {
    say(`Building the ${PACK} plant, with its history ending now (a minute or two)...`);
    await run('node', ['simulator/index.js', '--pack', PACK, '--db', DB], { cwd: SERVER, env });
  } catch (error) {
    say(error.message);
    return stop(1);
  }

  server = spawn('node', ['server.js'], {
    cwd: SERVER,
    stdio: 'inherit',
    env: {
      ...env,
      MONGO_DB_NAME: DB,
      PORT,
      NODE_ENV: 'development',
      CLIENT_BUILD_DIR: path.join(CLIENT, 'build'),
      SETUP_CODE: 'off',
      DEMO_MODE: 'true',
      DEMO_MEETING: 'true',
      DEMO_SITES: ''
    }
  });
  server.on('exit', (code) => { if (!stopping) { say(`The app stopped (${code}).`); stop(1); } });

  say(`Open http://localhost:${PORT} and pick a role. Ctrl+C here ends the meeting.`);
  return undefined;
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
