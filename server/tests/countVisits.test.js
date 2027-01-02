// tests/countVisits.test.js
// The demo site's nightly count (deploy/count-visits.py): what it makes of a day's request
// log, and that no address ends up in what it writes.

const { execFileSync, spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const SCRIPT = path.join(__dirname, '..', '..', 'deploy', 'count-visits.py');
const FIREFOX = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:140.0) Gecko/20100101 Firefox/140.0';
const PHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1';
const GOOGLE = 'Mozilla/5.0 (Linux; Android 6.0.1) AppleWebKit/537.36 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)';
const line = (address, browser, request, status = 200, referrer = '-') => `${address} - - [14/Jan/2027:10:00:00 +0000] "${request} HTTP/1.1" ${status} 12 "${referrer}" "${browser}"`;

const LOG = [
  // A person from LinkedIn, who looks at both pages and opens the demo
  line('203.0.113.5', FIREFOX, 'GET /?from=LinkedIn', 200, 'https://www.linkedin.com/feed/'),
  line('203.0.113.5', FIREFOX, 'GET /api/auth/me', 401),
  line('203.0.113.5', FIREFOX, 'GET /install', 304, 'https://staysolved.com/'),
  line('203.0.113.5', FIREFOX, 'POST /api/auth/login'),
  line('203.0.113.5', FIREFOX, 'POST /api/auth/login', 401),
  // Another on a phone at the same plant; a name on the link that is no name
  line('203.0.113.5', PHONE, 'GET /?utm_source=%3Cscript%3Ea@b.example'),
  line('203.0.113.5', PHONE, 'GET /api/demo'),
  // A program that says it is a browser, and ones that say what they are
  line('198.51.100.9', FIREFOX, 'GET /'),
  line('198.51.100.10', 'curl/8.5.0', 'GET /'),
  line('198.51.100.11', 'Mozilla/5.0+(compatible; UptimeRobot/2.0; http://www.uptimerobot.com/)', 'HEAD /api/demo'),
  line('66.249.72.2', GOOGLE, 'GET /'),
  line('66.249.72.2', GOOGLE, 'GET /robots.txt'),
  line('66.249.72.2', GOOGLE, 'GET /install', 304),
  // What a stranger can send to break the count, or to put a formula into the spreadsheet
  line('198.51.100.12', 'zgrab/0.x', 'GET //[x'),
  line('203.0.113.5', FIREFOX, 'GET /', 200, 'http://[x'),
  line('203.0.113.5', FIREFOX, 'GET /?ref==1%2B1', 200, 'http://=webservice(char(104)&char(116),b2)&/'),
  'info: MongoDB connected successfully'
].join('\n');

// (a computer without Python, such as a Windows one, can still run the other tests)
const withPython = spawnSync('python3', ['--version']).status === 0 ? test : test.skip;
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'staysolved-visits-'));
afterAll(() => fs.rmSync(work, { recursive: true, force: true }));

withPython('people are counted once each, crawlers by name, and programs not at all', () => {
  fs.writeFileSync(path.join(work, 'log'), LOG);
  const said = execFileSync('python3', [SCRIPT, '--read', path.join(work, 'log')], { encoding: 'utf8' });
  expect(said.trim().split('\n')).toEqual([
    'home: 4', 'install: 1', 'visitors: 2', 'signins: 1', 'came_from: linkedin.com 1, webservicechar104char116b2 1',
    'link_names: linkedin 1, scriptab.example 1, 11 1', 'crawlers: Googlebot 2'
  ]);
  expect(said).not.toMatch(/203\.0|Firefox|iPhone/);
});

/**
 * A stand-in for Docker: every app's container was made at this time, and the first plant's
 * log is LOG
 */
function counter(madeAt) {
  fs.writeFileSync(path.join(work, 'docker'), `#!/bin/sh\ncase "$*" in\n  *" logs "*" app") cat "${path.join(work, 'log')}";;\n  *" ps "*) echo c1;;\n  inspect*) echo "${madeAt}";;\nesac\n`, { mode: 0o755 });
  const file = path.join(work, 'visits.csv');
  const env = { ...process.env, PATH: `${work}:${process.env.PATH}`, VISITS_FILE: file };
  return (day) => {
    execFileSync('python3', [SCRIPT, '--day', day], { env });
    return fs.readFileSync(file, 'utf8').trim().split(/\r?\n/);
  };
}

withPython('a day is one line per plant, and counting it again replaces it', () => {
  const count = counter('2027-01-01T00:00:00.123456789Z');
  ['2027-01-15', '2027-01-14'].forEach(count);
  const rows = count('2027-01-15');
  expect(rows[0]).toBe('day,plant,home,install,visitors,signins,came_from,link_names,crawlers,counted_at');
  expect(rows.slice(1).map(row => row.split(',').slice(0, 5).join())).toEqual([
    '2027-01-14,cookie,4,1,2', '2027-01-14,medical,0,0,0', '2027-01-14,automotive,0,0,0',
    '2027-01-15,cookie,4,1,2', '2027-01-15,medical,0,0,0', '2027-01-15,automotive,0,0,0'
  ]);
  expect(rows.join()).not.toMatch(/203\.0|Mozilla|=/);
});

withPython('an update in the middle of a day loses nothing: its two parts are added up', () => {
  counter('2027-01-01T00:00:00Z')('2027-01-20');
  // The update makes the apps anew, later than that count
  const rows = counter(new Date(Date.now() + 60000).toISOString())('2027-01-20');
  const cookie = rows.find(row => row.startsWith('2027-01-20,cookie'));
  expect(cookie).toContain('2027-01-20,cookie,8,2,4,2,"linkedin.com 2, webservicechar104char116b2 2"');
  expect(cookie).toContain('Googlebot 4');
});
