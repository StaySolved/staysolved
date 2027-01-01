// server/services/reachService.js
// Nobody reaches past what they hold. A person may give a role, change a role, act on
// another person's account (their roles, password, two-factor, display flag, removal) or
// make a token that acts as them, only where everything involved is covered by their own
// permissions. Without this, someone who may manage people could give an account the
// Administrator's role, reset the Administrator's password, or make a token that reads the
// plant as the Administrator. The Administrator (SUPER_ADMIN) holds everything, so is never
// refused here.

const User = require('../models/User');
const Role = require('../models/Role');
const Permission = require('../models/Permission');
const { APIError } = require('../utils/APIError');

const CODE = 'BEYOND_YOUR_PERMISSIONS';

const refuse = message => new APIError(message, 403, CODE);

/** The keys the acting person lacks among these */
function missing(req, keys) {
  const mine = req.user?.permissions || [];
  if (mine.includes('SUPER_ADMIN')) return [];
  return [...new Set(keys.map(key => String(key).toUpperCase()))].filter(key => !mine.includes(key));
}

/** The permission keys a person holds through all their roles */
async function keysOfPerson(userId) {
  const user = await User.findById(userId).withPermissions();
  return user ? User._extractPermissions(user) : [];
}

/** The permission keys a role holds */
async function keysOfRole(roleId) {
  const role = await Role.findById(roleId).populate('permissions', 'key deletedAt').lean();
  return (role?.permissions || []).filter(perm => perm && !perm.deletedAt).map(perm => perm.key);
}

/** The keys of these permission ids */
async function keysOfPermissionIds(ids = []) {
  const perms = await Permission.find({ _id: { $in: ids } }).select('key').lean();
  return perms.map(perm => perm.key);
}

/** Refuses acting on a person who holds a permission the acting person does not */
async function refuseBeyondPerson(req, userId) {
  if (!userId || !missing(req, ['SUPER_ADMIN']).length) return;
  if (missing(req, await keysOfPerson(userId)).length) {
    throw refuse('This person holds permissions you do not hold, so only someone who holds them can do this.');
  }
}

/** Refuses giving, changing or removing a role that holds a permission the acting person does not */
async function refuseBeyondRole(req, roleId) {
  if (!roleId || !missing(req, ['SUPER_ADMIN']).length) return;
  if (missing(req, await keysOfRole(roleId)).length) {
    throw refuse('This role holds permissions you do not hold, so only someone who holds them can give or change it.');
  }
}

/** Refuses putting into a role a permission the acting person does not hold */
async function refuseBeyondPermissions(req, permissionIds) {
  if (!missing(req, ['SUPER_ADMIN']).length) return;
  if (missing(req, await keysOfPermissionIds(permissionIds)).length) {
    throw refuse('A role can be given only permissions you hold yourself.');
  }
}

/** The ids of the roles that hold a permission the acting person does not (none for the Administrator) */
async function rolesBeyond(req) {
  if (!missing(req, ['SUPER_ADMIN']).length) return new Set();
  const roles = await Role.find({}).populate('permissions', 'key deletedAt').select('permissions').lean();
  return new Set(roles
    .filter(role => missing(req, (role.permissions || []).filter(perm => perm && !perm.deletedAt).map(perm => perm.key)).length)
    .map(role => String(role._id)));
}

module.exports = { CODE, rolesBeyond, refuseBeyondPerson, refuseBeyondRole, refuseBeyondPermissions, keysOfPerson };
