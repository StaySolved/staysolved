// modules/index.js
// The registry: every module's declaration, read by the server and sent to the client.
//
// A module declares, in its own file in this folder, everything that belongs to it:
//   key, name, description
//   defaultOn       its state on a new install
//   offered: false  declared and kept working, but not offered to a plant yet: it is always
//                   off, Plant Settings does not list it and it cannot be switched on
//   requiresAI      on only when Merlin has an AI to ask
//   neverInDemo     off on the demo site whatever was saved
//   api             the paths under /api it owns. A path may hold :parameters and covers
//                   everything below it. While the module is off they answer 403
//                   MODULE_DISABLED. Where two declared paths cover a request, the longer
//                   one wins ("/lines/:lineId/parameters" over "/lines").
//   areas           the rows of the role form: [{ key, levels: [levelKey, ...] }], the levels
//                   in order. A level holds its own permissions and those of the levels
//                   before it ("fix" holds "report" and "run the line" too). Area keys are
//                   unique across modules. The starter roles (starterRoles.js) say a level
//                   for each area they work in.
//   permissions     each with its name, its description, the group the full list shows it
//                   under, and where the role form sets it: level: 'area.level', or
//                   alone: true for a single tick (a signature, a decision someone else must
//                   not make, a page that names people), or administratorOnly: true.
//                   An administrator holds every permission.
//   pages           the app's pages: the path, the page's name in the client
//                   (client/src/pages.js), any: the permissions of which one is enough to
//                   open it (none: anyone signed in), and menu: where the menus list it
//                   (menus.js). A menu entry may have its own "to" and its own "any".
//   collections     what Merlin and the Claude connector read only while the module is on
//
// The core is a module like the others, without a switch. Nothing else lists routes,
// permissions, pages or menu entries: the API's guard, config/permissions.js, the role form,
// the client's route table and its menus all read this. A switch hides a module and keeps
// its records; no switch deletes anything.

const { MENUS } = require('./menus');
const { STARTER_ROLES } = require('./starterRoles');

const CORE = 'core';

// The order is the order Plant Settings lists them in
const MODULES = [
  require('./core'),
  require('./changeovers'),
  require('./quality'),
  require('./pm'),
  require('./parameters'),
  require('./merlin'),
  require('./kaizen'),
  require('./sixs'),
  require('./safety'),
  require('./training'),
  require('./documents'),
  require('./diagnosticTrees'),
  require('./plc'),
  require('./claudeConnector'),
  require('./purchasing'),
  require('./compliance'),
  require('./problemSolving'),
  require('./launches'),
  require('./hr')
];

const byKey = new Map(MODULES.map(m => [m.key, m]));
const getModule = key => byKey.get(key) || null;

/** Every module with a switch: all but the core, offered or not */
const SWITCHES = MODULES.filter(m => m.key !== CORE);
const SWITCH_KEYS = SWITCHES.map(m => m.key);

/** Whether a plant can switch this module (read on each call: a test offers a module to try it) */
const isOffered = key => SWITCH_KEYS.includes(key) && byKey.get(key).offered !== false;
const offeredModules = () => SWITCHES.filter(m => isOffered(m.key));

// ---------- Permissions ----------

/** Every permission: { KEY: { name, description, group, level | alone | administratorOnly, module } } */
const PERMISSIONS = {};
for (const m of MODULES) {
  for (const [key, permission] of Object.entries(m.permissions || {})) {
    if (PERMISSIONS[key]) throw new Error(`Permission ${key} is declared by ${PERMISSIONS[key].module} and by ${m.key}`);
    PERMISSIONS[key] = { ...permission, module: m.key };
  }
}
const PERMISSION_GROUPS = [...new Set(Object.values(PERMISSIONS).map(p => p.group))];

// ---------- Areas and levels (the role form) ----------

/** Every area in the modules' order: [{ key, module, levels: [{ key, permissions: [KEY] }] }] */
const AREAS = MODULES.flatMap(m => (m.areas || []).map(area => ({
  key: area.key,
  module: m.key,
  levels: area.levels.map(level => ({
    key: level,
    permissions: Object.keys(PERMISSIONS).filter(key => PERMISSIONS[key].level === `${area.key}.${level}`)
  }))
})));
const areaOf = new Map(AREAS.map(area => [area.key, area]));

