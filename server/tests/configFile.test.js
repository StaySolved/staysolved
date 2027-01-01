// tests/configFile.test.js
// The plant's configuration as one file (services/configFileService.js). Out: what the
// plant set up, named by keys and names; never people, secrets or history.

const { startTestApp, stopTestApp, createAdminAgent, createAgentWithPermissions, starter } = require('./helpers/testApp');
const { expectStatus, createLine, reportIssue } = require('./helpers/fixtures');

let app;
let admin;
let operator;
let line;
const data = res => res.body.data;
const file = async () => (await expectStatus(await admin.get('/api/config-file'), 200)).body;

beforeAll(async () => {
  app = await startTestApp();
  admin = await createAdminAgent(app);
  operator = await createAgentWithPermissions(app, starter('operator'), { email: 'config-op@test.local', roleKey: 'config_operator' });
  await createAgentWithPermissions(app, starter('technician'), { email: 'config-tech@test.local', roleKey: 'config_technician' });
  line = await createLine(admin, 'Config Line');
});
afterAll(stopTestApp);

test('it comes as a file to save, only for whoever may take it out', async () => {
  await expectStatus(await operator.get('/api/config-file'), 403);
  const res = await admin.get('/api/config-file');
  expect(res.status).toBe(200);
  expect(res.headers['content-disposition']).toMatch(/attachment; filename=".*configuration\.json"/);
  expect(res.body).toMatchObject({ kind: 'staysolved-plant-configuration', version: 1 });
  expect(Object.keys(res.body)).toEqual(expect.arrayContaining(['settings', 'lists', 'forms', 'treeTypes', 'roles', 'trades', 'callKinds', 'checks', 'tellRules', 'roleViews', 'help']));
});

test('it holds what the plant set up: switches, words, rules, look, targets, lists, roles, checks, who is told, role views', async () => {
  const User = require('../models/User');
  const tech = await User.findOne({ email: 'config-tech@test.local' }).lean();
  await expectStatus(await admin.put('/api/plant-settings/look').send({ accent: '#0a7d4f', mode: 'dark' }), 200);
  await expectStatus(await admin.put('/api/numbers/targets').send({ targets: { openCalls: 3 } }), 200);
  await expectStatus(await admin.put('/api/plant-settings/rules').send({ rules: { cameBackDays: 10 } }), 200);
  await expectStatus(await admin.post('/api/checks/plans').send({
    name: 'Start-of-shift check', kind: 'inspection', place: String(line._id), roles: [String(tech.dynamicRole)], when: { every: 'shift' },
    fields: [{ name: 'Guard in place', type: 'pass_fail', required: true }, { name: 'Oven zone 2', type: 'reading', unit: 'C', min: 180, max: 200 }]
  }), 201);
  await expectStatus(await admin.post('/api/tell/rules').send({ name: 'Calls to a technician by name', event: 'call.reported', people: [String(tech._id)], roles: [String(tech.dynamicRole)], channels: ['app'] }), 201);
  await expectStatus(await admin.put('/api/views/roles').send({ page: '/issue-analytics', role: String(tech.dynamicRole), query: 'range=7' }), 200);

  const out = await file();
  expect(out.settings).toMatchObject({ look: { accent: '#0a7d4f', mode: 'dark' }, targets: { openCalls: 3 }, rules: { cameBackDays: 10 }, modules: expect.any(Object), terminology: expect.any(Object) });
  expect(out.lists.find(list => list.key === 'check_kinds').entries.map(entry => entry.key)).toEqual(['pm', 'audit', 'changeover', 'inspection', 'calibration']);
  const role = out.roles.find(one => one.key === 'config_technician');
  expect(role.permissions).toEqual(expect.arrayContaining(['VIEW_CHECKS', 'DO_CHECKS']));
  expect(out.checks).toEqual([expect.objectContaining({
    name: 'Start-of-shift check', kind: 'inspection', place: 'Config Line', roles: ['config_technician'], when: expect.objectContaining({ every: 'shift' }),
    fields: [expect.objectContaining({ key: 'guard_in_place', type: 'pass_fail' }), expect.objectContaining({ key: 'oven_zone_2', min: 180, max: 200 })]
  })]);
  // A rule that named a person goes out naming nobody, and says it named one
  expect(out.tellRules).toEqual([expect.objectContaining({ name: 'Calls to a technician by name', event: 'call.reported', roles: ['config_technician'], peopleNamed: 1 })]);
  expect(out.tellRules[0].people).toBeUndefined();
  expect(out.roleViews).toEqual([{ page: '/issue-analytics', role: 'config_technician', query: 'range=7' }]);
});

