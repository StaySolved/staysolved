// tests/backup.test.js
// deploy/backup.sh: two dated files, or none and an error; only its own older backups are
// ever deleted. A stand-in `docker` plays the two containers, each a folder on this computer,
// and writes down what it is asked. The commands themselves are the README's.

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const repo = path.join(__dirname, '..', '..');
const DATE = String.raw`\d{4}-\d{2}-\d{2}_\d{4}`;

const STAND_IN = `#!/usr/bin/env bash
printf '%s\\t%s\\n' "$PWD" "$*" >> "$STAND_IN_CALLS"
if [ -n "\${STAND_IN_FAILS:-}" ] && [[ "$*" == $STAND_IN_FAILS ]]; then echo "the stand-in's own trouble" >&2; exit 1; fi
shift                                   # compose
if [ "$1" = cp ]; then
  cp "$STAND_IN_BOXES/\${2%%:*}\${2#*:}" "$3"
  # (the disk filled up, or the connection dropped, half way)
  if [ -n "\${STAND_IN_CUTS:-}" ] && [[ "$2" == $STAND_IN_CUTS ]]; then echo half > "$3"; exit 1; fi
  exit 0
fi
shift 2                                 # exec -T
box="$STAND_IN_BOXES/$1"; shift
case "$1" in
  mongodump) echo 'the records' > "$box\${2#--archive=}" ;;
  sh) echo 'the photos' > "$box\${!#}" ;;
  rm) rm -f "$box$3" ;;
  touch) touch "$box$2" ;;
  *) echo "the stand-in does not know $1" >&2; exit 1 ;;
esac
`;

let work;      // everything of one test
let install;   // the plant's copy of the code, with the script in its deploy folder
let backups;   // where the backups go
beforeEach(() => {
  work = fs.mkdtempSync(path.join(os.tmpdir(), 'staysolved-backup-'));
  install = path.join(work, 'install');
  backups = path.join(work, 'drive');
  for (const folder of ['install/deploy', 'bin', 'boxes/mongo/tmp', 'boxes/app/tmp', 'boxes/app/data/uploads']) fs.mkdirSync(path.join(work, folder), { recursive: true });
  fs.copyFileSync(path.join(repo, 'deploy', 'backup.sh'), path.join(install, 'deploy', 'backup.sh'));
  fs.writeFileSync(path.join(work, 'bin', 'docker'), STAND_IN, { mode: 0o755 });
});
afterEach(() => fs.rmSync(work, { recursive: true, force: true }));

/** Runs it as cron would: from another folder, with next to nothing set */
function backUp({ args = [backups], env = {} } = {}) {
  const ran = spawnSync('bash', [path.join(install, 'deploy', 'backup.sh'), ...args], {
    cwd: os.tmpdir(), encoding: 'utf8',
    env: { PATH: `${path.join(work, 'bin')}:/usr/bin:/bin`, STAND_IN_CALLS: path.join(work, 'calls'), STAND_IN_BOXES: path.join(work, 'boxes'), ...env }
  });
  return { code: ran.status, said: ran.stdout, wrong: ran.stderr };
}
const calls = () => fs.readFileSync(path.join(work, 'calls'), 'utf8').trim().split('\n');
const files = (folder = backups) => (fs.existsSync(folder) ? fs.readdirSync(folder).sort() : []);
const inside = () => [...files(path.join(work, 'boxes/mongo/tmp')), ...files(path.join(work, 'boxes/app/tmp'))];
const marked = () => fs.existsSync(path.join(work, 'boxes/app/data/uploads/.last-backup'));

test('the database, then the photos, as two dated files only their owner can read; the mark comes last', () => {
  const { code, said } = backUp();
  expect(code).toBe(0);
  expect(files()).toEqual([expect.stringMatching(new RegExp(`^staysolved-db-${DATE}\\.archive$`)), expect.stringMatching(new RegExp(`^staysolved-uploads-${DATE}\\.tgz$`))]);
  const [db, uploads] = files();
  expect(db.match(DATE)[0]).toBe(uploads.match(DATE)[0]);
  expect(fs.readFileSync(path.join(backups, db), 'utf8')).toBe('the records\n');
  expect(fs.readFileSync(path.join(backups, uploads), 'utf8')).toBe('the photos\n');
  expect(files().map(name => fs.statSync(path.join(backups, name)).mode & 0o777)).toEqual([0o600, 0o600]);
  expect(inside()).toEqual([]);

  // Every command in the folder of docker-compose.yml, whatever folder it was started from
  expect(new Set(calls().map(call => call.split('\t')[0]))).toEqual(new Set([fs.realpathSync(install)]));
  expect(calls().map(call => call.split('\t')[1].replace(new RegExp(DATE, 'g'), 'DATE').replaceAll(backups, 'FOLDER'))).toEqual([
    'compose exec -T mongo mongodump --archive=/tmp/staysolved-db-DATE.archive',
    'compose cp mongo:/tmp/staysolved-db-DATE.archive FOLDER/staysolved-db-DATE.archive.unfinished',
    'compose exec -T mongo rm -f /tmp/staysolved-db-DATE.archive',
    'compose exec -T app sh -c tar czf "$1" -C /data/uploads . || [ $? -eq 1 ] sh /tmp/staysolved-uploads-DATE.tgz',
    'compose cp app:/tmp/staysolved-uploads-DATE.tgz FOLDER/staysolved-uploads-DATE.tgz.unfinished',
    'compose exec -T app rm -f /tmp/staysolved-uploads-DATE.tgz',
    'compose exec -T app touch /data/uploads/.last-backup'
  ]);
  expect(marked()).toBe(true);
  expect(said.trim().split('\n').pop()).toContain('server/.env is NOT in the backup');
});

