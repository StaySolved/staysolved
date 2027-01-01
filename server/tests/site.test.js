// tests/site.test.js
// The server serves the built app (middleware/serveClient.js) with each page's head tags
// (services/siteService.js): on the demo site the landing page and install guide can be
// indexed, with titles, link previews and structured data; every other page, and every
// page of a plant's own install, says noindex.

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
    expect(res.text).toContain('<div id="root">');
    expect(res.text).toContain('content="noindex, nofollow"');
    expect(res.text).not.toContain('og:title');
    expect(res.headers['cache-control']).toBe('no-cache');
    expect(res.headers['content-security-policy']).toContain("script-src 'self'");
    // A training's video plays in the page (TrainingDetails.js)
    expect(res.headers['content-security-policy']).toContain('frame-src https://www.youtube.com https://player.vimeo.com');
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

  test('robots.txt allows the public pages and lists the sitemap', async () => {
    const robots = (await request(app).get('/robots.txt')).text;
    expect(robots).toContain('Allow: /$');
    expect(robots).toContain('Allow: /install$');
    expect(robots).toContain('Disallow: /\n');
    expect(robots).toContain('Sitemap: https://demo.example.com/sitemap.xml');
    const sitemap = (await request(app).get('/sitemap.xml')).text;
    expect(sitemap).toContain('<loc>https://demo.example.com/</loc>');
    expect(sitemap).toContain('<loc>https://demo.example.com/install</loc>');
  });
});
