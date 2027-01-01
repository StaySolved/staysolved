// tests/anonymise.test.js
// Erasing a person: their reports stay, under a placeholder name; their
// contact details, sign-in, Merlin profile and conversations and activity tracking go.

const mongoose = require('mongoose');
const { startTestApp, stopTestApp, createAdminAgent, createAgentWithPermissions } = require('./helpers/testApp');
const { createLine, reportIssue, expectStatus } = require('./helpers/fixtures');
const User = require('../models/User');
const Issue = require('../models/Issue');

let app;
let admin;

beforeAll(async () => {
  app = await startTestApp();
  admin = await createAdminAgent(app);
});

afterAll(stopTestApp);

test('a person is erased but what they reported stays', async () => {
  const operator = await createAgentWithPermissions(app, ['VIEW_LINES'], { email: 'jo@test.local' });
  const person = await User.findOne({ email: 'jo@test.local' });
  const line = await createLine(admin, 'Line Erase');
  const reported = await expectStatus(await reportIssue(operator, line._id, { description: 'Product jam' }), 201);
  const issueId = (reported.body.data.issue || reported.body.data)._id;
  const db = mongoose.connection.db;
  await db.collection('merlinuserprofiles').insertOne({ userId: person._id, notes: 'Novice at wrappers' });
  await db.collection('merlinconversations').insertOne({ userId: person._id, title: 'Jam help' });
  await db.collection('useractivitysessions').insertOne({ userId: person._id, sessionDate: new Date() });

  const res = await expectStatus(await admin.post(`/api/users/${person._id}/anonymise`), 200);
  expect(res.body.data.removed).toMatchObject({ merlinProfiles: 1, merlinConversations: 1, activitySessions: 1 });

  const after = await User.findById(person._id).setOptions({ includeDeleted: true }).lean();
  expect(after.name).toMatch(/^Former user /);
  expect(after.email).not.toContain('jo@');
  expect(after.deletedAt).toBeTruthy();
  expect(after.anonymisedAt).toBeTruthy();
  // The issue still points at the same person
  expect(String((await Issue.findById(issueId).lean()).createdBy)).toBe(String(person._id));
  // They can't sign in any more
  const signIn = await require('supertest')(app).post('/api/auth/login').send({ email: 'jo@test.local', password: 'Test-Pass-123!' });
  expect(signIn.status).not.toBe(200);
});

test('nobody erases their own account', async () => {
  const me = await User.findOne({ email: 'admin@test.local' });
  await expectStatus(await admin.post(`/api/users/${me._id}/anonymise`), 400);
});
