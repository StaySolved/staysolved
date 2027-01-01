// tests/modules.test.js
// Module switches: defaults, switching on and off, modules not offered yet, Merlin without an AI
// key, and the registry every switch reads (modules/index.js).

const request = require('supertest');
const { startTestApp, stopTestApp, createAdminAgent, offerModule, withholdModule } = require('./helpers/testApp');
const registry = require('../modules');
const { createLine, reportIssue } = require('./helpers/fixtures');

let app;
let agent;

beforeAll(async () => {
  app = await startTestApp();
  agent = await createAdminAgent(app);
});

afterAll(stopTestApp);

describe('module switches', () => {
  test('a fresh plant has the MVP defaults', async () => {
    const res = await agent.get('/api/plant-settings');
    const { modules, registry: sent, aiAvailable } = res.body.data.settings;
    expect(modules).toMatchObject({ changeovers: true, quality: true, pm: true, parameters: true, kaizen: false, sixs: false, plc: false, compliance: false, purchasing: false });
    // Every module is offered today; the core has no switch
    expect(sent.modules.map(m => m.key)).toContain('compliance');
    expect(sent.modules.map(m => m.key)).not.toContain('core');
    expect(sent.modules.find(m => m.key === 'kaizen')).toMatchObject({ name: 'Kaizen', defaultOn: false });
    // No AI key in tests, so Merlin is off
    expect(aiAvailable).toBe(false);
    expect(modules.merlin).toBe(false);
  });

  test('requests to a module that is off are refused, and work once it is on', async () => {
    const off = await agent.get('/api/kaizen');
    expect(off.status).toBe(403);
    expect(off.body.code).toBe('MODULE_DISABLED');

    const save = await agent.put('/api/plant-settings/modules').send({ modules: { kaizen: true } });
    expect(save.status).toBe(200);
    expect(save.body.data.settings.modules.kaizen).toBe(true);

    expect((await agent.get('/api/kaizen')).status).toBe(200);

    await agent.put('/api/plant-settings/modules').send({ modules: { kaizen: false } });
    expect((await agent.get('/api/kaizen')).status).toBe(403);
  });

  test('a module that is on by default can be switched off', async () => {
    expect((await agent.get('/api/pm/suggestions')).status).toBe(200);
    await agent.put('/api/plant-settings/modules').send({ modules: { pm: false } });
    expect((await agent.get('/api/pm/suggestions')).status).toBe(403);
    await agent.put('/api/plant-settings/modules').send({ modules: { pm: true } });
  });

  test('a module that is not offered, or unknown, cannot be switched on', async () => {
    const offerAgain = withholdModule('kaizen');
    expect((await agent.put('/api/plant-settings/modules').send({ modules: { kaizen: true } })).status).toBe(400);
    expect((await agent.put('/api/plant-settings/modules').send({ modules: { nonsense: true } })).status).toBe(400);
    expect((await agent.get('/api/kaizen')).status).toBe(403);
    offerAgain();
  });

  test('the compliance screens\' routes are all behind the compliance switch', async () => {
    for (const path of ['/api/compliance/login-history', '/api/data-classification/summary', '/api/security-events',
      '/api/access-reviews', '/api/security-incidents']) {
      const res = await agent.get(path);
      expect([path, res.status, res.body.code]).toEqual([path, 403, 'MODULE_DISABLED']);
    }
  });

  test('a module that is not offered stays off whatever was saved; offered, it switches like the others', async () => {
    const PlantSettings = require('../models/PlantSettings');
    const { clearCache } = require('../services/plantSettingsService');
    // Written straight into the database, as nothing in the app can
    // (no module is held back today: kaizen is, for this test)
    withholdModule('kaizen');
    await PlantSettings.updateOne({ _singleton: true }, { $set: { 'modules.kaizen': true } }, { upsert: true });
    clearCache();
    expect((await agent.get('/api/plant-settings')).body.data.settings.modules.kaizen).toBe(false);
    expect((await agent.get('/api/plant-settings')).body.data.settings.registry.modules.map(m => m.key)).not.toContain('kaizen');
    expect((await agent.get('/api/kaizen')).status).toBe(403);

    await offerModule('kaizen');
    expect((await agent.get('/api/kaizen')).status).toBe(200);
    expect((await agent.get('/api/plant-settings')).body.data.settings.registry.modules.map(m => m.key)).toContain('kaizen');
    expect((await agent.put('/api/plant-settings/modules').send({ modules: { kaizen: false } })).status).toBe(200);
    expect((await agent.get('/api/kaizen')).status).toBe(403);
  });

  test('without an AI key Merlin is refused, but its AI settings stay reachable', async () => {
    expect((await agent.get('/api/ai/health')).status).toBe(403);
    expect((await agent.get('/api/ai/llm-config')).status).toBe(200);
  });

  test('the core is never switched off', async () => {
    expect((await agent.get('/api/lines')).status).toBe(200);
    expect((await agent.get('/api/tooling')).status).toBe(200);
  });

  test('with Quality holds off, a quality problem is logged as a normal issue', async () => {
    const line = await createLine(agent, 'Line Modules');
    await agent.put('/api/plant-settings/modules').send({ modules: { quality: false } });

    const res = await reportIssue(agent, line._id, { description: 'Underweight pack', isQualityRelated: 'true' });
    expect(res.status).toBe(201);
    const issue = res.body.data.issue || res.body.data;
    expect(issue.isQualityRelated).toBeFalsy();
    expect(issue.qualityHold).toBeFalsy();

    await agent.put('/api/plant-settings/modules').send({ modules: { quality: true } });
  });

  test('changing modules needs MANAGE_PLANT_SETTINGS', async () => {
    const res = await request(app).put('/api/plant-settings/modules').send({ modules: { kaizen: true } });
    expect(res.status).toBe(401);
  });
});