/** The single ticks, in the modules' order */
const ALONE = Object.keys(PERMISSIONS).filter(key => PERMISSIONS[key].alone);

/** The permissions of a level and of the levels before it in its area */
const permissionsUpTo = (areaKey, levelKey) => {
  const area = areaOf.get(areaKey);
  const upTo = area ? area.levels.findIndex(level => level.key === levelKey) : -1;
  return upTo < 0 ? [] : area.levels.slice(0, upTo + 1).flatMap(level => level.permissions);
};

/** Whether a starter role holds a permission (whatever is switched on) */
const starterHolds = (role, key) => {
  const starter = STARTER_ROLES[role];
  const permission = PERMISSIONS[key];
  if (!starter || !permission) return false;
  if (permission.alone) return starter.also.includes(key);
  if (!permission.level) return false;
  const [area] = permission.level.split('.');
  return permissionsUpTo(area, starter.levels[area]).includes(key);
};

/**
 * The permissions a starter role gets from the modules that are on.
 * @param {string} role - a key of STARTER_ROLES
 * @param {(moduleKey: string) => boolean} [isOn] - defaults to a new install's switches
 */
const starterPermissions = (role, isOn = key => key === CORE || byKey.get(key).defaultOn === true) =>
  Object.keys(PERMISSIONS).filter(key => starterHolds(role, key) && isOn(PERMISSIONS[key].module));

// ---------- The API's paths ----------

const segmentsOf = path => path.split('?')[0].split('/').filter(Boolean);
const isParameter = segment => segment.startsWith(':');

const API_PATHS = MODULES.flatMap(m => (m.api || []).map((path) => {
  const segments = segmentsOf(path);
  return { module: m.key, path, segments, literals: segments.filter(s => !isParameter(s)).length };
// The longest first, and at the same length the one with more fixed words
})).sort((a, b) => b.segments.length - a.segments.length || b.literals - a.literals);

/**
 * The module that owns a path under /api, or null when no module declares it.
 * @param {string} path - as the API router sees it, e.g. "/lines/42/parameters/7"
 */
const ownerOfApiPath = (path) => {
  // (Express takes an address in capitals to the same route, so its letters are compared in small)
  const asked = segmentsOf(path.toLowerCase());
  const hit = API_PATHS.find(({ segments }) => segments.length <= asked.length
    && segments.every((segment, i) => isParameter(segment) || segment.toLowerCase() === asked[i]));
  return hit ? hit.module : null;
};

// ---------- Pages and menus ----------

/** Every page with its module, and each menu entry filled in from its page */
const PAGES = MODULES.flatMap(m => (m.pages || []).map(page => ({
  path: page.path,
  page: page.page,
  any: page.any || [],
  module: m.key,
  menu: (page.menu || []).map(entry => ({
    in: entry.in,
    section: entry.section || null,
    label: entry.label,
    to: entry.to || page.path,
    any: entry.any || page.any || [],
    order: entry.order || 0
  }))
})));

/** What Merlin and the Claude connector read only while a module is on: { collection: moduleKey } */
const COLLECTION_MODULES = {};
for (const m of SWITCHES) for (const collection of m.collections || []) COLLECTION_MODULES[collection] = m.key;

/** What the client is sent with the plant's settings (routes/plantSettings.js) */
const forClient = () => ({
  // What Plant Settings lists
  modules: offeredModules().map(({ key, name, description, defaultOn, requiresAI }) => ({
    key, name, description, defaultOn, requiresAI: !!requiresAI
  })),
  pages: PAGES,
  menus: MENUS,
  // The role form's rows and single ticks
  areas: AREAS,
  alone: ALONE
});

// ---------- Checked once, as the server starts ----------

const fail = message => { throw new Error(`modules: ${message}`); };

