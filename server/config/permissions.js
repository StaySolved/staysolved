// config/permissions.js
// The permission list, as the rest of the server reads it. The permissions themselves are
// declared by the module each belongs to (modules/<key>.js); nothing is listed here.

const { PERMISSIONS } = require('../modules');

/** { KEY: { name, description, category, module } }: category is the group the role form lists it under */
const SYSTEM_PERMISSIONS = Object.fromEntries(Object.entries(PERMISSIONS).map(([key, p]) => [
  key, { name: p.name, description: p.description, category: p.group, module: p.module }
]));

/**
 * Whether a list of permission keys allows something. An administrator (SUPER_ADMIN)
 * passes every check, here as in middleware/auth.js; hand-written list.includes('X')
 * checks forgot that and refused administrators.
 */
const holdsPermission = (permissionKeys, key) => Array.isArray(permissionKeys)
  && (permissionKeys.includes('SUPER_ADMIN') || permissionKeys.includes(key));

module.exports = {
  holdsPermission,
  SYSTEM_PERMISSIONS
};