// One declaration per module (modules/<key>.js) says what belongs to it. These checks keep
// that true: nothing the server answers, and nothing a role can hold, is outside it.
describe('the registry', () => {
  const { listApiRoutes } = require('./helpers/routes');
  const Permission = require('../models/Permission');
  const Role = require('../models/Role');
  const { syncPermissions } = require('../services/setupService');

  test('every route the API has belongs to a module that declares it', () => {
    const routes = listApiRoutes();
    expect(routes.length).toBeGreaterThan(500);
    const unowned = routes.filter(r => !registry.ownerOfApiPath(r.path)).map(r => `${r.method} ${r.path}`);
    expect(unowned).toEqual([]);
    // No module declares a path that no route answers under
    const unused = registry.API_PATHS.filter(a => !routes.some(r => registry.ownerOfApiPath(r.path) === a.module
      && r.path.split('/').filter(Boolean).length >= a.segments.length
      && a.segments.every((seg, i) => seg.startsWith(':') || seg === r.path.split('/').filter(Boolean)[i]))).map(a => a.path);
    expect(unused).toEqual([]);
  });

  test('where two modules could own a path, the longer declaration wins', () => {
    expect(registry.ownerOfApiPath('/lines/42/issues/7')).toBe('core');
    expect(registry.ownerOfApiPath('/lines/42/issues/7/quality-hold')).toBe('quality');
    expect(registry.ownerOfApiPath('/lines/42/setup-sheet/deviations/oven_temp')).toBe('parameters');
    expect(registry.ownerOfApiPath('/ai/llm-config')).toBe('core');
    expect(registry.ownerOfApiPath('/ai/chat')).toBe('merlin');
    expect(registry.ownerOfApiPath('/no-such-thing')).toBeNull();
    // (Express takes an address in capitals to the same route)
    expect(registry.ownerOfApiPath('/AI/Chat')).toBe('merlin');
    expect(registry.ownerOfApiPath('/Lines/42/Setup-Sheet/deviations/oven_temp')).toBe('parameters');
  });

  // The switch used to be set where a module's routes were mounted, so it missed the ones
  // that live under /lines
  test('a module that is off refuses its routes under /lines too, and the line\'s own routes carry on', async () => {
    const line = await createLine(agent, 'Line Registry');
    const mine = `/api/lines/${line._id}`;
    const refused = async (path) => { const res = await agent.get(path); return [path, res.status, res.body.code]; };

    await agent.put('/api/plant-settings/modules').send({ modules: { parameters: false, changeovers: false, quality: false } });
    for (const path of [`${mine}/setup-sheet`, `${mine}/SETUP-SHEET`, '/api/setup-sheets/kinds',
      '/api/changeovers', '/api/Changeovers', `${mine}/active-quality-issues`]) {
      expect(await refused(path)).toEqual([path, 403, 'MODULE_DISABLED']);
    }
    expect((await agent.get(`${mine}/issues`)).status).toBe(200);
    expect((await agent.get('/api/dashboard/lines')).status).toBe(200);

    await agent.put('/api/plant-settings/modules').send({ modules: { parameters: true, changeovers: true, quality: true } });
    expect((await agent.get(`${mine}/setup-sheet`)).status).toBe(200);
    expect((await agent.get('/api/changeovers')).status).toBe(200);
  });

  test('switching a module off keeps its records', async () => {
    // PM's own record is the answer to a suggested task
    const PMSuggestion = require('../models/PMSuggestion');
    const CheckPlan = require('../models/CheckPlan');
    const admin = await require('../models/User').findOne({ email: 'admin@test.local' });
    const plan = await CheckPlan.create({ name: 'Registry check', kind: 'pm', fields: [{ key: 'guard', name: 'Check the guard', type: 'pass_fail' }] });
    await PMSuggestion.create({ line: plan._id, rootCause: 'kept_through_a_switch', status: 'added', by: admin._id, plan: plan._id });
    await agent.put('/api/plant-settings/modules').send({ modules: { pm: false } });
    expect((await agent.get('/api/pm/suggestions')).body.code).toBe('MODULE_DISABLED');
    expect(await PMSuggestion.countDocuments({ rootCause: 'kept_through_a_switch' })).toBe(1);
    await agent.put('/api/plant-settings/modules').send({ modules: { pm: true } });
    expect((await agent.get('/api/pm/suggestions')).status).toBe(200);
    expect(await PMSuggestion.countDocuments({ rootCause: 'kept_through_a_switch' })).toBe(1);
  });

  test('every permission belongs to one module, and the database says which', async () => {
    await syncPermissions();
    const saved = await Permission.find({}).lean();
    expect(saved.length).toBe(Object.keys(registry.PERMISSIONS).length);
    for (const p of saved) {
      expect([p.key, p.module, p.category]).toEqual([p.key, registry.PERMISSIONS[p.key].module, registry.PERMISSIONS[p.key].group]);
    }
    expect(saved.find(p => p.key === 'VIEW_KAIZEN').module).toBe('kaizen');
    expect(saved.find(p => p.key === 'VIEW_LINES').module).toBe('core');
  });

  test('a permission that reaches a running plant is given to no role, and marked with the version', async () => {
    await syncPermissions();
    // A plant that began with every permission (the test's administrator was made before the list was written)
    await Permission.updateMany({}, { $set: { addedInVersion: null } });
    // As if this version had just brought it
    await Permission.deleteOne({ key: 'VIEW_KNOWLEDGE_REPORT' });
    const ids = await syncPermissions();
    expect(ids.added).toEqual(['VIEW_KNOWLEDGE_REPORT']);
    const brought = await Permission.findOne({ key: 'VIEW_KNOWLEDGE_REPORT' }).lean();
    expect(brought.addedInVersion).toBe(require('../package.json').version);
    expect(await Role.countDocuments({ permissions: brought._id })).toBe(0);
    // One the plant began with is not marked, and a second run marks nothing more
    expect((await Permission.findOne({ key: 'VIEW_LINES' }).lean()).addedInVersion).toBeNull();
    expect((await syncPermissions()).added).toEqual([]);
  });

  test('a role is offered the permissions of the core and of the modules that are on', async () => {
    await syncPermissions();
    const offered = async (query = '') => {
      const { permissions, pagination } = (await agent.get(`/api/rbac/permissions?limit=100${query}`)).body.data;
      return { keys: permissions.map(p => p.key), total: pagination.total };
    };
    const before = await offered();
    expect(before.keys).toContain('VIEW_CHECKS');
    expect(before.keys).not.toContain('VIEW_KAIZEN');
    // Nothing of a module that plants are not offered
    expect(before.keys).not.toContain('VIEW_COMPLIANCE_REPORTS');

    await agent.put('/api/plant-settings/modules').send({ modules: { kaizen: true } });
    expect((await offered()).keys).toContain('VIEW_KAIZEN');
    await agent.put('/api/plant-settings/modules').send({ modules: { kaizen: false } });

    expect((await offered('&modules=all')).total).toBe(Object.keys(registry.PERMISSIONS).length);
  });

  test('a permission a newer version brought is listed as new until a role holds it', async () => {
    const isNew = async () => (await agent.get('/api/rbac/permissions')).body.data.newPermissions.map(p => p.key);
    // The test before last brought this one
    expect(await isNew()).toEqual(['VIEW_KNOWLEDGE_REPORT']);
    const brought = await Permission.findOne({ key: 'VIEW_KNOWLEDGE_REPORT' });
    await Role.create({ key: 'engineers', name: 'Engineers', description: 'Look at the numbers', permissions: [brought._id] });
    expect(await isNew()).toEqual([]);
  });

  describe('who uses a module', () => {
    const sign = { signature_password: 'Test-Pass-123!', signature_reason: 'Giving the module out' };
    let operators;
    let leads;
    const grants = async () => (await agent.get('/api/rbac/modules/kaizen/grants')).body.data;
    const ids = (data, ...keys) => keys.map(key => data.permissions.find(p => p.key === key)._id);
    const held = async role => (await Role.findById(role._id).populate('permissions', 'key')).permissions.map(p => p.key).sort();

    beforeAll(async () => {
      await syncPermissions();
      const board = await Permission.findOne({ key: 'VIEW_DASHBOARD' });
      operators = await Role.create({ key: 'operators', name: 'Operators', description: 'Run a line', starter: 'operator', permissions: [board._id] });
      leads = await Role.create({ key: 'leads', name: 'Line leads', description: 'Made by hand', permissions: [board._id] });
    });

    test('each role is shown what it holds of the module and what its starter role would get', async () => {
      const data = await grants();
      expect(data.module).toEqual({ key: 'kaizen', name: 'Kaizen' });
      expect(data.permissions.map(p => p.key)).toEqual(['VIEW_KAIZEN', 'CREATE_KAIZEN', 'MANAGE_KAIZEN', 'VIEW_KAIZEN_LEADERBOARD']);
      const role = name => data.roles.find(r => r.name === name);
      expect(role('Operators')).toMatchObject({ starter: 'operator', holds: [], suggested: ids(data, 'VIEW_KAIZEN', 'CREATE_KAIZEN'), administrator: false, own: false });
      // A role made by hand has no starter, so nothing is suggested for it
      expect(role('Line leads')).toMatchObject({ starter: null, suggested: [] });
      // The asking person's own role, which holds everything already
      expect(role('test_admin')).toMatchObject({ administrator: true, own: true });
      expect((await agent.get('/api/rbac/modules/nonsense/grants')).status).toBe(400);
    });

    test('giving it out is signed, changes only that module\'s permissions, and is in the audit log', async () => {
      const data = await grants();
      const body = { grants: [{ role: operators._id, permissions: ids(data, 'VIEW_KAIZEN', 'CREATE_KAIZEN') }, { role: leads._id, permissions: ids(data, 'VIEW_KAIZEN') }] };
      expect((await agent.put('/api/rbac/modules/kaizen/grants').send(body)).status).toBe(400);
      expect(await held(operators)).toEqual(['VIEW_DASHBOARD']);

      const saved = await agent.put('/api/rbac/modules/kaizen/grants').send({ ...body, ...sign });
      expect([saved.status, saved.body.data.changed]).toEqual([200, 2]);
      expect(await held(operators)).toEqual(['CREATE_KAIZEN', 'VIEW_DASHBOARD', 'VIEW_KAIZEN']);
      expect(await held(leads)).toEqual(['VIEW_DASHBOARD', 'VIEW_KAIZEN']);
      expect(saved.body.data.roles.find(r => r.name === 'Operators').holds).toHaveLength(2);

      // Taking one back: what the role holds of the module becomes what is listed
      const less = await agent.put('/api/rbac/modules/kaizen/grants').send({ grants: [{ role: operators._id, permissions: ids(data, 'VIEW_KAIZEN') }], ...sign });
      expect(less.body.data.changed).toBe(1);
      expect(await held(operators)).toEqual(['VIEW_DASHBOARD', 'VIEW_KAIZEN']);
      // The same again changes nothing
      expect((await agent.put('/api/rbac/modules/kaizen/grants').send({ grants: [{ role: operators._id, permissions: ids(data, 'VIEW_KAIZEN') }], ...sign })).body.data.changed).toBe(0);

      const AuditLog = require('../models/AuditLog');
      for (let tries = 0; tries < 20 && !(await AuditLog.countDocuments({ entityType: 'Role', entityName: 'Operators' })); tries++) await new Promise(r => setTimeout(r, 100));
      expect(await AuditLog.countDocuments({ entityType: 'Role', entityName: 'Operators' })).toBeGreaterThanOrEqual(2);
    });

    test('it refuses a permission of another module, and a role the person holds themselves', async () => {
      const data = await grants();
      const board = await Permission.findOne({ key: 'VIEW_DASHBOARD' });
      const stray = await agent.put('/api/rbac/modules/kaizen/grants').send({ grants: [{ role: leads._id, permissions: [board._id] }], ...sign });
      expect(stray.status).toBe(400);
      const mine = data.roles.find(r => r.own);
      const own = await agent.put('/api/rbac/modules/kaizen/grants').send({ grants: [{ role: mine._id, permissions: ids(data, 'VIEW_KAIZEN') }], ...sign });
      expect(own.status).toBe(403);
      expect(await held(leads)).toEqual(['VIEW_DASHBOARD', 'VIEW_KAIZEN']);
    });

    test('it needs the permission to manage roles', async () => {
      const { createAgentWithPermissions } = require('./helpers/testApp');
      const settingsOnly = await createAgentWithPermissions(app, ['MANAGE_PLANT_SETTINGS'], { email: 'settings@test.local', roleKey: 'settings_only' });
      expect((await settingsOnly.get('/api/rbac/modules/kaizen/grants')).status).toBe(403);
    });
  });

  test('the client is sent every page with its module and who may open it, and the menus', async () => {
    const { registry: sent } = (await agent.get('/api/plant-settings')).body.data.settings;
    const page = path => sent.pages.find(p => p.path === path);
    // (PM is a kind of check: its pages open with the checks' permission, while PM is on)
    expect(page('/pm')).toMatchObject({ page: 'PMDashboard', module: 'pm', any: ['VIEW_CHECKS'] });
    expect(page('/pm').menu[0]).toMatchObject({ in: 'operations', section: 'preventiveMaintenance', label: 'pmOverview', to: '/pm', any: ['VIEW_CHECKS'] });
    // A menu entry can ask for more than its page does
    expect(page('/assets').menu[0].any).toEqual(['MANAGE_LINES', 'MANAGE_TOOLING', 'MANAGE_PRODUCTS']);
    // Anyone signed in
    expect(page('/profile').any).toEqual([]);
    expect(page('/dashboard').module).toBe('core');
    expect(sent.menus.operations[0]).toBe('dashboard');
    // Each starter role's permissions come from the same place
    expect(registry.starterPermissions('operator')).toEqual(expect.arrayContaining(['VIEW_DASHBOARD', 'VIEW_LINES']));
    expect(registry.starterPermissions('operator')).not.toContain('CREATE_KAIZEN');
    expect(registry.starterPermissions('operator', () => true)).toContain('CREATE_KAIZEN');
  });
});

