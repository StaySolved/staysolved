// services/configFileService.js
// The plant's configuration as one file. Out: everything a plant set up
// to make the app its own, read from the service or record that owns each part. Never in
// it: people, secrets, or anything that happened (issues, checks done, notices, the trail).
// A part that points at a person (a rule that tells a named person) goes out naming
// nobody. Things are named by their own keys and names, never by a database id, so the
// file means the same on another install.

const mongoose = require('mongoose');
const PlantSettings = require('../models/PlantSettings');
const plantSettingsService = require('./plantSettingsService');

const KIND = 'staysolved-plant-configuration';
const VERSION = 1;

const plain = value => (value instanceof Map ? Object.fromEntries(value) : value);
const names = record => { const held = plain(record.names); return held && Object.keys(held).length ? held : undefined; };
// A list the plant added is known here by its record's id. In the file it is known by its
// name ("own:Suppliers"), wherever something refers to it.
const OWN = 'own:';
const model = name => mongoose.model(name);

/**
 * The plant's configuration, as an object to save as one file.
 * @returns {Promise<object>}
 */
async function out() {
  const settings = await plantSettingsService.getSettings();
  const raw = await PlantSettings.findOne({ _singleton: true }).lean();
  const Role = require('../models/Role');
  const roles = await Role.find({ deletedAt: null }).populate('permissions', 'key').populate('reportsTo', 'key').sort({ name: 1 }).lean();
  const roleKey = new Map(roles.map(role => [String(role._id), role.key]));
  const trades = await require('../models/Trade').find({}).sort({ order: 1, name: 1 }).lean();
  const tradeName = new Map(trades.map(trade => [String(trade._id), trade.name]));
  const everything = { hasPermission: () => true };

  const [lists, forms, types, plans, rules, views, callKinds, changeoverKinds, stages, families, help] = await Promise.all([
    require('./listService').all(everything),
    require('./formService').all(),
    require('../models/AssetType').find({}).sort({ name: 1 }).lean(),
    model('CheckPlan').find({}).sort({ name: 1 }).lean(),
    require('../models/TellRule').find({}).sort({ name: 1 }).lean(),
    require('../models/SavedView').find({ kind: 'role' }).lean(),
    require('./callKindService').kinds(null),
    require('../models/ChangeoverKind').find({}).sort({ order: 1, name: 1 }).lean(),
    require('../models/Stage').find({}).sort({ order: 1, name: 1 }).lean(),
    require('../models/ProductFamily').find({}).sort({ name: 1 }).lean(),
    require('../models/HelpArticle').find({ $or: [{ builtIn: { $ne: true } }, { changedByPlant: true }] }).lean()
  ]);
  const typeKey = new Map(types.map(type => [String(type._id), type.key || type.name]));
  const listKey = new Map(lists.filter(list => list.own).map(list => [list.key, `${OWN}${list.name}`]));
  // A field or a setting as the plant wrote it (the definition, never an answer)
  const fieldOut = ({ _id, ...field }) => (field.list && listKey.has(field.list) ? { ...field, list: listKey.get(field.list) } : field);

  return {
    kind: KIND,
    version: VERSION,
    app: require('../package.json').version,
    madeAt: new Date().toISOString(),
    plantName: settings.plantName || '',

    // The switches, the words, the rules, the look, the choices and the plant's clock
    settings: {
      modules: settings.modules,
      terminology: settings.terminology,
      terminologyNames: settings.terminologyNames || {},
      aiName: raw?.aiName || '',
      methodNames: raw?.methodNames || {},
      rules: raw?.rules || {},
      targets: raw?.targets || {},
      // (the logo is a file of the install: it does not travel in this one)
      look: { accent: settings.look.accent, mode: settings.look.mode },
      options: settings.options,
      timezone: settings.timezone,
      weekStartsOn: settings.weekStartsOn,
      defaultLanguage: settings.defaultLanguage,
      shifts: (raw?.shifts || []).map(({ _id, ...shift }) => shift)
    },

    // Every list with its entries, switched-off ones too (they keep their names in history)
    lists: lists.map(list => ({
      key: listKey.get(list.key) || list.key, name: list.name, names: list.names, own: list.own === true,
      entries: list.entries.map(entry => ({ key: entry.key, name: entry.name, names: entry.names, description: entry.description || undefined, means: entry.means || undefined, order: entry.order, isActive: entry.isActive !== false }))
    })),

    // What each form shows and asks, and the plant's own fields on it
    forms: forms.map(form => ({
      key: form.key,
      builtIn: (form.builtIn || []).map(field => ({ key: field.key, hidden: field.hidden === true, required: field.required === true })),
      fields: (form.fields || []).map(fieldOut)
    })),

    // The kinds of thing in the plant's tree, with their own fields and settings
    treeTypes: types.map(type => ({
      key: type.key, name: type.name, names: names(type), description: type.description || '', role: type.role, category: type.category, icon: type.icon, color: type.color,
      fields: (type.fields || []).map(fieldOut), settings: (type.settings || []).map(fieldOut), sheetBy: type.sheetBy,
      allowedChildTypes: (type.allowedChildTypes || []).map(child => typeKey.get(String(child))).filter(Boolean)
    })),

    // The roles with what each may do (permissions by key), never who holds them
    roles: roles.map(role => ({
      key: role.key, name: role.name, description: role.description, duties: role.duties || '', starter: role.starter || null, isSystem: role.isSystem === true,
      permissions: (role.permissions || []).map(permission => permission.key).sort(), reportsTo: role.reportsTo?.key || null,
      startPage: role.startPage || '', requiresTwoFactor: role.requiresTwoFactor === true
    })),

    // The problems a person reports, switched-off ones too (they keep their names in history)
    problems: (await require('../models/Problem').find({}).sort({ problemName: 1 }).lean())
      .map(problem => ({ name: problem.problemName, names: names(problem), quality: problem.isQualityRelated === true, isActive: problem.switchedOffAt == null })),

    trades: trades.map(trade => ({ name: trade.name, names: names(trade), order: trade.order })),
    callKinds: callKinds.map(kind => ({ name: kind.name, names: names(kind), icon: kind.icon, asksFix: kind.asksFix === true, countedOnly: kind.countedOnly === true, forQuality: kind.forQuality === true, builtIn: kind.builtIn || null, order: kind.order, isActive: kind.switchedOffAt == null })),
    changeoverKinds: changeoverKinds.map(kind => ({ name: kind.name, names: names(kind), kind: kind.kind, targetMinutes: kind.targetMinutes || null, order: kind.order })),
    stages: stages.map(stage => ({ name: stage.name, names: names(stage), kind: stage.kind, order: stage.order })),
    productFamilies: families.map(family => ({ name: family.name, names: names(family) })),

    // The checks the plant wrote: what each asks and when. Where it is done is named (a
    // place of that name is looked for when the file comes in), and its roles by key.
    checks: plans.map(plan => ({
      name: plan.name, names: names(plan), kind: plan.kind, place: plan.place?.name || '', needs: plan.needs || '',
      fields: (plan.fields || []).map(fieldOut),
      when: { every: plan.when?.every || null, event: plan.when?.event || null, count: plan.when?.count || 1, whileRunning: plan.when?.whileRunning === true },
      roles: (plan.roles || []).map(role => roleKey.get(String(role))).filter(Boolean),
      onFail: plan.onFail || 'nothing', target: plan.target ?? null, secondPerson: plan.secondPerson === true, isActive: plan.switchedOffAt == null
    })),

    // Who is told. A rule that named a person goes out naming nobody (and says how many it named).
    tellRules: rules.map(rule => ({
      name: rule.name, event: rule.event, area: rule.area?.name || '', shift: rule.shift || null, after: rule.after ?? null, urgentOnly: rule.urgentOnly === true,
      roles: (rule.roles || []).map(role => roleKey.get(String(role))).filter(Boolean),
      trades: (rule.trades || []).map(trade => tradeName.get(String(trade))).filter(Boolean),
      onCall: (rule.onCall || []).map(trade => tradeName.get(String(trade))).filter(Boolean),
      peopleNamed: (rule.people || []).length,
      channels: rule.channels, isActive: rule.switchedOffAt == null
    })),

    // The view each role opens a page on
    roleViews: views.map(view => ({ page: view.page, role: roleKey.get(String(view.role)), query: view.query })).filter(view => view.role),

    // The Help the plant wrote or changed (the app's own articles come with the app)
    help: help.map(article => ({
      slug: article.slug, title: article.title, category: article.category, overview: article.overview, steps: (article.steps || []).map(step => ({ title: step.title, description: step.description })),
      additionalContent: article.additionalContent || '', isPublished: article.isPublished !== false, builtIn: article.builtIn === true
    }))
  };
}