(function check() {
  if (byKey.size !== MODULES.length) fail('two modules share a key');
  if (!byKey.has(CORE)) fail('the core is not declared');
  const paths = new Map();
  for (const m of MODULES) {
    if (m.key !== CORE && typeof m.defaultOn !== 'boolean') fail(`${m.key} does not say whether it is on by default`);
    if (m.offered === false && m.defaultOn) fail(`${m.key} is not offered, so it cannot be on by default`);
    for (const path of m.api || []) {
      if (!path.startsWith('/')) fail(`${m.key}: the API path "${path}" does not start with /`);
      const shape = segmentsOf(path).map(s => (isParameter(s) ? ':' : s)).join('/');
      if (paths.has(shape)) fail(`the API path "${path}" is declared by ${paths.get(shape)} and by ${m.key}`);
      paths.set(shape, m.key);
    }
    for (const [key, permission] of Object.entries(m.permissions || {})) {
      if (key !== key.toUpperCase()) fail(`${m.key}: the permission ${key} is not in capitals`);
      for (const field of ['name', 'description', 'group']) if (!permission[field]) fail(`${m.key}: the permission ${key} has no ${field}`);
      // Each permission is set in exactly one place on the role form
      const places = [permission.level, permission.alone, permission.administratorOnly].filter(Boolean).length;
      if (places !== 1) fail(`${m.key}: the permission ${key} needs one of level, alone or administratorOnly`);
      if (permission.level) {
        const [area, level] = permission.level.split('.');
        const declared = (m.areas || []).find(one => one.key === area);
        if (!declared) fail(`${m.key}: the permission ${key} is in the area "${area}", which ${m.key} does not declare`);
        if (!declared.levels.includes(level)) fail(`${m.key}: the permission ${key} is in a level "${level}" that the area ${area} does not have`);
      }
    }
  }
  const areaKeys = new Set();
  for (const area of AREAS) {
    if (areaKeys.has(area.key)) fail(`the area ${area.key} is declared twice`);
    areaKeys.add(area.key);
    for (const level of area.levels) if (!level.permissions.length) fail(`the level ${area.key}.${level.key} holds no permission`);
  }
  for (const [role, starter] of Object.entries(STARTER_ROLES)) {
    for (const [area, level] of Object.entries(starter.levels || {})) {
      if (!areaOf.has(area)) fail(`the starter role ${role} names an unknown area ${area}`);
      else if (!areaOf.get(area).levels.some(one => one.key === level)) fail(`the starter role ${role} names an unknown level ${area}.${level}`);
    }
    const notAlone = (starter.also || []).filter(key => !PERMISSIONS[key]?.alone);
    if (notAlone.length) fail(`the starter role ${role} also holds what is not a single tick: ${notAlone.join(', ')}`);
  }
  const pagePaths = new Set();
  for (const page of PAGES) {
    if (pagePaths.has(page.path)) fail(`the page ${page.path} is declared twice`);
    pagePaths.add(page.path);
    if (!page.page) fail(`the page ${page.path} names no client page`);
    for (const entry of page.menu) {
      if (!MENUS[entry.in]) fail(`the page ${page.path} is listed in an unknown menu "${entry.in}"`);
      if (MENUS[entry.in].length && !MENUS[entry.in].includes(entry.section)) fail(`the page ${page.path} is listed in an unknown section "${entry.section}" of ${entry.in}`);
      if (!entry.label) fail(`a menu entry of the page ${page.path} has no label`);
    }
    const unknown = [...page.any, ...page.menu.flatMap(e => e.any)].filter(key => !PERMISSIONS[key]);
    if (unknown.length) fail(`the page ${page.path} asks for unknown permissions: ${[...new Set(unknown)].join(', ')}`);
  }
}());

module.exports = {
  CORE,
  MODULES,
  SWITCHES,
  SWITCH_KEYS,
  getModule,
  isOffered,
  offeredModules,
  PERMISSIONS,
  PERMISSION_GROUPS,
  STARTER_ROLES,
  AREAS,
  ALONE,
  permissionsUpTo,
  starterHolds,
  starterPermissions,
  API_PATHS,
  ownerOfApiPath,
  PAGES,
  MENUS,
  COLLECTION_MODULES,
  forClient
};