test('it never holds people, secrets or what happened', async () => {
  // A list the plant added, and a field that chooses from it: the file names the list by its name
  const own = data(await expectStatus(await admin.post('/api/lists').send({ name: 'Suppliers' }), 201));
  await expectStatus(await admin.post('/api/checks/plans').send({ name: 'Goods in', kind: 'inspection', fields: [{ name: 'Supplier', type: 'list', list: own.key }] }), 201);
  const held = await file();
  expect(held.lists.find(list => list.name === 'Suppliers')).toMatchObject({ key: 'own:Suppliers', own: true });
  expect(held.checks.find(check => check.name === 'Goods in').fields[0].list).toBe('own:Suppliers');
  // (the problem it names is in the plant's list, which is set-up; what was said about it happened)
  await expectStatus(await reportIssue(operator, line._id, { description: 'Config jam on report', additionalComments: 'What the operator saw happen' }), 201);
  await expectStatus(await admin.put('/api/tell/channels/slack').send({ url: 'https://hooks.example.com/services/secret-address' }), 200);
  const text = JSON.stringify(await file());
  // Nobody's name, email or id; no channel address; no issue
  // (in these tests a person's name is their role's key, so people are looked for by their addresses)
  for (const never of ['config-op@test.local', 'config-tech@test.local', 'admin@test.local', '@test.local', 'secret-address', 'hooks.example.com', 'What the operator saw happen', 'password', 'tokenHash', 'badgeNumber']) {
    expect(text).not.toContain(never);
  }
  // Taking it out is in the audit log
  await new Promise(resolve => setTimeout(resolve, 200));
  expect(await require('../models/AuditLog').countDocuments({ entityType: 'PlantConfiguration', action: 'EXPORT_GENERATED' })).toBeGreaterThan(0);
  // No database id anywhere: things are named by key and by name
  expect(text).not.toMatch(/[a-f0-9]{24}/);
});