// ---------- Coming in: compared before anything changes ----------

// The parts of the file that are lists of things, each with what tells two of them apart
// and what a person would call one
const PARTS = [
  { key: 'lists', id: one => one.key, says: one => one.name, inside: { key: 'entries', id: one => one.key, says: one => one.name } },
  { key: 'forms', id: one => one.key, says: one => one.key },
  { key: 'treeTypes', id: one => one.key || one.name, says: one => one.name },
  { key: 'roles', id: one => one.key, says: one => one.name },
  { key: 'problems', id: one => one.name, says: one => one.name },
  { key: 'trades', id: one => one.name, says: one => one.name },
  { key: 'callKinds', id: one => one.name, says: one => one.name },
  { key: 'changeoverKinds', id: one => one.name, says: one => one.name },
  { key: 'stages', id: one => one.name, says: one => one.name },
  { key: 'productFamilies', id: one => one.name, says: one => one.name },
  { key: 'checks', id: one => `${one.kind}:${one.name}`, says: one => one.name },
  { key: 'tellRules', id: one => one.name, says: one => one.name },
  { key: 'roleViews', id: one => `${one.role}:${one.page}`, says: one => `${one.role}: ${one.page}` },
  { key: 'help', id: one => one.slug, says: one => one.title }
];
const SETTINGS = ['modules', 'terminology', 'terminologyNames', 'aiName', 'methodNames', 'rules', 'targets', 'look', 'options', 'timezone', 'weekStartsOn', 'defaultLanguage', 'shifts'];

