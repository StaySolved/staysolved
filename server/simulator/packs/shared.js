// server/simulator/packs/shared.js
// What every plant pack has in common: the six roles (the engine and the demo's sign-in
// buttons look people up by these keys), and the everyday help request and long-term
// action reasons. What each role may do is not written here: every permission names the
// starter roles that get it (server/modules/), and a demo role is a starter role.

const { CORE, STARTER_ROLES, starterPermissions, getModule } = require('../../modules');

const ADMIN = { name: 'Administrator', description: 'Runs the app for the plant' };

/**
 * The administrator and the five starter roles in their usual order, with the plant's own
 * names where it has them and the permissions of the modules a new plant has on.
 * @param {Object} [names] - { roleKey: { name, description } } for the roles a plant names differently
 * @param {Object} [modules] - the pack's own module switches: a module it switches on gives
 *   the starter roles its permissions too, as switching it on in the app asks
 */
const roles = (names = {}, modules = {}) => {
  const isOn = key => key === CORE || (key in modules ? modules[key] === true : getModule(key)?.defaultOn === true);
  return [
    { key: 'admin', ...ADMIN, ...names.admin, permissions: ['SUPER_ADMIN'] },
    // (a starter's levels are how its permissions are chosen, not part of the role)
    ...Object.entries(STARTER_ROLES).map(([key, { levels, also, ...role }]) => ({
      key, ...role, ...names[key], starter: key, permissions: starterPermissions(key, isOn)
    }))
  ];
};

const longTermReasons = [
  { key: 'waiting_parts', label: 'Waiting for parts' },
  { key: 'needs_project', label: 'Needs a project or capital' }
];

module.exports = { roles, longTermReasons };
