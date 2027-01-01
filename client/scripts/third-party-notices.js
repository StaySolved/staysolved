// client/scripts/third-party-notices.js
// Writes public/third-party-notices.txt before each build: every package the browser app
// ships (dependencies, and theirs), with its version, licence and licence text, so the
// notices those licences ask for travel with every copy. The signed-in
// app's About window links to it. Build tools (devDependencies) don't ship and aren't listed.

const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const seen = new Map();

function packageDir(name, from) {
  // Node's own lookup: the nearest node_modules up from the package that needs it
  for (let dir = from; ; dir = path.dirname(dir)) {
    const candidate = path.join(dir, 'node_modules', name);
    if (fs.existsSync(path.join(candidate, 'package.json'))) return candidate;
    if (dir === path.dirname(dir)) return null;
  }
}

function visit(name, from) {
  const dir = packageDir(name, from);
  if (!dir || seen.has(dir)) return;
  const pkg = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'));
  const licenceFile = fs.readdirSync(dir).find(f => /^(licen[cs]e|copying)(\..*)?$/i.test(f));
  seen.set(dir, {
    name: pkg.name,
    version: pkg.version,
    licence: typeof pkg.license === 'string' ? pkg.license : (pkg.license?.type || (pkg.licenses || []).map(l => l.type || l).join(' OR ') || 'see the package'),
    text: licenceFile ? fs.readFileSync(path.join(dir, licenceFile), 'utf8').trim() : ''
  });
  Object.keys(pkg.dependencies || {}).forEach(dep => visit(dep, dir));
}

// Build and test tools, should one ever be listed under dependencies again: they build,
// test or optimise the app
// and never reach the browser
const BUILD_ONLY = /^(react-scripts|@testing-library\/|@babel\/|svgo$|nth-check$|web-vitals$)/;

const app = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
Object.keys(app.dependencies || {}).filter(dep => !BUILD_ONLY.test(dep)).forEach(dep => visit(dep, root));

const entries = [...seen.values()].sort((a, b) => a.name.localeCompare(b.name) || a.version.localeCompare(b.version));
const out = [
  `Third-party software in ${app.name} (the browser app)`,
  `${entries.length} packages. StaySolved itself is free software under the GNU AGPL-3.0.`,
  '',
  ...entries.flatMap(e => [`${'='.repeat(78)}`, `${e.name} ${e.version} (${e.licence})`, '', e.text || '(no licence file in the package)', ''])
].join('\n');
fs.writeFileSync(path.join(root, 'public', 'third-party-notices.txt'), `${out}\n`);
console.log(`third-party-notices.txt: ${entries.length} packages`);
