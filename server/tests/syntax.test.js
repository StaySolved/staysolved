// tests/syntax.test.js
// Every server file parses. Many files are loaded only when first used (Merlin's tools,
// for example), so a typo in one can pass every other test and still break a feature.

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const Module = require('module');

const root = path.join(__dirname, '..');
const SKIP = new Set(['node_modules', 'coverage', 'logs', 'uploads']);

function jsFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (entry.name.startsWith('.') || SKIP.has(entry.name)) return [];
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return jsFiles(full);
    return entry.name.endsWith('.js') ? [full] : [];
  });
}

// A new install's administrator holds SUPER_ADMIN and nothing else, so a check written as
// permissions.includes('SOME_PERMISSION') refuses that person. Eight such checks did (defer,
// reopen, training answers). Use req.user.hasPermission('X') or
// holdsPermission(list, 'X') from config/permissions.js.
test('no permission is checked by hand', () => {
  const byHand = /permissions(\s*\|\|\s*\[\]\))?\??\.includes\(\s*'(?!SUPER_ADMIN')[A-Z_]+'/i;
  const allowed = new Set(['config/permissions.js', 'middleware/auth.js']);
  const found = jsFiles(root)
    .map(f => path.relative(root, f))
    .filter(file => !file.startsWith('tests/') && !allowed.has(file))
    .flatMap(file => fs.readFileSync(path.join(root, file), 'utf8').split('\n')
      .map((line, i) => (byHand.test(line) ? `${file}:${i + 1}` : null))
      .filter(Boolean));
  expect(found).toEqual([]);
});

// config.js reads NODE_ENV once, and unset means production. Places that read it themselves
// took unset as "not production": a server error sent its stack to the browser, and CORS
// let the development addresses in.
test('NODE_ENV is read only through config.js', () => {
  const found = jsFiles(root)
    .map(f => path.relative(root, f))
    .filter(file => !file.startsWith('tests/') && !file.startsWith('scripts/') && file !== 'config.js')
    .filter(file => fs.readFileSync(path.join(root, file), 'utf8').includes('process.env.NODE_ENV'));
  expect(found).toEqual([]);
});

// "Inactive" must not be a second word for "deleted". Eight routes turned an update with
// isActive false into a soft delete, so the record left every list and isActive true could
// never bring it back (tests/inactive.test.js). A record that can be switched off uses
// softDeletePlugin's { switchOff: true } and setActive() from services/optionLists.js.
test('no update deletes a record under the name "inactive"', () => {
  const found = jsFiles(root)
    .map(f => path.relative(root, f))
    .filter(file => file.startsWith('routes/'))
    .flatMap((file) => {
      const lines = fs.readFileSync(path.join(root, file), 'utf8').split('\n');
      return lines
        .map((line, i) => (/isActive === false/.test(line) && /deletedAt\s*=/.test(lines.slice(i, i + 3).join(' ')) ? `${file}:${i + 1}` : null))
        .filter(Boolean);
    });
  expect(found).toEqual([]);
});

