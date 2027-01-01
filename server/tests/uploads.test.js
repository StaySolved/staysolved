// tests/uploads.test.js
// Without Cloudinary, photos are saved on the server's own disk or in S3-compatible storage
// (utils/fileStorage.js): shrunk, without their metadata, served as plain files that can't
// run as a page, and deleted with their issue. The S3 tests talk to a small
// stand-in S3 server inside this test, so nothing leaves this computer.

const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const sharp = require('sharp');
const request = require('supertest');
const { startTestApp, stopTestApp, createAdminAgent, createAgentWithPermissions } = require('./helpers/testApp');
const { createLine, reportRequest, ensureProblem } = require('./helpers/fixtures');
const { readStoredFile } = require('../utils/fileStorage');

let app;
let agent;
let line;
const uploads = fs.mkdtempSync(path.join(os.tmpdir(), 'staysolved-uploads-'));

/** A stand-in for S3 with path-style addresses (/<bucket>/<key>): enough to put, get and delete */
function fakeS3() {
  const objects = new Map();
  const server = http.createServer((req, res) => {
    const key = decodeURIComponent(req.url.split('?')[0]);
    if (req.method === 'PUT') {
      const chunks = [];
      req.on('data', c => chunks.push(c));
      req.on('end', () => {
        objects.set(key, Buffer.concat(chunks));
        res.writeHead(200, { ETag: '"1"' }).end();
      });
      return;
    }
    if (req.method === 'GET' || req.method === 'HEAD') {
      const body = objects.get(key);
      if (!body) {
        res.writeHead(404, { 'Content-Type': 'application/xml' })
          .end('<?xml version="1.0"?><Error><Code>NoSuchKey</Code><Message>Not found</Message></Error>');
        return;
      }
      res.writeHead(200, { 'Content-Length': body.length, 'Content-Type': 'binary/octet-stream' });
      res.end(req.method === 'GET' ? body : undefined);
      return;
    }
    if (req.method === 'DELETE') {
      objects.delete(key);
      res.writeHead(204).end();
      return;
    }
    res.writeHead(405).end();
  });
  return { server, objects };
}

beforeAll(async () => {
  process.env.UPLOADS_DIR = uploads;
  app = await startTestApp();
  agent = await createAdminAgent(app);
  line = await createLine(agent, 'Line Uploads');
});

afterAll(async () => {
  delete process.env.UPLOADS_DIR;
  fs.rmSync(uploads, { recursive: true, force: true });
  await stopTestApp();
});

/** Report an issue with a large photo carrying camera metadata; returns the issue's id and its photo */
async function reportWithPhoto(description) {
  const photo = await sharp({ create: { width: 4000, height: 3000, channels: 3, background: '#888' } })
    .jpeg()
    .withExif({ IFD0: { Make: 'TestCam', Copyright: 'Someone' } })
    .toBuffer();
  expect((await sharp(photo).metadata()).exif).toBeDefined();

  await ensureProblem(description);
  const res = await reportRequest(agent, line._id, { description }).attach('images', photo, 'photo.jpg');
  expect(res.status).toBe(201);
  const issueId = (res.body.data.issue || res.body.data)._id;
  const full = await agent.get(`/api/lines/${line._id}/issues`);
  const issue = (full.body.data.issues || full.body.data).find(i => i._id === issueId);
  const attachment = issue.attachments[0];
  expect(attachment.url).toMatch(/^\/uploads\/staysolved-issues\/issue-.+\.jpg$/);
  return { issueId, attachment };
}

/** The photo is shrunk, has no metadata and is served as a plain file */
async function expectStoredSafely(url) {
  const meta = await sharp(await readStoredFile(url)).metadata();
  expect(meta.width).toBeLessThanOrEqual(1920);
  expect(meta.height).toBeLessThanOrEqual(1080);
  expect(meta.exif).toBeUndefined();

  // Only for someone signed in
  expect((await request(app).get(url)).status).toBe(401);
  const served = await agent.get(url);
  expect(served.status).toBe(200);
  expect(served.headers['content-type']).toBe('image/jpeg');
  expect(served.headers['x-content-type-options']).toBe('nosniff');
  expect(served.headers['content-security-policy']).toContain('sandbox');
}

describe('photos on the server\'s disk', () => {
  test('are shrunk, stripped of metadata, served safely and deleted with the issue', async () => {
    const { issueId, attachment } = await reportWithPhoto('Photo stored on disk');
    await expectStoredSafely(attachment.url);

    const file = path.join(uploads, attachment.url.replace('/uploads/', ''));
    expect(fs.existsSync(file)).toBe(true);
    expect((await agent.delete(`/api/lines/${line._id}/issues/${issueId}`)).status).toBe(200);
    expect(fs.existsSync(file)).toBe(false);
  });
});