// The role form shows a row per area with a level, and single ticks.
// Levels only show and set permissions.
describe('areas and levels', () => {
  test('every permission is set in exactly one place: a level, a single tick, or the administrator\'s', () => {
    const inLevels = registry.AREAS.flatMap(area => area.levels.flatMap(level => level.permissions));
    expect(new Set(inLevels).size).toBe(inLevels.length);
    const placed = new Set([...inLevels, ...registry.ALONE, 'SUPER_ADMIN']);
    expect(Object.keys(registry.PERMISSIONS).filter(key => !placed.has(key))).toEqual([]);
    expect(registry.ALONE.filter(key => inLevels.includes(key))).toEqual([]);
  });

  test('a level holds the levels before it in its area', () => {
    expect(registry.permissionsUpTo('lines', 'fix')).toEqual(expect.arrayContaining(['VIEW_LINES', 'MANAGE_RUNS', 'RESOLVE_ISSUES']));
    expect(registry.permissionsUpTo('lines', 'fix')).not.toContain('CORRECT_FIXES');
    expect(registry.permissionsUpTo('lines', 'nonsense')).toEqual([]);
  });

  test('signatures, decisions and pages that name people are single ticks, never inside a level', () => {
    expect(registry.ALONE).toEqual(expect.arrayContaining([
      'ACCEPT_FIRST_PIECE', 'APPROVE_DOCUMENTS', 'SIGN_OFF_PEOPLE', 'SIGN_LAUNCH_STAGES', 'APPROVE_PURCHASE_REQUESTS',
      'VIEW_KNOWLEDGE_REPORT', 'VIEW_USER_STATS', 'VIEW_KAIZEN_LEADERBOARD', 'VIEW_SAFETY_PERSONAL_DETAILS'
    ]));
  });

  test('a starter role is a level per area: an operator runs the line, a technician fixes it', () => {
    expect(registry.starterHolds('operator', 'MANAGE_RUNS')).toBe(true);
    expect(registry.starterHolds('operator', 'RESOLVE_ISSUES')).toBe(false);
    expect(registry.starterHolds('technician', 'RESOLVE_ISSUES')).toBe(true);
    expect(registry.starterHolds('technician', 'CORRECT_FIXES')).toBe(false);
    expect(registry.starterHolds('supervisor', 'ACCEPT_FIRST_PIECE')).toBe(true);
    expect(registry.starterHolds('technician', 'ACCEPT_FIRST_PIECE')).toBe(false);
  });

  test('the client is sent the areas, in the modules\' order, and the single ticks', async () => {
    const { registry: sent } = (await agent.get('/api/plant-settings')).body.data.settings;
    expect(sent.areas[0]).toMatchObject({ key: 'lines', module: 'core' });
    expect(sent.areas[0].levels.map(level => level.key)).toEqual(['report', 'run', 'fix', 'lead']);
    expect(sent.areas.find(area => area.key === 'kaizen')).toMatchObject({ module: 'kaizen' });
    expect(sent.alone).toContain('APPROVE_DOCUMENTS');
  });

  test('PM and 6S Trends open for whoever does checks, and are listed for those who read the numbers', () => {
    for (const path of ['/pm/analytics', '/6s/analysis']) {
      const page = registry.PAGES.find(one => one.path === path);
      expect(page.any).toEqual(['VIEW_CHECKS']);
      expect(page.menu[0].any).toEqual(['VIEW_ANALYTICS', 'MANAGE_CHECKS']);
    }
    // An operator holds neither
    expect(registry.starterHolds('operator', 'VIEW_ANALYTICS') || registry.starterHolds('operator', 'MANAGE_CHECKS')).toBe(false);
  });
});
