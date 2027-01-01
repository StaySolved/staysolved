// tests/setup.test.js
// First run: a brand-new install with no users can create its first
// administrator once, and never again after that.

const request = require('supertest');
const { startTestApp, stopTestApp } = require('./helpers/testApp');

let app;

beforeAll(async () => {
  app = await startTestApp();
});

afterAll(stopTestApp);

const admin = { name: 'First Admin', email: 'First@Plant.Example', password: 'Strong-Pass-123!' };

describe('first administrator', () => {
  test('a new install asks for one', async () => {
    const res = await request(app).get('/api/setup/status');
    expect(res.status).toBe(200);
    expect(res.body.data.needsFirstAdmin).toBe(true);
  });

  test('a weak password is refused', async () => {
    const res = await request(app).post('/api/setup/first-admin').send({ ...admin, password: 'short' });
    expect(res.status).toBe(400);
  });

  test('the first admin can be created once, even when two people submit at once', async () => {
    const [a, b] = await Promise.all([
      request(app).post('/api/setup/first-admin').send(admin),
      request(app).post('/api/setup/first-admin').send({ ...admin, email: 'second@plant.example' })
    ]);
    expect([a.status, b.status].sort()).toEqual([201, 403]);
    const winner = a.status === 201 ? admin.email.toLowerCase() : 'second@plant.example';

    const agent = request.agent(app);
    const login = await agent.post('/api/auth/login').send({ email: winner, password: admin.password });
    expect(login.status).toBe(200);

    // Full access, including Plant Settings and user management
    expect((await agent.put('/api/plant-settings/modules').send({ modules: { kaizen: true } })).status).toBe(200);
    expect((await agent.get('/api/users')).status).toBe(200);
  });

  test('after that, nobody can create another one', async () => {
    expect((await request(app).get('/api/setup/status')).body.data.needsFirstAdmin).toBe(false);
    const res = await request(app).post('/api/setup/first-admin')
      .send({ name: 'Intruder', email: 'intruder@example.com', password: 'Strong-Pass-123!' });
    expect(res.status).toBe(403);
  });

  // A new install had one role, so the first person added could only be made an administrator
  // or wait for someone to build a role
  test('it starts with a role of each kind the app knows, each holding what that kind of person does', async () => {
    const mongoose = require('mongoose');
    const { starterPermissions } = require('../modules');
    const roles = await mongoose.model('Role').find({}).populate('permissions', 'key').sort({ key: 1 }).lean();
    expect(roles.map(role => [role.key, role.starter || null])).toEqual([
      ['administrator', null], ['operator', 'operator'], ['plant_manager', 'plant_manager'], ['quality_tech', 'quality_tech'], ['supervisor', 'supervisor'], ['technician', 'technician']
    ]);
    for (const role of roles.filter(one => one.starter)) {
      expect(role.permissions.map(permission => permission.key).sort()).toEqual([...starterPermissions(role.starter)].sort());
    }
    // An operator reports and cannot close an issue; a technician can
    const holds = key => roles.filter(role => role.permissions.some(permission => permission.key === key)).map(role => role.key);
    expect(holds('VIEW_LINES')).toEqual(['operator', 'plant_manager', 'quality_tech', 'supervisor', 'technician']);
    expect(holds('RESOLVE_ISSUES')).toEqual(['plant_manager', 'quality_tech', 'supervisor', 'technician']);
    // Each lands where its people start, and reports to the role above (the administrator to nobody)
    const withAbove = await mongoose.model('Role').find({}).populate('reportsTo', 'key').sort({ key: 1 }).lean();
    expect(withAbove.map(role => [role.key, role.startPage || '', role.reportsTo?.key || null])).toEqual([
      ['administrator', '', null], ['operator', '', 'supervisor'], ['plant_manager', '/numbers', null],
      ['quality_tech', '/quality', 'plant_manager'], ['supervisor', '/shift-report', 'plant_manager'], ['technician', '', 'supervisor']
    ]);
  });

  test('the starting roles are the plant\'s own: one that was removed can be added again, and a copy keeps its kind', async () => {
    // Whichever of the two first requests won is the administrator
    const agent = request.agent(app);
    let login = await agent.post('/api/auth/login').send({ email: admin.email.toLowerCase(), password: admin.password });
    if (login.status !== 200) login = await agent.post('/api/auth/login').send({ email: 'second@plant.example', password: admin.password });
    expect(login.status).toBe(200);
    const starters = async () => (await agent.get('/api/rbac/roles/starters')).body.data.starters;
    expect((await starters()).map(one => [one.key, one.exists])).toEqual([
      ['plant_manager', true], ['supervisor', true], ['technician', true], ['quality_tech', true], ['operator', true]
    ]);
    // Nothing to add while every kind is there
    expect((await agent.post('/api/rbac/roles/starters')).body.data.added).toEqual([]);
    const roles = (await agent.get('/api/rbac/roles').query({ limit: 100 })).body.data.roles;
    const operator = roles.find(role => role.key === 'operator');
    // A copy made on the role page keeps the kind it was made from
    const copy = await agent.post('/api/rbac/roles').send({
      name: 'Packer', key: 'packer', description: 'Runs the packing line', permissions: operator.permissions.map(permission => permission._id), starter: 'operator'
    });
    expect(copy.status).toBe(201);
    expect(copy.body.data.role.starter).toBe('operator');
    // A role can say where its people land when they sign in: a page a module declares
    expect((await agent.post('/api/rbac/roles').send({ name: 'Lost', key: 'lost', description: 'x', permissions: [], startPage: '/nowhere' })).status).toBe(400);
    expect((await agent.put(`/api/rbac/roles/${copy.body.data.role._id}`).send({ startPage: '/changeovers/templates/:id' })).status).toBe(400);
    const landed = await agent.put(`/api/rbac/roles/${copy.body.data.role._id}`).send({ startPage: '/checks' });
    expect(landed.status).toBe(200);
    expect((await agent.get('/api/rbac/roles').query({ limit: 100 })).body.data.roles.find(role => role.key === 'packer').startPage).toBe('/checks');
    // A person who signs in with that role is told where to land, at sign-in as well as after
    const User = require('../models/User');
    const bcrypt = require('bcryptjs');
    const role = await require('../models/Role').findOne({ key: 'packer' });
    await User.create({ name: 'Pat Packer', email: 'packer@test.local', password: 'Test-Pass-123!', dynamicRole: role._id, isVerified: true, passwordChangedAt: new Date() }).catch(async () => {
      await User.collection.insertOne({ name: 'Pat Packer', email: 'packer@test.local', password: await bcrypt.hash('Test-Pass-123!', 4), dynamicRole: role._id, isVerified: true, passwordChangedAt: new Date() });
    });
    const signIn = await require('supertest')(app).post('/api/auth/login').send({ email: 'packer@test.local', password: 'Test-Pass-123!' });
    expect(signIn.status).toBe(200);
    expect((signIn.body.data.user || signIn.body.data).primaryRole).toMatchObject({ key: 'packer', startPage: '/checks' });
    // (the person goes again: a role someone holds cannot be removed, and the steps below remove roles)
    await User.collection.deleteOne({ email: 'packer@test.local' });
    // ...and '' takes it back to the usual place
    expect((await agent.put(`/api/rbac/roles/${copy.body.data.role._id}`).send({ startPage: '' })).status).toBe(200);
    expect((await agent.get('/api/rbac/roles').query({ limit: 100 })).body.data.roles.find(role => role.key === 'packer').startPage).toBe('');
    expect((await agent.post('/api/rbac/roles').send({ name: 'Odd', key: 'odd', description: 'x', permissions: [], starter: 'janitor' })).status).toBe(400);
    // With the operator role and its copy removed, that kind is missing and can be added again
    for (const role of [operator, copy.body.data.role]) {
      expect((await agent.delete(`/api/rbac/roles/${role._id}`).send({ signature_password: admin.password, signature_reason: 'Test' })).status).toBeLessThan(300);
    }
    expect((await starters()).find(one => one.key === 'operator').exists).toBe(false);
    const again = await agent.post('/api/rbac/roles/starters');
    expect(again.status).toBe(201);
    expect(again.body.data.added.map(role => role.key)).toEqual(['operator']);
    // It holds what an operator starts with on this plant now: a module switched on since counts
    // (kaizen, in the test above), and Merlin's though no AI is set up to answer yet
    const starterKeys = require('../modules').starterPermissions('operator', key => key === 'core' || key === 'kaizen' || require('../modules').getModule(key).defaultOn === true);
    const added = (await agent.get(`/api/rbac/roles/${again.body.data.added[0]._id}`)).body.data.role;
    expect(added.permissions.map(permission => permission.key).sort()).toEqual([...starterKeys].sort());
    // A role the plant made by hand under a starting role's name counts as that kind: nothing is
    // offered that could not be added (two roles cannot share a name)
    const technician = roles.find(role => role.key === 'technician');
    expect((await agent.delete(`/api/rbac/roles/${technician._id}`).send({ signature_password: admin.password, signature_reason: 'Test' })).status).toBeLessThan(300);
    expect((await agent.post('/api/rbac/roles').send({ name: 'Maintenance Technician', key: 'fitter', description: 'Ours', permissions: [] })).status).toBe(201);
    expect((await starters()).find(one => one.key === 'technician').exists).toBe(true);
    expect((await agent.post('/api/rbac/roles/starters')).body.data.added).toEqual([]);
  });

  test('the Help Center starts with the articles that come with the app, in every language', async () => {
    const HelpArticle = require('../models/HelpArticle');
    const { HELP_ARTICLES, HELP_LANGUAGES } = require('../seeds/help');
    const articles = await HelpArticle.find({ isPublished: true, builtIn: true }).lean();
    expect(articles.map(a => a.slug).sort()).toEqual(HELP_ARTICLES.map(a => a.slug).sort());
    expect(articles.find(a => a.slug === 'report-a-problem').steps.length).toBeGreaterThan(2);
    for (const lang of Object.keys(HELP_LANGUAGES)) {
      for (const article of articles) {
        expect([article.slug, article.translations?.[lang]?.steps.length]).toEqual([article.slug, article.steps.length]);
      }
    }
  });

});