test.each(jsFiles(root).map(f => path.relative(root, f)))('%s parses', (file) => {
  const source = fs.readFileSync(path.join(root, file), 'utf8').replace(/^#!.*/, '');
  expect(() => new vm.Script(Module.wrap(source), { filename: file })).not.toThrow();
});

// GitHub runs nothing from a workflow file it can't read, and says so only on its Actions
// page. Two lines left behind by the move to Vite stopped every test and build there.
test('the GitHub workflows and the compose files are valid YAML', () => {
  const yaml = require('js-yaml');
  // Compose's own tags (docker-compose.demo.yml empties a list with !reset)
  const schema = yaml.Schema.create(['!reset', '!override'].flatMap(tag =>
    ['scalar', 'sequence', 'mapping'].map(kind => new yaml.Type(tag, { kind, construct: data => data }))));
  const repo = path.join(root, '..');
  const workflows = path.join(repo, '.github', 'workflows');
  const files = [
    ...fs.readdirSync(workflows).filter(name => /\.ya?ml$/.test(name)).map(name => path.join(workflows, name)),
    ...fs.readdirSync(repo).filter(name => /^docker-compose.*\.ya?ml$/.test(name)).map(name => path.join(repo, name))
  ];
  expect(files.length).toBeGreaterThan(2);
  const broken = files.flatMap((file) => {
    try {
      const parsed = yaml.safeLoad(fs.readFileSync(file, 'utf8'), { schema });
      // A workflow needs its jobs, and every step something to do
      if (file.startsWith(workflows)) {
        // (a job that runs another workflow has no steps of its own: that file is checked too)
        const steps = Object.values(parsed.jobs).filter(job => !job.uses).flatMap(job => job.steps);
        if (!steps.length || steps.some(step => !step.run && !step.uses)) return [`${path.relative(repo, file)}: a step with nothing to run`];
      }
      return [];
    } catch (error) {
      return [`${path.relative(repo, file)}: ${error.message.split('\n')[0]}`];
    }
  });
  expect(broken).toEqual([]);
});

// One plant's database keeps over 500 files open, and Docker may allow a container 1,024
test('the bundled database may open the files it needs', () => {
  const { services } = require('js-yaml').safeLoad(fs.readFileSync(path.join(root, '..', 'docker-compose.yml'), 'utf8'));
  expect(services.mongo.ulimits.nofile).toEqual({ soft: 64000, hard: 64000 });
});

// The compose files run the release this code is, so a plant that checks out a release
// gets its image, never whatever was published last. A
// release changes package.json's version and these defaults together. The install steps in the
// README and on the site check out the same release.
test('the compose files and the install steps name the version this code is', () => {
  const repo = path.join(root, '..');
  const { version } = JSON.parse(fs.readFileSync(path.join(repo, 'package.json'), 'utf8'));
  expect(JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version).toBe(version);
  for (const name of fs.readdirSync(repo).filter(file => /^docker-compose.*\.ya?ml$/.test(file))) {
    const tags = [...fs.readFileSync(path.join(repo, name), 'utf8').matchAll(/staysolved\}:\$\{STAYSOLVED_VERSION:-([^}]+)\}/g)].map(m => m[1]);
    expect(tags.length).toBeGreaterThan(0);
    tags.forEach(tag => expect(`${name}: ${tag}`).toBe(`${name}: ${version}`));
  }
  // (a line that says "for example" shows an update to some later release)
  const readme = fs.readFileSync(path.join(repo, 'README.md'), 'utf8').split('\n').filter(line => !line.includes('for example')).join('\n');
  const locales = path.join(repo, 'client', 'src', 'locales');
  const guides = fs.readdirSync(locales).filter(code => fs.existsSync(path.join(locales, code, 'site.json')))
    .map(code => [code, JSON.parse(fs.readFileSync(path.join(locales, code, 'site.json'), 'utf8')).installPage.cloneCommands]);
  for (const [name, text] of [['README.md', readme], ...guides]) {
    const tags = [...text.matchAll(/git checkout v(\d[\d.]*)/g)].map(m => m[1]);
    expect(tags.length).toBeGreaterThan(0);
    tags.forEach(tag => expect(`${name}: ${tag}`).toBe(`${name}: ${version}`));
  }
  expect(fs.readFileSync(path.join(repo, 'CHANGELOG.md'), 'utf8')).toContain(`\n## ${version}\n`);
});

// A page or a button offered to someone the server will refuse: the Safety Overview page once
// said "Access denied" to everyone but an administrator, because it asked for a permission
// that never existed. A page's and a menu entry's permissions are declared by its module and
// checked as the server starts (modules/index.js). This checks the rest: every permission a
// screen asks about by name is one a module declares.
test('every permission a screen asks about exists', () => {
  const { SYSTEM_PERMISSIONS } = require('../config/permissions');
  const client = path.join(root, '..', 'client', 'src');
  const asked = new Set();
  const read = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const file = path.join(dir, entry.name);
      if (entry.isDirectory()) read(file);
      else if (entry.name.endsWith('.js') && !entry.name.endsWith('.test.js')) {
        for (const one of fs.readFileSync(file, 'utf8').matchAll(/hasPermission\([^,()]+, '([A-Z_0-9]+)'\)/g)) asked.add(one[1]);
      }
    }
  };
  read(client);
  expect(asked.size).toBeGreaterThan(40);
  expect([...asked].filter(key => !SYSTEM_PERMISSIONS[key])).toEqual([]);
});

test('the test run loads ES modules only in the one file that needs them', () => {
  // With --experimental-vm-modules, Jest keeps every file's copy of the app in memory (an
  // empty file fails --detectLeaks), and the full run once died out of memory at file
  // 66. pdfjs is an ES module, so its test runs on its own after the rest (posttest).
  const { scripts } = require('../package.json');
  expect(scripts.test).not.toMatch(/experimental-vm-modules/);
  expect(scripts.test).toMatch(/--testPathIgnorePatterns=tests\/documentPages/);
  expect(scripts.posttest).toMatch(/--experimental-vm-modules .*tests\/documentPages\.test\.js/);
  // A test file that imports an ES module goes with documentPages, not in the main run
  const fs = require('fs');
  const path = require('path');
  const importing = fs.readdirSync(__dirname).filter(name => name.endsWith('.test.js') && name !== 'syntax.test.js')
    .filter(name => /await import\(/.test(fs.readFileSync(path.join(__dirname, name), 'utf8')));
  expect(importing.filter(name => name !== 'documentPages.test.js')).toEqual([]);
});
