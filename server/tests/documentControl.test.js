// tests/documentControl.test.js
// Document control (services/documentReadService.js): a new revision waits for someone else
// to approve it where the plant's rule asks; a document says which roles must read it; each
// person says they read and understood the version in use, and a new revision asks again.

const path = require('path');
const fs = require('fs');
const os = require('os');
const { startTestApp, stopTestApp, createAdminAgent, createAgentWithPermissions, starter } = require('./helpers/testApp');
const { expectStatus } = require('./helpers/fixtures');

let app;
let admin;
let writer;
let reader;
let file;
const data = res => res.body.data;

beforeAll(async () => {
  app = await startTestApp();
  admin = await createAdminAgent(app);
  await expectStatus(await admin.put('/api/plant-settings/modules').send({ modules: { documents: true } }), 200);
  writer = await createAgentWithPermissions(app, ['VIEW_DOCUMENTS', 'MANAGE_DOCUMENTS', 'APPROVE_DOCUMENTS'], { email: 'doc-writer@test.local', roleKey: 'doc_writer' });
  reader = await createAgentWithPermissions(app, [...starter('operator'), 'VIEW_DOCUMENTS'], { email: 'doc-reader@test.local', roleKey: 'doc_reader' });
  file = path.join(os.tmpdir(), `staysolved-doc-${process.pid}.txt`);
  fs.writeFileSync(file, 'Lock out the wrapper before clearing a jam.');
});
afterAll(async () => { try { fs.unlinkSync(file); } catch (error) { /* gone */ } await stopTestApp(); });

const upload = who => who.post('/api/documents').attach('document', file).field('title', 'Wrapper lockout');

test('who must read it; read and understood; a new revision asks again', async () => {
  const made = await upload(writer);
  expect(made.status).toBeLessThan(300);
  const first = made.body.data.document || made.body.data;
  const role = await require('../models/Role').findOne({ key: 'doc_reader' }).lean();
  await expectStatus(await reader.put(`/api/documents/documents/${first._id}/must-read`).send({ roles: [String(role._id)] }), 403);
  await expectStatus(await writer.put(`/api/documents/documents/${first._id}/must-read`).send({ roles: ['000000000000000000000001'] }), 400);
  await expectStatus(await writer.put(`/api/documents/documents/${first._id}/must-read`).send({ roles: [String(role._id)] }), 200);
  expect(data(await reader.get('/api/documents/documents/to-read')).documents.map(one => String(one._id))).toEqual([String(first._id)]);
  // In "Waiting for me" too
  expect(data(await reader.get('/api/waiting')).documents.toRead.map(one => one.title)).toEqual(['Wrapper lockout']);
  await expectStatus(await reader.post(`/api/documents/documents/${first._id}/read`), 200);
  expect(data(await reader.get('/api/documents/documents/to-read')).documents).toEqual([]);
  expect(data(await writer.get(`/api/documents/documents/${first._id}/readers`)).readers).toEqual([expect.objectContaining({ name: expect.any(String) })]);
  // A new revision (no approval asked): in use at once, and the reader is asked again
  const second = data(await expectStatus(await writer.post(`/api/documents/documents/${first._id}/revision`).attach('document', file), 201));
  expect(second).toMatchObject({ version: 2, isLatestVersion: true, approval: { waiting: false } });
  expect(data(await reader.get('/api/documents/documents/to-read')).documents.map(one => one.version)).toEqual([2]);
  // The old version is not the one in use: not read as it
  await expectStatus(await reader.post(`/api/documents/documents/${first._id}/read`), 409);
});

test('where the plant asks, a new revision waits for someone else to approve it', async () => {
  await expectStatus(await admin.put('/api/plant-settings/rules').send({ rules: { approveDocuments: true } }), 200);
  const made = await upload(writer);
  const first = made.body.data.document || made.body.data;
  const waiting = data(await expectStatus(await writer.post(`/api/documents/documents/${first._id}/revision`).attach('document', file), 201));
  expect(waiting).toMatchObject({ version: 2, isLatestVersion: false, approval: { waiting: true } });
  const AssetDocument = require('../models/AssetDocument');
  expect((await AssetDocument.findById(first._id).lean()).isLatestVersion).toBe(true);
  // Not by whoever uploaded it, not by someone who may not approve
  await expectStatus(await writer.post(`/api/documents/documents/${waiting._id}/approve`), 403);
  await expectStatus(await reader.post(`/api/documents/documents/${waiting._id}/approve`), 403);
  const approved = data(await expectStatus(await admin.post(`/api/documents/documents/${waiting._id}/approve`), 200));
  expect(approved).toMatchObject({ isLatestVersion: true, approval: { waiting: false, by: expect.anything() } });
  expect((await AssetDocument.findById(first._id).lean()).isLatestVersion).toBe(false);
  await expectStatus(await admin.post(`/api/documents/documents/${waiting._id}/approve`), 409);
});
