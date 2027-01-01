// tests/helpers/runScript.js
// Runs one of the repository's scripts as a person would, in a program of its own, on the
// test's throwaway database: what it prints and how it ends are what a person sees. Asynchronous,
// because the database the script talks to needs this program to keep running.

const { spawn } = require('child_process');
const path = require('path');

const repo = path.join(__dirname, '..', '..', '..');

/**
 * @param {string} file - from the repository's folder, e.g. 'scripts/createVectorIndex.js'
 * @param {object} [options] - { args: string[], env: settings that differ from the test's own }
 * @returns {Promise<{ code: number, output: string }>}
 */
const runScript = (file, { args = [], env = {} } = {}) => new Promise((resolve, reject) => {
  // Every setting is given here, because a script reads server/.env for the ones that are not
  const settings = { ...process.env, MONGO_DB_NAME: '', ...env };
  if (!/^mongodb:\/\/(127\.0\.0\.1|localhost)[:/]/.test(settings.MONGO_URI)) throw new Error('Refusing to run a script on anything but the in-memory database');
  const program = spawn(process.execPath, [path.join(repo, file), ...args], { cwd: path.join(repo, 'server'), env: settings });
  let output = '';
  program.stdout.on('data', (chunk) => { output += chunk; });
  program.stderr.on('data', (chunk) => { output += chunk; });
  program.on('error', reject);
  program.on('close', code => resolve({ code, output }));
});

module.exports = { runScript };
