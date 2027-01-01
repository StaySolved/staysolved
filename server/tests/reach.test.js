// tests/reach.test.js
// Nobody reaches past what they hold (services/reachService.js). Someone who may manage
// people, roles, tokens or display links once could give an account the Administrator's
// role, reset the Administrator's two-factor and password, put SUPER_ADMIN into a role, or
// make a token that signs in as the Administrator. Each is refused now, and the same person
// can still do all of it for people and roles within what they hold.

const { startTestApp, stopTestApp, createAdminAgent, createAgentWithPermissions } = require('./helpers/testApp');
const User = require('../models/User');
const Role = require('../models/Role');
const Permission = require('../models/Permission');

let app;
let admin;
let manager;
let adminUser;
let adminRole;
const sign = { signature_password: 'Test-Pass-123!' };
const BEYOND = 'BEYOND_YOUR_PERMISSIONS';

beforeAll(async () => {
  app = await startTestApp();
  admin = await createAdminAgent(app);
  manager = await createAgentWithPermissions(app, ['MANAGE_USERS', 'ASSIGN_ROLES', 'VIEW_USERS', 'MANAGE_ROLES', 'MANAGE_DISPLAY_LINKS', 'VIEW_LINES'], { email: 'reach-manager@test.local', roleKey: 'reach_manager' });
  adminUser = await User.findOne({ email: 'admin@test.local' });
  adminRole = await Role.findOne({ key: 'test_admin' });
});
afterAll(stopTestApp);

const refused = (res) => {
  expect(res.status).toBe(403);
  expect(res.body.code || res.body.error?.code).toBe(BEYOND);
};

test('a people manager cannot give the Administrator\'s role, nor act on the Administrator', async () => {
  const other = await User.create({ name: 'Reach Other', email: 'reach-other@test.local', password: 'Test-Pass-123!', isVerified: true });

  refused(await manager.post(`/api/rbac/users/${other._id}/roles`).send({ roleId: String(adminRole._id), isPrimary: true }));
  refused(await manager.post('/api/auth/admin-reset-2fa').send({ userId: String(adminUser._id) }));
  refused(await manager.post('/api/auth/admin-reset-password').send({ userId: String(adminUser._id), newPassword: 'New-Pass-456!', ...sign }));
  refused(await manager.put(`/api/users/${adminUser._id}`).send({ isDisplayAccount: true }));
  refused(await manager.delete(`/api/users/${adminUser._id}`));
  refused(await manager.post('/api/display-links').send({ userId: String(adminUser._id) }));

  // The Administrator's account is as it was
  const after = await User.findById(adminUser._id).select('+password');
  expect(after.isDisplayAccount).toBeFalsy();
  expect(after.deletedAt).toBeFalsy();
  expect(await after.comparePassword('Test-Pass-123!')).toBe(true);
  expect(String((await User.findById(other._id)).dynamicRole || '')).not.toBe(String(adminRole._id));
});

test('a role manager cannot put a permission they lack into a role, nor change a role that holds one', async () => {
  const everything = await Permission.findOne({ key: 'SUPER_ADMIN' });
  refused(await manager.post('/api/rbac/roles').send({ name: 'Sneaky', key: 'sneaky', description: 'Sneaky', permissions: [String(everything._id)] }));
  refused(await manager.put(`/api/rbac/roles/${adminRole._id}`).send({ description: 'Changed' }));
  expect(await Role.findOne({ key: 'sneaky' })).toBeNull();
});

test('within what they hold, the same person still gives roles and resets accounts', async () => {
  const viewLines = await Permission.findOne({ key: 'VIEW_LINES' });
  const made = await manager.post('/api/rbac/roles').send({ name: 'Line watcher', key: 'reach_watcher', description: 'Sees the lines', permissions: [String(viewLines._id)] });
  expect(made.status).toBe(201);
  const person = await User.create({ name: 'Reach Person', email: 'reach-person@test.local', password: 'Test-Pass-123!', isVerified: true });
  const given = await manager.post(`/api/rbac/users/${person._id}/roles`).send({ roleId: String(made.body.data._id || made.body.data.role?._id), isPrimary: true });
  expect(given.status).toBe(200);
  const reset = await manager.post('/api/auth/admin-reset-password').send({ userId: String(person._id), newPassword: 'New-Pass-456!', ...sign });
  expect(reset.status).toBe(200);
});

test('the Administrator is never refused', async () => {
  const person = await User.create({ name: 'Reach Admin Target', email: 'reach-admin-target@test.local', password: 'Test-Pass-123!', isVerified: true });
  const given = await admin.post(`/api/rbac/users/${person._id}/roles`).send({ roleId: String(adminRole._id), isPrimary: true });
  expect(given.status).toBe(200);
});

// Roles are kept between requests (middleware/auth.js); whatever changes one clears them,
// so a permission taken out of a role is refused at the next request, not 30 seconds later
test('a permission taken out of a role is refused at the very next request', async () => {
  const watcher = await createAgentWithPermissions(app, ['VIEW_LINES'], { email: 'reach-watcher@test.local', roleKey: 'reach_cache_watcher' });
  expect((await watcher.get('/api/lines')).status).toBe(200);
  const role = await Role.findOne({ key: 'reach_cache_watcher' });
  expect((await admin.put(`/api/rbac/roles/${role._id}`).send({ permissions: [], ...sign })).status).toBe(200);
  expect((await watcher.get('/api/lines')).status).toBe(403);
});
