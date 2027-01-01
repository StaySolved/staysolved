// services/roleService.js
// The roles a plant starts with. The app knows five kinds of role (modules/starterRoles.js):
// plant manager, shift supervisor, maintenance technician, quality technician, operator.
// Each permission names the starter roles that get it. A new install is given one role of
// each kind, beside the Administrator, so the first people added have a role that fits.
// They are the plant's own from then on: it renames them, changes what they hold, copies
// one, or removes one.

const Role = require('../models/Role');
const Permission = require('../models/Permission');
const { CORE, STARTER_ROLES, starterPermissions } = require('../modules');
const PlantSettings = require('../models/PlantSettings');

/**
 * Whether the plant has a module switched on, as starterPermissions asks it. It is the
 * administrator's choice that counts, not whether Merlin has an AI to ask today: a role keeps
 * what it holds of a module that cannot answer yet, and it counts once the module can.
 */
async function switchedOn() {
  const { modules } = await PlantSettings.getSettings();
  return key => key === CORE || modules[key] === true;
}

/**
 * The kinds of starter role the plant has no role for. A kind is there when a role was made
 * from it, or when a role already has its key or its name (two roles cannot share either).
 */
async function missingKinds(session = null) {
  const kinds = Object.keys(STARTER_ROLES);
  const have = await Role.find({ $or: [
    { starter: { $in: kinds } },
    { key: { $in: kinds } },
    { name: { $in: kinds.map(key => STARTER_ROLES[key].name) } }
  ] }).select('starter key name').session(session).lean();
  const there = key => have.some(role => role.starter === key || role.key === key || role.name === STARTER_ROLES[key].name);
  return kinds.filter(key => !there(key));
}

/** The kinds of starter role, each with whether the plant has a role of that kind */
async function starters() {
  const missing = new Set(await missingKinds());
  return Object.entries(STARTER_ROLES).map(([key, role]) => ({ key, name: role.name, description: role.description, exists: !missing.has(key) }));
}

/**
 * Add a role for each kind of starter role the plant has none of.
 * @param {object} [options]
 * @param {import('mongoose').ClientSession} [options.session] - a new install's set-up
 *   runs in one transaction; its modules are as the app ships them
 * @returns {Promise<object[]>} the roles that were added
 */
async function addStarterRoles({ session = null } = {}) {
  const missing = await missingKinds(session);
  if (!missing.length) return [];
  const isOn = session ? undefined : await switchedOn();
  const added = [];
  for (const key of missing) {
    const keys = starterPermissions(key, isOn);
    const permissions = (await Permission.find({ key: { $in: keys } }).select('_id').session(session).lean()).map(permission => permission._id);
    const [role] = await Role.create([{
      key,
      name: STARTER_ROLES[key].name,
      description: STARTER_ROLES[key].description,
      starter: key,
      permissions,
      startPage: STARTER_ROLES[key].startPage || '',
      isSystem: false
    }], { session });
    added.push(role);
  }
  // Each new one reports to the role above it, where the plant has that role
  for (const role of added) {
    const above = STARTER_ROLES[role.starter].above;
    const to = above && await Role.findOne({ $or: [{ starter: above }, { key: above }], deletedAt: null }).select('_id').session(session).lean();
    if (to) await Role.updateOne({ _id: role._id }, { $set: { reportsTo: to._id } }).session(session);
  }
  return added;
}

module.exports = { starters, addStarterRoles };