// Two things said the same way whatever order their keys came in
const steady = (value) => {
  if (Array.isArray(value)) return value.map(steady);
  if (value && typeof value === 'object') return Object.fromEntries(Object.keys(value).sort().filter(key => value[key] !== undefined).map(key => [key, steady(value[key])]));
  return value;
};
const same = (a, b) => JSON.stringify(steady(a)) === JSON.stringify(steady(b));

/** A file that is one of the app's, of a version this app reads: the file, or a refusal in words */
function read(file) {
  const { APIError } = require('../utils/APIError');
  if (!file || typeof file !== 'object' || file.kind !== KIND) throw APIError.validation('That is not a plant configuration file of this app');
  if (!Number.isInteger(file.version) || file.version > VERSION) throw APIError.validation('That file was made by a newer version of the app. Update this install first.');
  for (const part of PARTS) if (file[part.key] !== undefined && !Array.isArray(file[part.key])) throw APIError.validation(`The file's "${part.key}" is not a list`);
  if (file.settings !== undefined && (typeof file.settings !== 'object' || Array.isArray(file.settings))) throw APIError.validation('The file\'s settings are not readable');
  return file;
}

/**
 * A file compared with what this plant has, part by part. Nothing changes.
 * @returns {Promise<{ from: { plantName, madeAt, app }, parts: [{ key, adds: string[], changes: string[],
 *   same: number, onlyHere: string[] }], notes: string[] }>} adds: in the file and not here.
 *   changes: in both and different. onlyHere: here and not in the file (bringing the file
 *   in leaves those as they are). notes: what a person should know before bringing it in.
 */
