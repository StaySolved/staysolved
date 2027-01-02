// tests/site.test.js
// The server serves the built app (middleware/serveClient.js) with each page's head tags
// (services/siteService.js): on the demo site the landing page and install guide can be
// indexed, with titles, link previews, structured data and their words; every other page,
// and every page of a plant's own install, says noindex.

const fs = require('fs');
const os = require('os');
const path = require('path');
const request = require('supertest');
const { startTestApp, stopTestApp } = require('./helpers/testApp');

const build = fs.mkdtempSync(path.join(os.tmpdir(), 'staysolved-build-'));
let app;

beforeAll(async () => {
  // A build like the client's: minified, with the placeholder the server fills in
  fs.mkdirSync(path.join(build, 'static', 'js'), { recursive: true });
  fs.writeFileSync(path.join(build, 'index.html'),
    '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>StaySolved</title><meta name="staysolved-seo" content=""><script defer="defer" src="/static/js/main.1.js"></script></head><body><div id="root"></div></body></html>');
  fs.writeFileSync(path.join(build, 'static', 'js', 'main.1.js'), 'console.log(1)');
  // The public pages as client/scripts/prerender.mjs draws them (a "$&" must stay a "$&")
  fs.writeFileSync(path.join(build, '.public-pages.json'), JSON.stringify({
    '/': '<h1>Same jam</h1><p>It costs $& and $1</p>', '/install': '<h1>Run it yourself</h1>'
  }));
  process.env.CLIENT_BUILD_DIR = build;
  process.env.SITE_URL = 'https://demo.example.com/';
  process.env.GITHUB_URL = 'https://github.com/example/staysolved';
  app = await startTestApp();
});

afterAll(async () => {
  ['CLIENT_BUILD_DIR', 'SITE_URL', 'GITHUB_URL', 'DEMO_MODE'].forEach((key) => { delete process.env[key]; });
  fs.rmSync(build, { recursive: true, force: true });
  await stopTestApp();
});

describe('a plant\'s own install', () => {
  beforeAll(() => { delete process.env.DEMO_MODE; });

  test('serves the app on any page, never indexed', async () => {
    const res = await request(app).get('/dashboard').set('Accept', 'text/html');
    expect(res.status).toBe(200);
    expect(res.text).toContain('<div id="root"></div>');
    expect(res.text).toContain('content="noindex, nofollow"');
    expect(res.text).not.toContain('og:title');
    expect(res.headers['cache-control']).toBe('no-cache');
    expect(res.headers['content-security-policy']).toContain("script-src 'self'");
    // A training's video plays in the page (TrainingDetails.js)
    expect(res.headers['content-security-policy']).toContain('frame-src https://www.youtube.com https://player.vimeo.com');
  });

  test('never shows the demo site\'s words, on its front page either', async () => {
    for (const page of ['/', '/install']) {
      const { text } = await request(app).get(page).set('Accept', 'text/html');
      expect(text).toContain('<div id="root"></div>');
      expect(text).toContain('noindex');
    }
    // and it has no such page to send a slash to
    expect((await request(app).get('/install/').set('Accept', 'text/html')).status).toBe(200);
  });

  test('robots.txt keeps crawlers out, and there is no sitemap', async () => {
    expect((await request(app).get('/robots.txt')).text).toBe('User-agent: *\nDisallow: /\n');
    expect((await request(app).get('/sitemap.xml')).status).toBe(404);
  });

  test('scripts are cached for a year; missing files and API paths are not pages', async () => {
    const script = await request(app).get('/static/js/main.1.js');
    expect(script.status).toBe(200);
    expect(script.headers['cache-control']).toContain('immutable');
    expect((await request(app).get('/static/js/missing.js')).status).toBe(404);
    expect((await request(app).get('/favicon-missing.png')).status).toBe(404);
    const api = await request(app).get('/api/no-such-route').set('Accept', 'text/html');
    expect(api.status).toBe(404);
    expect(api.text).not.toContain('<div id="root">');
  });
});