describe('coming in', () => {
  const compare = sent => admin.post('/api/config-file/compare').send({ file: sent });

  test('only a file of this app is read, by whoever may bring one in', async () => {
    const mine = await file();
    await expectStatus(await operator.post('/api/config-file/compare').send({ file: mine }), 403);
    await expectStatus(await compare({ kind: 'something-else', version: 1 }), 400);
    await expectStatus(await compare({ ...mine, version: 99 }), 400);
    await expectStatus(await compare({ ...mine, roles: 'all of them' }), 400);
    await expectStatus(await compare(null), 400);
  });

  test('the plant\'s own file compared with the plant is the same everywhere, and nothing changes', async () => {
    const mine = await file();
    const compared = data(await expectStatus(await compare(mine), 200));
    expect(compared.parts.map(part => part.key)).toEqual(['settings', 'lists', 'forms', 'treeTypes', 'roles', 'problems', 'trades', 'callKinds', 'changeoverKinds', 'stages', 'productFamilies', 'checks', 'tellRules', 'roleViews', 'help']);
    compared.parts.forEach(part => expect([part.key, part.adds, part.changes, part.onlyHere]).toEqual([part.key, [], [], []]));
    expect(compared.parts.find(part => part.key === 'roles').same).toBe(mine.roles.length);
    expect((await file()).roles).toEqual(mine.roles);
  });

  test('a file from elsewhere says what it would add, what it would change, what is only here, and what to know first', async () => {
    const mine = await file();
    const theirs = {
      ...mine,
      plantName: 'The other plant',
      settings: { ...mine.settings, look: { accent: '#1a73e8', mode: 'light' }, rules: { ...mine.settings.rules, cameBackDays: 14 } },
      roles: [
        ...mine.roles.filter(role => role.key !== 'config_operator').map(role => (role.key === 'config_technician' ? { ...role, permissions: [...role.permissions, 'FLY_THE_DRONE'], startPage: '/checks' } : role)),
        { key: 'packer', name: 'Packer', description: 'Packs', duties: '', starter: 'operator', isSystem: false, permissions: ['VIEW_LINES'], reportsTo: null, startPage: '', requiresTwoFactor: false }
      ],
      checks: [...mine.checks, { name: 'Dock check', kind: 'inspection', place: 'Loading dock', needs: '', fields: [{ key: 'clear', name: 'Clear', type: 'pass_fail' }], when: { every: 'day', event: null, count: 1, whileRunning: false }, roles: [], onFail: 'nothing', target: null, secondPerson: false, isActive: true }],
      tellRules: mine.tellRules.map(rule => ({ ...rule, urgentOnly: true }))
    };
    const compared = data(await expectStatus(await compare(theirs), 200));
    const part = key => compared.parts.find(one => one.key === key);
    expect(compared.from.plantName).toBe('The other plant');
    expect(part('settings').changes).toEqual(['rules', 'look']);
    expect(part('roles')).toMatchObject({ adds: ['Packer'], onlyHere: [expect.any(String)] });
    expect(part('roles').changes).toHaveLength(1);
    expect(part('checks')).toMatchObject({ adds: ['Dock check'], changes: [], same: 2 });
    expect(part('tellRules').changes).toEqual(['Calls to a technician by name']);
    expect(compared.notes).toEqual([
      'This version of the app does not have these permissions, and no role will be given them: FLY_THE_DRONE',
      'These rules named people where the file came from, and come in naming nobody: Calls to a technician by name',
      'These places are not in this plant\'s tree. What was at one of them comes in at no place in particular: Loading dock'
    ]);
    // Nothing changed
    expect((await file()).settings.look).toEqual(mine.settings.look);
  });

  describe('brought in', () => {
    const sign = { signature_password: 'Test-Pass-123!' };
    const bring = (sent, more = {}) => admin.post('/api/config-file/apply').send({ file: sent, ...sign, ...more });
    const packer = { key: 'packer', name: 'Packer', description: 'Packs', duties: '', starter: 'operator', isSystem: false, permissions: ['VIEW_LINES', 'FLY_THE_DRONE'], reportsTo: 'config_technician', startPage: '/checks', requiresTwoFactor: false };
    const theirs = mine => ({
      ...mine,
      plantName: 'The other plant',
      settings: { ...mine.settings, look: { accent: '#1a73e8', mode: 'light' }, rules: { ...mine.settings.rules, cameBackDays: 14 }, timezone: 'Asia/Tokyo' },
      lists: mine.lists.map(list => (list.key === 'check_kinds' ? { ...list, entries: [...list.entries, { key: 'torque', name: 'Torque check', order: 9, isActive: true }] } : list)),
      trades: [{ name: 'Electrical', order: 0 }],
      roles: [...mine.roles.map(role => (role.key === 'config_technician' ? { ...role, startPage: '/checks' } : role)), packer,
        { key: 'boss', name: 'Boss', description: 'Everything', permissions: ['SUPER_ADMIN'], reportsTo: null }],
      checks: [...mine.checks.map(check => (check.name === 'Start-of-shift check' ? { ...check, needs: 'A torch' } : check)),
        { name: 'Dock check', kind: 'torque', place: 'Loading dock', needs: '', fields: [{ key: 'clear', name: 'Clear', type: 'pass_fail' }], when: { every: 'day', event: null, count: 1, whileRunning: false }, roles: ['packer'], onFail: 'nothing', target: null, secondPerson: false, isActive: true }],
      tellRules: [...mine.tellRules, { name: 'Holds to the electricians', event: 'hold.placed', area: '', shift: null, after: null, urgentOnly: false, roles: [], trades: ['Electrical'], onCall: [], peopleNamed: 2, channels: ['app'], isActive: true }],
      roleViews: [...mine.roleViews, { page: '/numbers', role: 'packer', query: 'days=7' }]
    });

    test('it is signed, by whoever may bring one in, in one of the two ways', async () => {
      const mine = await file();
      expect((await admin.post('/api/config-file/apply').send({ file: mine, mode: 'add' })).status).toBe(400);
      expect((await operator.post('/api/config-file/apply').send({ file: mine, mode: 'add', ...sign })).status).toBe(403);
      await expectStatus(await bring(mine, { mode: 'overwrite' }), 400);
      // The plant's own file brought in changes nothing
      const nothing = data(await expectStatus(await bring(mine, { mode: 'replace' }), 200));
      expect(nothing.done.every(part => part.added === 0 && part.changed === 0)).toBe(true);
      expect(nothing.skipped).toEqual([]);
    });

    test('"add" brings in what the plant does not have and changes nothing it has', async () => {
      const mine = await file();
      const result = data(await expectStatus(await bring(theirs(mine), { mode: 'add' }), 200));
      const part = key => result.done.find(one => one.part === key);
      expect(part('lists')).toMatchObject({ added: 1, changed: 0 });
      expect(part('trades')).toMatchObject({ added: 1 });
      expect(part('roles')).toMatchObject({ added: 1, changed: 0 });
      expect(part('checks')).toMatchObject({ added: 1, changed: 0 });
      expect(part('tellRules')).toMatchObject({ added: 1 });
      expect(part('roleViews')).toMatchObject({ added: 1 });
      // A role that holds every permission is never brought in
      expect(result.skipped).toEqual(['Role Boss: a role that holds every permission is not brought in']);
      const now = await file();
      // What was here stays as it was: the look, the rule, the technician's start page, the check's "what to bring"
      expect(now.settings.look).toEqual(mine.settings.look);
      expect(now.settings.rules.cameBackDays).toBe(10);
      expect(now.roles.find(role => role.key === 'config_technician').startPage).toBe('');
      expect(now.checks.find(check => check.name === 'Start-of-shift check').needs).toBe('');
      // What came in: the role without the permission this app does not have, reporting to the technician
      expect(now.roles.find(role => role.key === 'packer')).toMatchObject({ permissions: ['VIEW_LINES'], reportsTo: 'config_technician', startPage: '/checks' });
      // The check at no place in particular (this plant has no "Loading dock"), for the new role, of the new kind
      expect(now.checks.find(check => check.name === 'Dock check')).toMatchObject({ kind: 'torque', place: '', roles: ['packer'] });
      // The rule names nobody, and tells the trade
      expect(now.tellRules.find(rule => rule.name === 'Holds to the electricians')).toMatchObject({ trades: ['Electrical'], peopleNamed: 0 });
      expect(now.roleViews).toContainEqual({ page: '/numbers', role: 'packer', query: 'days=7' });
      // Brought in a second time, nothing more is added
      const again = data(await expectStatus(await bring(theirs(mine), { mode: 'add' }), 200));
      expect(again.done.every(one => one.added === 0 && one.changed === 0)).toBe(true);
    });

    test('problems go out with the file and come in: added by name, a quality problem said so, none taken away', async () => {
      const Problem = require('../models/Problem');
      await Problem.create({ problemName: 'Config jam', isQualityRelated: false, addedBy: new (require('mongoose').Types.ObjectId)() });
      const before = await file();
      expect(before.problems).toEqual(expect.arrayContaining([{ name: 'Config jam', quality: false, isActive: true }]));
      const sent = { ...before, problems: [...before.problems, { name: 'Label crooked', names: { es: 'Etiqueta chueca' }, quality: true, isActive: true }] };
      expect((await compare(sent)).body.data.parts.find(part => part.key === 'problems').adds).toEqual(['Label crooked']);
      const result = data(await expectStatus(await bring(sent), 200));
      expect(result.done.find(part => part.part === 'problems')).toMatchObject({ added: 1, changed: 0 });
      const made = await Problem.findOne({ problemName: 'Label crooked' }).lean();
      expect(made).toMatchObject({ isQualityRelated: true });
      expect(Object.fromEntries(Object.entries(made.names || {}))).toEqual({ es: 'Etiqueta chueca' });
      // A file without a problem leaves it here
      await expectStatus(await bring({ ...before, problems: [] }, { mode: 'replace' }), 200);
      expect(await Problem.countDocuments({ problemName: { $in: ['Config jam', 'Label crooked'] } })).toBe(2);
    });

    test('"replace" brings in the words in every language, the AI assistant\'s name, and Help says them', async () => {
      const before = await file();
      const words = {
        ...before,
        settings: {
          ...before.settings,
          terminology: { ...before.settings.terminology, line: { singular: 'Cell', plural: 'Cells' } },
          terminologyNames: { es: { line: { singular: 'Celda', plural: 'Celdas' } } },
          aiName: 'Hal'
        }
      };
      expect(data(await expectStatus(await bring(words, { mode: 'replace' }), 200)).skipped).toEqual([]);
      const now = await file();
      expect(now.settings.terminology.line).toEqual({ singular: 'Cell', plural: 'Cells' });
      expect(now.settings.terminologyNames.es.line).toEqual({ singular: 'Celda', plural: 'Celdas' });
      expect(now.settings.aiName).toBe('Hal');
      // Help says the plant's word at once, as the Wording page makes it
      const HelpArticle = require('../models/HelpArticle');
      const articles = await HelpArticle.find({ builtIn: true }).select('title overview').lean();
      expect(articles.some(article => /\bcell\b/i.test(`${article.title} ${article.overview}`))).toBe(true);
      // A word the page would refuse is refused here too, and nothing else changes
      const bad = { ...now, settings: { ...now.settings, terminologyNames: { es: { line: { singular: 'C<e>lda', plural: 'Celdas' } } } } };
      expect(data(await expectStatus(await bring(bad, { mode: 'replace' }), 200)).skipped.join(' ')).toMatch(/other languages/);
      expect((await file()).settings.terminologyNames.es.line.singular).toBe('Celda');
      await expectStatus(await bring(before, { mode: 'replace' }), 200);
    });

    test('"replace" also makes what the plant has the same as the file; the plant\'s clock and its administrator are left alone', async () => {
      const before = await file();
      const result = data(await expectStatus(await bring(theirs(before), { mode: 'replace' }), 200));
      const part = key => result.done.find(one => one.part === key);
      expect(part('settings').changed).toBe(2);
      expect(part('roles').changed).toBe(1);
      expect(part('checks').changed).toBe(1);
      const now = await file();
      expect(now.settings.look).toEqual({ accent: '#1a73e8', mode: 'light' });
      expect(now.settings.rules.cameBackDays).toBe(14);
      // The clock is the plant's own: never taken from a file
      expect(now.settings.timezone).toBe(before.settings.timezone);
      expect(now.roles.find(role => role.key === 'config_technician').startPage).toBe('/checks');
      expect(now.checks.find(check => check.name === 'Start-of-shift check')).toMatchObject({ needs: 'A torch', place: 'Config Line' });
      // The rule that named a person here keeps that person (a file never names one, and never takes one away)
      expect(now.tellRules.find(rule => rule.name === 'Calls to a technician by name').peopleNamed).toBe(1);
      // The administrator's own role is as it was
      expect(now.roles.find(role => role.key === 'test_admin')).toEqual(before.roles.find(role => role.key === 'test_admin'));
      // In the audit log, with what it did
      await new Promise(resolve => setTimeout(resolve, 200));
      const logged = await require('../models/AuditLog').find({ entityType: 'PlantConfiguration', action: 'UPDATE' }).lean();
      expect(logged.length).toBeGreaterThanOrEqual(3);
    });

    test('nobody gives a role, or changes one, past what they hold themselves; the rest comes in', async () => {
      // Someone trusted with the install, and with seeing the lines
      const it = await createAgentWithPermissions(app, ['MANAGE_CONFIG_FILE', 'VIEW_LINES'], { email: 'config-it@test.local', roleKey: 'config_it' });
      await createAgentWithPermissions(app, ['VIEW_LINES'], { email: 'config-guest@test.local', roleKey: 'config_guest' });
      const Permission = require('../models/Permission');
      const { SYSTEM_PERMISSIONS } = require('../config/permissions');
      await Permission.updateOne({ key: 'MANAGE_USERS' }, { $setOnInsert: { key: 'MANAGE_USERS', name: SYSTEM_PERMISSIONS.MANAGE_USERS.name, description: 'Manage users', category: SYSTEM_PERMISSIONS.MANAGE_USERS.category, module: SYSTEM_PERMISSIONS.MANAGE_USERS.module, isSystem: true } }, { upsert: true });
      const mine = await file();
      const role = key => mine.roles.find(one => one.key === key);
      const made = (key, permissions) => ({ key, name: key, description: key, permissions, reportsTo: null, startPage: '', requiresTwoFactor: false });
      const roles = [
        made('config_helper', ['VIEW_LINES', 'MANAGE_USERS']),
        made('config_visitor', ['VIEW_LINES']),
        // A role that holds less than they do is given more than they do
        { ...role('config_guest'), permissions: ['VIEW_LINES', 'MANAGE_USERS'] },
        // A role that holds more than they do has it all taken away, and reports to someone else
        { ...role('config_technician'), permissions: ['VIEW_LINES'], reportsTo: 'config_guest' }
      ];
      const result = data(await expectStatus(await it.post('/api/config-file/apply').send({ file: { ...mine, roles }, mode: 'replace', parts: ['roles'], ...sign }), 200));
      expect(result.done).toEqual([{ part: 'roles', added: 1, changed: 0 }]);
      expect(result.skipped).toEqual([
        'Role config_helper: A role can be given only permissions you hold yourself.',
        'Role config_guest: A role can be given only permissions you hold yourself.',
        'Role config_technician: This role holds permissions you do not hold, so only someone who holds them can give or change it.'
      ]);
      const now = (await file()).roles;
      const held = key => now.find(one => one.key === key);
      expect(held('config_helper')).toBeUndefined();
      expect(held('config_visitor').permissions).toEqual(['VIEW_LINES']);
      expect(held('config_guest')).toEqual(role('config_guest'));
      expect(held('config_technician')).toEqual(role('config_technician'));
      // The administrator holds everything, so the same file comes in whole
      const whole = data(await expectStatus(await bring({ ...mine, roles }, { mode: 'replace', parts: ['roles'] }), 200));
      expect(whole).toMatchObject({ done: [{ part: 'roles', added: 1, changed: 2 }], skipped: [] });
      await expectStatus(await bring(mine, { mode: 'replace', parts: ['roles'] }), 200);
    });

    test('only some parts can be brought in', async () => {
      const mine = await file();
      const more = { ...mine, trades: [...mine.trades, { name: 'Mechanical', order: 1 }], roles: [...mine.roles, { key: 'cleaner', name: 'Cleaner', description: 'Cleans', permissions: ['VIEW_LINES'], reportsTo: null }] };
      const result = data(await expectStatus(await bring(more, { mode: 'add', parts: ['trades'] }), 200));
      expect(result.done).toEqual([{ part: 'trades', added: 1, changed: 0 }]);
      expect((await file()).roles.find(role => role.key === 'cleaner')).toBeUndefined();
    });
  });
});

