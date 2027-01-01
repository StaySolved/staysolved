// tests/signedActions.test.js
// A few actions need the person's electronic signature (their password again): changes to
// changeover checklist templates, deleting a help request reason, waiving a training.
// The screens for these never asked for one, so each was refused. This pins the server's
// side: refused without it or with a wrong one, done with it.

const { startTestApp, stopTestApp, createAdminAgent } = require('./helpers/testApp');

let admin;
const sign = { signature_password: 'Test-Pass-123!' };

beforeAll(async () => {
  admin = await createAdminAgent(await startTestApp());
  await admin.put('/api/plant-settings/modules').send({ modules: { training: true } });
});
afterAll(stopTestApp);

test('a changeover checklist is written, changed and switched off only with a signature', async () => {
  // (a changeover's checklist is a check of the kind "changeover": tests/changeovers.test.js works one)
  const checklist = { name: 'Allergen changeover', kind: 'changeover', fields: [{ name: 'Stop the line and clear all product', type: 'pass_fail', minutes: 5 }] };
  expect((await admin.post('/api/checks/plans').send(checklist)).status).toBe(400);
  expect((await admin.post('/api/checks/plans').send({ ...checklist, signature_password: 'wrong' })).status).toBe(403);
  const created = await admin.post('/api/checks/plans').send({ ...checklist, ...sign });
  expect(created.status).toBe(201);
  const id = created.body.data._id;

  expect((await admin.put(`/api/checks/plans/${id}`).send({ ...checklist, name: 'Allergen changeover v2' })).status).toBe(400);
  expect((await admin.put(`/api/checks/plans/${id}`).send({ ...checklist, name: 'Allergen changeover v2', ...sign })).status).toBe(200);
  // ...and it cannot be slipped past by calling it another kind
  expect((await admin.put(`/api/checks/plans/${id}`).send({ ...checklist, kind: 'pm', isActive: false })).status).toBe(400);
  expect((await admin.put(`/api/checks/plans/${id}`).send({ ...checklist, isActive: false, ...sign })).status).toBe(200);
});

test('the audit log says which request each signature signed', async () => {
  const AuditLog = require('../models/AuditLog');
  const checklist = { name: 'Signed for the log', kind: 'changeover', fields: [{ name: 'Clear the line', type: 'pass_fail' }] };
  const created = await admin.post('/api/checks/plans').send({ ...checklist, ...sign });
  expect(created.status).toBe(201);
  await new Promise(resolve => setTimeout(resolve, 200));
  const entry = await AuditLog.findOne({ action: 'SIGNATURE_VERIFIED' }).sort({ createdAt: -1 }).lean();
  expect(entry.after.signed).toEqual({ method: 'POST', path: '/api/checks/plans' });
});

test('a signed action is refused, and nothing changes, when its audit entry cannot be written', async () => {
  const AuditLog = require('../models/AuditLog');
  const CheckPlan = require('mongoose').model('CheckPlan');
  const checklist = { name: 'Signed with no log', kind: 'changeover', fields: [{ name: 'Clear the line', type: 'pass_fail' }] };
  const broken = jest.spyOn(AuditLog, 'create').mockRejectedValueOnce(new Error('the log is down'));
  const refused = await admin.post('/api/checks/plans').send({ ...checklist, ...sign });
  broken.mockRestore();
  expect(refused.status).toBe(503);
  expect(refused.body.message || refused.body.error?.message).toMatch(/audit log/);
  expect(await CheckPlan.countDocuments({ name: 'Signed with no log' })).toBe(0);
  // ...and goes through once the log can be written
  expect((await admin.post('/api/checks/plans').send({ ...checklist, ...sign })).status).toBe(201);
});