test('without a folder they go to "backups" beside the compose file, which git and the image leave out', () => {
  expect(backUp({ args: [] }).code).toBe(0);
  expect(files(path.join(install, 'backups'))).toHaveLength(2);
  const lines = file => fs.readFileSync(path.join(repo, file), 'utf8').split('\n');
  expect(lines('.gitignore')).toContain('/backups/');
  expect(lines('.dockerignore')).toContain('backups');
});

test('it keeps the newest of its own backups and deletes nothing else', () => {
  fs.mkdirSync(backups);
  const old = ['2026-01-05_0230', '2026-01-06_0230', '2026-01-07_0230', '2026-01-08_0230'];
  const pair = date => [`staysolved-db-${date}.archive`, `staysolved-uploads-${date}.tgz`];
  const others = ['staysolved-db-before-the-move.archive', 'staysolved-db-2020-01-01.archive', 'staysolved-db-2020-01-01_0230.archive.copy', 'another-db-2020-01-01_0230.archive', 'server.env'];
  [...old.flatMap(pair), ...others].forEach(name => fs.writeFileSync(path.join(backups, name), name));
  // (half of a pair, as left by someone who moved the other file, counts as that day's)
  fs.rmSync(path.join(backups, pair(old[0])[1]));

  const run = backUp({ env: { BACKUP_KEEP: '3' } });
  expect(run).toMatchObject({ code: 0, wrong: '' });
  const left = files();
  expect(left).toEqual(expect.arrayContaining([...others, ...pair(old[2]), ...pair(old[3])]));
  expect(left).toHaveLength(others.length + 6);
  [...pair(old[0]), ...pair(old[1])].forEach(name => expect(left).not.toContain(name));
});

test('fourteen are kept unless it is told otherwise; a number it cannot use is refused', () => {
  fs.mkdirSync(backups);
  for (let day = 10; day < 30; day++) fs.writeFileSync(path.join(backups, `staysolved-db-2026-01-${day}_0230.archive`), 'x');
  expect(backUp().code).toBe(0);
  expect(files().filter(name => name.startsWith('staysolved-db-'))).toHaveLength(14);
  for (const keep of ['0', 'all', '-3', '1.5']) {
    const before = files();
    const refused = backUp({ env: { BACKUP_KEEP: keep } });
    expect(refused.code).not.toBe(0);
    expect(refused.wrong).toContain('BACKUP_KEEP');
    expect(files()).toEqual(before);
  }
});

describe('when a step fails it ends with an error, says which, and leaves no half backup', () => {
  const steps = [
    ['the database cannot be read', { STAND_IN_FAILS: '*mongodump*' }, 'reading the database'],
    ['its copy stops half way', { STAND_IN_CUTS: 'mongo:*' }, 'copying the database'],
    ['the photos cannot be packed', { STAND_IN_FAILS: '*tar czf*' }, 'packing the photos'],
    ['their copy stops half way', { STAND_IN_CUTS: 'app:*' }, 'copying the photos']
  ];
  test.each(steps)('%s', (_, env, step) => {
    fs.mkdirSync(backups);
    const older = ['staysolved-db-2026-01-05_0230.archive', 'staysolved-uploads-2026-01-05_0230.tgz'];
    older.forEach(name => fs.writeFileSync(path.join(backups, name), 'good'));
    const { code, wrong } = backUp({ env: { ...env, BACKUP_KEEP: '1' } });
    expect(code).not.toBe(0);
    expect(wrong).toMatch(new RegExp(`BACKUP FAILED while ${step}`));
    if (env.STAND_IN_FAILS) expect(wrong).toContain('the stand-in\'s own trouble');
    expect(files()).toEqual(older);
    expect(inside()).toEqual([]);
    expect(marked()).toBe(false);
  });

  test('the mark cannot be left: it says the two files are good', () => {
    const { code, wrong } = backUp({ env: { STAND_IN_FAILS: '*touch*' } });
    expect(code).not.toBe(0);
    expect(wrong).toContain('THE BACKUP IS MADE, BUT SOMETHING FAILED');
    expect(files()).toHaveLength(2);
  });

  test('a folder that cannot be made', () => {
    fs.writeFileSync(path.join(work, 'a-file'), '');
    const { code, wrong } = backUp({ args: [path.join(work, 'a-file', 'backups')] });
    expect(code).not.toBe(0);
    expect(wrong).toContain('BACKUP FAILED while making the folder');
  });
});

// A released image is never changed afterwards, so what has to be in it is checked here
test('the image carries the licence and the notices', () => {
  const last = fs.readFileSync(path.join(repo, 'Dockerfile'), 'utf8').split(/^FROM /m).pop();
  expect(last).toMatch(/^COPY LICENSE NOTICE \/app\/$/m);
  const leftOut = fs.readFileSync(path.join(repo, '.dockerignore'), 'utf8').split('\n');
  ['LICENSE', 'NOTICE'].forEach((name) => {
    expect(fs.existsSync(path.join(repo, name))).toBe(true);
    expect(leftOut).not.toContain(name);
  });
});