describe('photos in S3-compatible storage', () => {
  const s3 = fakeS3();
  const S3_ENV = {
    S3_BUCKET: 'plant-files', S3_PREFIX: '/staysolved/', S3_REGION: 'us-east-1', S3_FORCE_PATH_STYLE: 'true',
    S3_ACCESS_KEY_ID: 'test-key', S3_SECRET_ACCESS_KEY: 'test-secret'
  };

  beforeAll(async () => {
    await new Promise(resolve => s3.server.listen(0, '127.0.0.1', resolve));
    Object.assign(process.env, S3_ENV, { S3_ENDPOINT: `http://127.0.0.1:${s3.server.address().port}` });
  });

  afterAll(async () => {
    for (const key of [...Object.keys(S3_ENV), 'S3_ENDPOINT']) delete process.env[key];
    await new Promise(resolve => s3.server.close(resolve));
  });

  test('are stored in the bucket under the prefix, served by this server and deleted with the issue', async () => {
    const before = fs.readdirSync(uploads, { recursive: true }).length;
    const { issueId, attachment } = await reportWithPhoto('Photo stored in S3');
    const key = `/plant-files/staysolved${attachment.url.replace('/uploads', '')}`;
    expect(s3.objects.has(key)).toBe(true);
    expect(fs.readdirSync(uploads, { recursive: true }).length).toBe(before);

    await expectStoredSafely(attachment.url);
    expect((await agent.get('/uploads/staysolved-issues/missing.jpg')).status).toBe(404);

    expect((await agent.delete(`/api/lines/${line._id}/issues/${issueId}`)).status).toBe(200);
    expect(s3.objects.has(key)).toBe(false);
  });
});

describe('an account that has ended', () => {
  test('stops opening files at once, not when its sign-in cookie runs out', async () => {
    const User = require('../models/User');
    const { attachment } = await reportWithPhoto('Ended account photo');
    const temp = await createAgentWithPermissions(app, ['VIEW_LINES'], { email: 'uploads-temp@test.local', roleKey: 'uploads_temp' });
    expect((await temp.get(attachment.url)).status).toBe(200);
    await User.updateOne({ email: 'uploads-temp@test.local' }, { $set: { endsOn: '2020-01-01' } });
    expect((await temp.get(attachment.url)).status).toBe(401);
    await User.updateOne({ email: 'uploads-temp@test.local' }, { $unset: { endsOn: 1 }, $set: { deletedAt: new Date() } });
    expect((await temp.get(attachment.url)).status).toBe(401);
  });
});

// Any program on the same host name can set a cookie, and one it writes badly comes here too
describe('a cookie that cannot be decoded', () => {
  test('is answered like any other, and does not hide the sign-in beside it', async () => {
    expect((await request(app).get('/uploads/x').set('Cookie', 'a=%')).status).toBe(401);
    const { attachment } = await reportWithPhoto('Photo beside a broken cookie');
    const mine = agent.jar.getCookies({ path: '/', domain: '127.0.0.1', secure: false, script: false })
      .map(c => `${c.name}=${c.value}`).join('; ');
    expect((await request(app).get(attachment.url).set('Cookie', `a=%; ${mine}`)).status).toBe(200);
  });
});

describe('deleting a screenshot by its id', () => {
  test('deletes only that kind of screenshot, never another stored file', async () => {
    const { attachment } = await reportWithPhoto('Photo nobody may delete from Help');
    const id = attachment.url.replace(/^\//, '');
    const help = await agent.delete(`/api/help/admin/screenshot/${encodeURIComponent(id)}`);
    expect(help.status).toBe(400);
    expect((await agent.get(attachment.url)).status).toBe(200);
  });
});

describe('stored addresses', () => {
  test('can only point at this server or Cloudinary, inside the uploads', async () => {
    await expect(readStoredFile('/uploads/../../etc/passwd')).rejects.toThrow(/Invalid file address/);
    await expect(readStoredFile('/uploads/%2e%2e/%2e%2e/etc/passwd')).rejects.toThrow(/Invalid file address/);
    await expect(readStoredFile('/uploads/.hidden')).rejects.toThrow(/Invalid file address/);
    await expect(readStoredFile('http://169.254.169.254/latest/meta-data')).rejects.toThrow(/only from this server or Cloudinary/);
  });
});
