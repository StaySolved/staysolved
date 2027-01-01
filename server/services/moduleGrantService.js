// services/moduleGrantService.js
// Who uses a module. A module that is switched on is held by nobody but an administrator
// until its permissions are given out. This says, for each of the plant's roles, which of a
// module's permissions it holds and which the starter role it was made from would get
// (modules/<key>.js names them), and gives them out to several roles in one go.

const Role = require('../models/Role');
const Permission = require('../models/Permission');
const { PERMISSIONS, getModule, starterHolds } = require('../modules');
const { APIError } = require('../utils/APIError');

const sameId = (a, b) => String(a) === String(b);

/** The module's permissions as the database holds them, in the order the module declares them */
async function permissionsOf(moduleKey) {
  const keys = Object.keys(PERMISSIONS).filter(key => PERMISSIONS[key].module === moduleKey);
  const saved = await Permission.find({ key: { $in: keys } }).select('key name description').lean();
  return keys.map(key => saved.find(p => p.key === key)).filter(Boolean);
}

/**
 * A module's permissions and, for each role, what it holds of them and what is suggested.
 * @param {string} moduleKey
 * @param {object} [options]
 * @param {string[]} [options.ownRoleIds] - the asking person's roles: nobody changes a role they hold
 */
async function grantsFor(moduleKey, { ownRoleIds = [] } = {}) {
  const module = getModule(moduleKey);
  if (!module) throw APIError.notFound('Module not found');
  const permissions = await permissionsOf(moduleKey);
  const admin = await Permission.findOne({ key: 'SUPER_ADMIN' }).select('_id').lean();
  const roles = await Role.find({}).select('name key starter permissions').sort({ name: 1 }).lean();

  return {
    module: { key: module.key, name: module.name },
    permissions: permissions.map(p => ({ _id: p._id, key: p.key, name: p.name, description: p.description })),
    roles: roles.map(role => ({
      _id: role._id,
      name: role.name,
      starter: role.starter || null,
      // Holds every permission already
      administrator: !!admin && role.permissions.some(id => sameId(id, admin._id)),
      own: ownRoleIds.some(id => sameId(id, role._id)),
      holds: permissions.filter(p => role.permissions.some(id => sameId(id, p._id))).map(p => p._id),
      // What the starter role it was made from gets from this module
      suggested: permissions.filter(p => role.starter && starterHolds(role.starter, p.key)).map(p => p._id)
    }))
  };
}

/**
 * Give a module's permissions out. For each role named, what it holds of this module
 * becomes exactly what is listed; its other permissions are not touched, and a role that
 * is not named keeps what it has.
 * @param {string} moduleKey
 * @param {{role: string, permissions: string[]}[]} grants
 * @param {object} [options]
 * @param {string[]} [options.ownRoleIds]
 * @returns {Promise<{role: object, before: string[], after: string[]}[]>} the roles that changed
 */
async function giveOut(moduleKey, grants, { ownRoleIds = [] } = {}) {
  if (!getModule(moduleKey)) throw APIError.notFound('Module not found');
  const ofModule = (await permissionsOf(moduleKey)).map(p => String(p._id));
  const changed = [];

  for (const grant of grants) {
    const stray = grant.permissions.filter(id => !ofModule.includes(String(id)));
    if (stray.length) throw APIError.validation('A permission listed does not belong to this module');
    if (ownRoleIds.some(id => sameId(id, grant.role))) {
      throw APIError.forbidden('Separation of duties: you cannot modify a role that is assigned to you.');
    }
    const role = await Role.findById(grant.role);
    if (!role) throw APIError.validation('Role not found');

    const before = role.permissions.map(String);
    const wanted = grant.permissions.map(String);
    const after = [...before.filter(id => !ofModule.includes(id)), ...ofModule.filter(id => wanted.includes(id))];
    if (before.length === after.length && before.every(id => after.includes(id))) continue;

    role.permissions = after;
    await role.save();
    changed.push({ role, before, after });
  }
  return changed;
}

module.exports = { grantsFor, giveOut };