async function compare(sent) {
  const file = read(sent);
  const here = await out();
  const parts = [];
  const notes = [];

  // The settings, one line each
  const settings = { key: 'settings', adds: [], changes: [], same: 0, onlyHere: [] };
  SETTINGS.filter(key => file.settings && file.settings[key] !== undefined).forEach((key) => {
    if (same(file.settings[key], here.settings[key])) settings.same += 1; else settings.changes.push(key);
  });
  parts.push(settings);

  for (const part of PARTS) {
    const theirs = file[part.key] || [];
    const mine = new Map((here[part.key] || []).map(one => [part.id(one), one]));
    const found = { key: part.key, adds: [], changes: [], same: 0, onlyHere: [] };
    const seen = new Set();
    theirs.forEach((one) => {
      const id = part.id(one);
      seen.add(id);
      const there = mine.get(id);
      if (!there) found.adds.push(part.says(one));
      else if (same(one, there)) found.same += 1;
      else found.changes.push(part.says(one));
    });
    found.onlyHere = [...mine.entries()].filter(([id]) => !seen.has(id)).map(([, one]) => part.says(one));
    parts.push(found);
  }

  // What a person should know before bringing it in
  const known = new Set(Object.keys(require('../modules').PERMISSIONS));
  const unknown = [...new Set((file.roles || []).flatMap(role => (role.permissions || []).filter(key => !known.has(key))))];
  if (unknown.length) notes.push(`This version of the app does not have these permissions, and no role will be given them: ${unknown.join(', ')}`);
  const named = (file.tellRules || []).filter(rule => rule.peopleNamed > 0);
  if (named.length) notes.push(`These rules named people where the file came from, and come in naming nobody: ${named.map(rule => rule.name).join(', ')}`);
  const Asset = require('../models/Asset');
  const places = [...new Set([...(file.checks || []).map(check => check.place), ...(file.tellRules || []).map(rule => rule.area)].filter(Boolean))];
  const there = new Set((await Asset.find({ name: { $in: places } }).select('name').lean()).map(asset => asset.name));
  const missing = places.filter(place => !there.has(place));
  if (missing.length) notes.push(`These places are not in this plant's tree. What was at one of them comes in at no place in particular: ${missing.join(', ')}`);

  return { from: { plantName: file.plantName || '', madeAt: file.madeAt || null, app: file.app || '' }, parts, notes };
}

// ---------- Coming in: brought in through each part's own writer ----------

// The settings a file may bring in. The plant's clock (its timezone, shifts, the first day
// of its week, its language) is its own and is never taken from a file.
const BROUGHT_IN = ['modules', 'terminology', 'terminologyNames', 'aiName', 'methodNames', 'rules', 'targets', 'look', 'options'];
// The parts this version brings in. Forms, the tree's types and Help are compared and not
// yet brought in.
const APPLIED = ['settings', 'lists', 'problems', 'trades', 'callKinds', 'changeoverKinds', 'stages', 'productFamilies', 'roles', 'checks', 'tellRules', 'roleViews'];

/**
 * Bring a file in. "add" brings in only what the plant does not have; "replace" also makes
 * what it has the same as the file. Nothing the plant has and the file lacks is removed or
 * switched off, no role that holds every permission is touched, nobody's own role is
 * changed by them, and no role is given a permission they do not hold, or changed where it
 * holds one (services/reachService.js, as on the roles page). Each thing goes through its
 * own writer; one that is refused is skipped and said, and the rest go on.
 * @param {object} sent - the file
 * @param {{ mode: 'add' | 'replace', parts?: string[] }} how - parts: the keys to bring in (default: all of APPLIED)
 * @param {object} user - req.user
 * @returns {Promise<{ mode, done: [{ part, added: number, changed: number }], skipped: string[] }>}
 */