describe('the demo site', () => {
  beforeAll(() => { process.env.DEMO_MODE = 'true'; });

  test('the landing page has its title, description, link preview and structured data', async () => {
    const res = await request(app).get('/');
    expect(res.text).toMatch(/<title>StaySolved: open-source issue tracking for manufacturing<\/title>/);
    expect(res.text).toContain('<link rel="canonical" href="https://demo.example.com/" />');
    expect(res.text).toContain('<meta property="og:image" content="https://demo.example.com/og-image.png" />');
    expect(res.text).toContain('content="index, follow');
    const json = JSON.parse(res.text.match(/<script type="application\/ld\+json">(.*?)<\/script>/)[1]);
    const appData = json['@graph'].find(n => n['@type'] === 'SoftwareApplication');
    expect(appData.offers.price).toBe('0');
    expect(json['@graph'].find(n => n['@type'] === 'SoftwareSourceCode').codeRepository).toBe('https://github.com/example/staysolved');
    expect(res.text).not.toContain('staysolved-seo');
  });

  test('the install guide is indexed too; app pages are not', async () => {
    expect((await request(app).get('/install')).text).toContain('<link rel="canonical" href="https://demo.example.com/install" />');
    const dashboard = await request(app).get('/dashboard');
    expect(dashboard.text).toContain('noindex');
    expect(dashboard.text).not.toContain('canonical');
  });

  test('the public pages carry their words, for whoever runs no JavaScript; no other page does', async () => {
    expect((await request(app).get('/?utm_source=x')).text).toContain('<div id="root"><h1>Same jam</h1><p>It costs $& and $1</p></div>');
    expect((await request(app).get('/install')).text).toContain('<div id="root"><h1>Run it yourself</h1></div>');
    expect((await request(app).get('/dashboard')).text).toContain('<div id="root"></div>');
    // The file they come from is not a page of its own
    expect((await request(app).get('/.public-pages.json')).status).toBe(404);
  });

  test('a public page has one address: a slash at its end leads to it', async () => {
    const res = await request(app).get('/install/?from=x').set('Accept', 'text/html');
    expect(res.status).toBe(301);
    expect(res.headers.location).toBe('/install?from=x');
    expect((await request(app).get('//').set('Accept', 'text/html')).status).toBe(200);
  });

  test('robots.txt lets a crawler have all a public page needs, and keeps it out of the API', async () => {
    const robots = (await request(app).get('/robots.txt')).text;
    const rules = [...robots.matchAll(/^(Allow|Disallow): (.+)$/gm)].map(([, kind, rule]) => ({ allow: kind === 'Allow', rule }));
    // As the crawlers read it: the longest rule that fits decides, and no rule is a yes
    const allowed = (address) => {
      const fits = rules.filter(({ rule }) => (rule.endsWith('$') ? address === rule.slice(0, -1) : address.startsWith(rule)));
      fits.sort((a, b) => b.rule.length - a.rule.length);
      return fits.length ? fits[0].allow : true;
    };
    for (const address of ['/', '/install', '/?utm_source=linkedin', '/install?ref=x', '/sitemap.xml', '/static/js/main.1.js',
      '/favicon.ico', '/logo192.png', '/logo512.png', '/manifest.json', '/og-image.png', '/demo/cookie/report.jpg',
      // what the pages ask the server for as they open (client/src/publicPages.test.js)
      '/api/demo', '/api/auth/me']) expect([address, allowed(address)]).toEqual([address, true]);
    for (const address of ['/api/users', '/api/demo/merlin', '/api/auth/login', '/uploads/a.jpg', '/socket.io/?x=1']) {
      expect([address, allowed(address)]).toEqual([address, false]);
    }
    expect(robots).toContain('Sitemap: https://demo.example.com/sitemap.xml');
    const sitemap = (await request(app).get('/sitemap.xml')).text;
    expect(sitemap).toContain('<loc>https://demo.example.com/</loc>');
    expect(sitemap).toContain('<loc>https://demo.example.com/install</loc>');
  });
});