async function apply(sent, { mode = 'add', parts } = {}, user) {
  const { APIError } = require('../utils/APIError');
  const file = read(sent);
  if (!['add', 'replace'].includes(mode)) throw APIError.validation('Bring it in by adding what is missing, or by replacing what is here');
  const wanted = new Set((Array.isArray(parts) && parts.length ? parts : APPLIED).filter(key => APPLIED.includes(key)));
  const replace = mode === 'replace';
  const done = [];
  const skipped = [];
  const tally = (part) => { const one = { part, added: 0, changed: 0 }; done.push(one); return one; };
  // One thing brought in: refused, it is skipped and said (once), and the rest go on
  const each = async (what, work) => {
    try { return await work(); } catch (error) {
      const said = `${what}: ${error.message}`;
      if (!skipped.includes(said)) skipped.push(said);
      return null;
    }
  };

  // ----- The settings (only where the plant chose "replace": a setting is never "missing")
  if (wanted.has('settings') && replace && file.settings) {
    const count = tally('settings');
    const here = (await out()).settings;
    const set = file.settings;
    const differs = key => BROUGHT_IN.includes(key) && set[key] !== undefined && !same(set[key], here[key]);
    if (differs('modules')) {
      await each('The switches', async () => {
        const registry = require('../modules');
        const offered = Object.fromEntries(Object.entries(set.modules).filter(([key, value]) => registry.isOffered(key) && typeof value === 'boolean'));
        await PlantSettings.updateModules(offered, user.id);
        count.changed += 1;
      });
    }
    // The words: the plant's own, in its other languages, and what it calls the AI, 6S and Kaizen
    if (['terminology', 'terminologyNames', 'aiName', 'methodNames'].some(differs)) {
      await each('The words', async () => {
        const checks = require('../utils/terminologyWords');
        const { TERM_KEYS, TERM_MAX_LENGTH } = require('../constants/terminology');
        const words = {};
        for (const key of TERM_KEYS) {
          const word = (set.terminology || {})[key];
          if (!word) continue;
          for (const form of ['singular', 'plural']) {
            const text = typeof word[form] === 'string' ? word[form].trim() : '';
            if (!text || text.length > TERM_MAX_LENGTH || !checks.TERM_PATTERN.test(text)) throw new Error(`"${key}" is not a word the app can use`);
          }
          words[key] = { singular: word.singular.trim(), plural: word.plural.trim() };
        }
        if (!checks.isValidTerminologyNames(set.terminologyNames)) throw new Error('its words in other languages are not words the app can use');
        if (set.aiName && !checks.isValidName(set.aiName)) throw new Error('the AI assistant\'s name is not one the app can use');
        const otherLanguages = set.terminologyNames ? checks.cleanTerminologyNames(set.terminologyNames) : undefined;
        await PlantSettings.updateTerminology({ ...here.terminology, ...words }, user.id, otherLanguages, set.aiName ? set.aiName.trim() : undefined, checks.cleanMethodNames(set.methodNames));
        plantSettingsService.clearCache();
        // The built-in Help articles say "line" where the plant does, as the Wording page makes them
        await require('./helpArticleService').syncBuiltInArticles();
        count.changed += 1;
      });
    }
    if (differs('rules')) await each('The rules', async () => { await require('./ruleService').save(set.rules, user.id); count.changed += 1; });
    if (differs('targets')) await each('The targets', async () => { await require('./numberService').setTargets(set.targets, user.id); count.changed += 1; });
    if (differs('look')) await each('The look', async () => { await require('./lookService').save({ accent: set.look?.accent, mode: set.look?.mode }, user.id); count.changed += 1; });
    if (differs('options')) await each('The plant\'s choices', async () => { await PlantSettings.updateOptions(set.options || {}, user.id); count.changed += 1; });
    plantSettingsService.clearCache();
  }

  // ----- The lists and their entries
  const listService = require('./listService');
  const everything = { id: user.id, hasPermission: () => true };
  const realList = new Map();   // the file's name for a list -> its key here
  if (wanted.has('lists')) {
    const count = tally('lists');
    const mine = await listService.all(everything);
    for (const list of file.lists || []) {
      await each(`List ${list.name}`, async () => {
        let here = list.own ? mine.find(one => one.own && one.name === list.name) : mine.find(one => one.key === list.key);
        if (!here && list.own) { here = await listService.addList({ name: list.name, names: list.names }, everything); count.added += 1; }
        if (!here) throw new Error('this app has no such list');
        realList.set(list.key, here.key);
        for (const entry of list.entries || []) {
          await each(`${list.name}: ${entry.name}`, async () => {
            const there = (here.entries || []).find(one => one.key === entry.key);
            if (!there) {
              await listService.add(here.key, { key: entry.key, name: entry.name, names: entry.names, description: entry.description, means: entry.means, order: entry.order }, everything);
              count.added += 1;
            } else if (replace && !same({ name: entry.name, names: entry.names, description: entry.description || '', isActive: entry.isActive !== false }, { name: there.name, names: there.names, description: there.description || '', isActive: there.isActive !== false })) {
              await listService.change(here.key, there._id, { name: entry.name, names: entry.names || {}, description: entry.description || '', isActive: entry.isActive !== false }, everything);
              count.changed += 1;
            }
          });
        }
      });
    }
  }
  // (a field that chooses from one of the plant's own lists names that list as it is known here)
  const fieldIn = field => (typeof field.list === 'string' && field.list.startsWith(OWN) ? { ...field, list: realList.get(field.list) || field.list } : field);

  // ----- The short lists of the plant's own names
  // (nameField: what the record calls its name, where it is not "name")
  const named = async (part, Model, fieldsOf, nameField = 'name') => {
    if (!wanted.has(part)) return;
    const count = tally(part);
    for (const one of file[part] || []) {
      await each(`${part}: ${one.name}`, async () => {
        if (typeof one.name !== 'string' || !one.name.trim()) throw new Error('it has no name');
        const there = await Model.findOne({ [nameField]: one.name });
        if (!there) { const made = new Model({ ...fieldsOf(one), addedBy: user.id }); if (made.setNames) made.setNames(one.names); await made.save(); count.added += 1; return; }
        if (!replace || same(fieldsOf(there.toObject()), fieldsOf(one))) return;
        Object.assign(there, fieldsOf(one));
        if (there.setNames && one.names) there.setNames(one.names);
        await there.save();
        count.changed += 1;
      });
    }
  };
  // A problem the file has is added, or (replacing) made a quality problem or not as the file says
  await named('problems', require('../models/Problem'), one => ({ problemName: (one.problemName ?? one.name).trim(), isQualityRelated: (one.isQualityRelated ?? one.quality) === true }), 'problemName');
  await named('trades', require('../models/Trade'), one => ({ name: one.name, order: one.order || 0 }));
  await named('callKinds', require('../models/CallKind'), one => ({ name: one.name, icon: one.icon, asksFix: one.asksFix === true, countedOnly: one.countedOnly === true, ...(one.forQuality !== undefined && { forQuality: one.forQuality === true }), order: one.order || 0 }));
  await named('changeoverKinds', require('../models/ChangeoverKind'), one => ({ name: one.name, kind: one.kind, targetMinutes: one.targetMinutes || null, order: one.order || 0 }));
  await named('stages', require('../models/Stage'), one => ({ name: one.name, kind: one.kind, order: one.order || 0 }));
  await named('productFamilies', require('../models/ProductFamily'), one => ({ name: one.name }));

  // ----- The roles: what each may do, by permission key. Never who holds them.
  const Role = require('../models/Role');
  if (wanted.has('roles')) {
    const count = tally('roles');
    const Permission = require('../models/Permission');
    const permissionId = new Map((await Permission.find({ deletedAt: null }).select('key').lean()).map(permission => [permission.key, permission._id]));
    const me = await require('../models/User').findById(user.id).select('dynamicRole additionalRoles').lean();
    const myRoles = new Set([me?.dynamicRole, ...(me?.additionalRoles || [])].filter(Boolean).map(String));
    const pages = new Set(require('../modules').PAGES.filter(page => !/[:*]/.test(page.path)).map(page => page.path));
    const reach = require('./reachService');
    for (const role of file.roles || []) {
      await each(`Role ${role.name}`, async () => {
        if (!/^[a-z0-9_]{2,50}$/.test(role.key || '')) throw new Error('its key is not one the app can use');
        // A role that holds everything is the administrator's: a file never makes or changes
        // one (the plant's own, where it has that role already, is left as it is and not said)
        if ((role.permissions || []).includes('SUPER_ADMIN')) {
          if (await Role.exists({ key: role.key, deletedAt: null })) return;
          throw new Error('a role that holds every permission is not brought in');
        }
        const permissions = (role.permissions || []).map(key => permissionId.get(key)).filter(Boolean);
        const startPage = pages.has(role.startPage) ? role.startPage : '';
        const there = await Role.findOne({ key: role.key, deletedAt: null }).populate('permissions', 'key');
        if (!there) {
          await reach.refuseBeyondPermissions({ user }, permissions);
          await Role.create({ name: role.name, key: role.key, description: role.description || role.name, duties: role.duties || '', permissions, starter: role.starter || null, isSystem: false, requiresTwoFactor: role.requiresTwoFactor === true, startPage });
          count.added += 1;
          return;
        }
        if (!replace) return;
        if ((there.permissions || []).some(permission => permission.key === 'SUPER_ADMIN')) throw new Error('the role that holds every permission here is left as it is');
        if (myRoles.has(String(there._id))) throw new Error('it is your own role: someone else brings in a change to it');
        const before = { name: there.name, description: there.description, duties: there.duties || '', permissions: there.permissions.map(permission => permission.key).sort(), startPage: there.startPage || '', requiresTwoFactor: there.requiresTwoFactor === true };
        const after = { name: role.name, description: role.description || role.name, duties: role.duties || '', permissions: (role.permissions || []).filter(key => permissionId.has(key)).sort(), startPage, requiresTwoFactor: role.requiresTwoFactor === true };
        if (same(before, after)) return;
        await reach.refuseBeyondRole({ user }, there._id);
        await reach.refuseBeyondPermissions({ user }, permissions);
        Object.assign(there, { name: after.name, description: after.description, duties: after.duties, permissions, startPage, requiresTwoFactor: after.requiresTwoFactor });
        await there.save();
        count.changed += 1;
      });
    }
    // Who each reports to, once every role is there
    const byKey = new Map((await Role.find({ deletedAt: null }).select('key reportsTo').lean()).map(role => [role.key, role]));
    for (const role of (file.roles || []).filter(one => one.reportsTo && byKey.has(one.key) && byKey.has(one.reportsTo))) {
      const here = byKey.get(role.key);
      const above = byKey.get(role.reportsTo);
      if ((replace || !here.reportsTo) && String(here.reportsTo || '') !== String(above._id) && String(here._id) !== String(above._id)) {
        await each(`Role ${role.name}`, async () => {
          // (said once: a file that replaces has already listed this role as skipped)
          if (myRoles.has(String(here._id))) { if (replace) return; throw new Error('it is your own role: someone else brings in a change to it'); }
          await reach.refuseBeyondRole({ user }, here._id);
          await Role.updateOne({ _id: here._id }, { $set: { reportsTo: above._id } });
        });
      }
    }
    require('../middleware/auth').clearPermissionCache?.();
  }
  const roleId = new Map((await Role.find({ deletedAt: null }).select('key').lean()).map(role => [role.key, String(role._id)]));
  // What the plant has now, as a file would say it: a thing that is the same already is left alone
  const now = (wanted.has('checks') || wanted.has('tellRules')) ? await out() : null;
  const Asset = require('../models/Asset');
  const placeId = async name => (name ? (await Asset.findOne({ name }).inUse().select('_id').lean())?._id || null : null);

  // ----- The checks
  if (wanted.has('checks')) {
    const count = tally('checks');
    const CheckPlan = mongoose.model('CheckPlan');
    const checkService = require('./checkService');
    for (const check of file.checks || []) {
      await each(`Check ${check.name}`, async () => {
        const there = await CheckPlan.findOne({ name: check.name, kind: check.kind }).lean();
        const place = await placeId(check.place);
        // As it would stand here: a place or a role this plant does not have is not part of it
        const asHere = { ...check, place: place ? check.place : '', roles: (check.roles || []).filter(key => roleId.has(key)) };
        // (a file written by hand may say less about a question than the app keeps: the check is
        // the same when everything the file says about each question is so here)
        const mine = now.checks.find(one => one.name === check.name && one.kind === check.kind);
        const sameQuestions = mine && (asHere.fields || []).length === mine.fields.length
          && (asHere.fields || []).every((field, index) => Object.keys(field).every(key => same(field[key], mine.fields[index][key])));
        if (there && (!replace || (sameQuestions && same({ ...asHere, fields: null }, { ...mine, fields: null })))) return;
        const body = {
          name: check.name, names: check.names, kind: check.kind, place: place ? String(place) : null, needs: check.needs || '',
          fields: (check.fields || []).map(fieldIn),
          when: check.when?.event ? { event: check.when.event } : check.when?.every ? { every: check.when.every, count: check.when.count, whileRunning: check.when.whileRunning } : null,
          roles: (check.roles || []).map(key => roleId.get(key)).filter(Boolean),
          onFail: check.onFail || 'nothing', target: check.target ?? null, secondPerson: check.secondPerson === true, isActive: check.isActive !== false
        };
        await checkService.savePlan(there ? String(there._id) : null, body, user);
        if (there) count.changed += 1; else count.added += 1;
      });
    }
  }

  // ----- Who is told. A rule that named people comes in naming nobody.
  if (wanted.has('tellRules')) {
    const count = tally('tellRules');
    const TellRule = require('../models/TellRule');
    const tradeId = new Map((await require('../models/Trade').find({}).select('name').lean()).map(trade => [trade.name, String(trade._id)]));
    const shifts = require('../config/timezone.config').SHIFT_KEYS;
    for (const rule of file.tellRules || []) {
      await each(`Rule ${rule.name}`, async () => {
        const there = await TellRule.findOne({ name: rule.name }).lean();
        // (how many people it named where it came from is not part of the rule here)
        const said = ({ peopleNamed, ...rest }) => rest;
        const area = await placeId(rule.area);
        const asHere = { ...rule, area: area ? rule.area : '', shift: shifts.includes(rule.shift) ? rule.shift : null, roles: (rule.roles || []).filter(key => roleId.has(key)), trades: (rule.trades || []).filter(name => tradeId.has(name)), onCall: (rule.onCall || []).filter(name => tradeId.has(name)) };
        if (there && (!replace || same(said(asHere), said(now.tellRules.find(one => one.name === rule.name) || {})))) return;
        await require('./tellService').saveRule(there ? String(there._id) : null, {
          name: rule.name, event: rule.event, area: area ? String(area) : null, shift: shifts.includes(rule.shift) ? rule.shift : null,
          after: rule.after ?? undefined, urgentOnly: rule.urgentOnly === true,
          roles: (rule.roles || []).map(key => roleId.get(key)).filter(Boolean),
          trades: (rule.trades || []).map(name => tradeId.get(name)).filter(Boolean),
          onCall: (rule.onCall || []).map(name => tradeId.get(name)).filter(Boolean),
          // (the people a rule named stay where the file came from: here they are kept if it had any)
          people: there ? (there.people || []).map(String) : [],
          channels: rule.channels, isActive: rule.isActive !== false
        }, user);
        if (there) count.changed += 1; else count.added += 1;
      });
    }
  }

  // ----- The view each role opens a page on
  if (wanted.has('roleViews')) {
    const count = tally('roleViews');
    const SavedView = require('../models/SavedView');
    for (const view of file.roleViews || []) {
      await each(`View ${view.role}: ${view.page}`, async () => {
        const role = roleId.get(view.role);
        if (!role) throw new Error('this plant has no such role');
        const there = await SavedView.findOne({ kind: 'role', role, page: view.page }).lean();
        if (there && (!replace || there.query === view.query)) return;
        await require('./viewService').setRoleDefault({ page: view.page, role, query: view.query });
        if (there) count.changed += 1; else count.added += 1;
      });
    }
  }

  return { mode, done, skipped };
}

module.exports = { KIND, VERSION, OWN, PARTS, SETTINGS, APPLIED, out, read, compare, apply, same };
