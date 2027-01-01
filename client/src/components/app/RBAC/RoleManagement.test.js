// client/src/components/app/RBAC/RoleManagement.test.js
// The role page: a role can be copied (the form opens as a new role holding what the copied
// one holds, and keeps the kind of starting role it was made from), and a plant that has no
// role of a kind the app knows how to start is offered to add it. What a role holds is set
// as a level per area and single ticks (RoleLevels), with every permission behind a button.

import React from 'react';

import { createScreen, fakeServer } from '../../../testUtils/screen';
import { UNLOADED_SETTINGS } from '../context/PlantSettingsContext';
import RoleManagement from './RoleManagement';

const see = { _id: 'p1', key: 'VIEW_LINES', name: 'View Lines', category: 'lines', module: 'core' };
const cancel = { _id: 'p2', key: 'CANCEL_OWN_REPORTS', name: 'Change or Cancel Own Reports', category: 'issues', module: 'core' };
const resolve = { _id: 'p3', key: 'RESOLVE_ISSUES', name: 'Resolve Issues', category: 'issues', module: 'core' };
const firstPiece = { _id: 'p4', key: 'ACCEPT_FIRST_PIECE', name: 'Accept First Piece', category: 'issues', module: 'core' };
// The areas as the server sends them (server/modules): a level holds its own permissions
const registry = {
  ...UNLOADED_SETTINGS.registry,
  areas: [{ key: 'lines', module: 'core', levels: [
    { key: 'report', permissions: ['VIEW_LINES'] },
    { key: 'run', permissions: ['CANCEL_OWN_REPORTS'] },
    { key: 'fix', permissions: ['RESOLVE_ISSUES'] }
  ] }],
  alone: ['ACCEPT_FIRST_PIECE']
};
const operator = { _id: 'r1', key: 'operator', name: 'Operator', description: 'Runs a line', starter: 'operator', permissions: [see, cancel], isSystem: false };
// As a new install makes it: not marked as a system role, and holding the one permission that is all of them
const administrator = { _id: 'r0', key: 'administrator', name: 'Administrator', description: 'Everything', permissions: [{ _id: 'p0', key: 'SUPER_ADMIN', name: 'Super Admin', category: 'admin', module: 'core' }], isSystem: false };

let screen;

beforeEach(() => {
  screen = createScreen();
});

afterEach(() => screen.close());

async function show(starters, roles = [administrator, operator]) {
  const server = fakeServer({
    'GET /rbac/roles': { roles },
    'GET /rbac/permissions': { permissions: [see, cancel, resolve, firstPiece], newPermissions: [] },
    'PUT /rbac/roles/:id': request => ({ role: { _id: request.params.id, ...request.body } }),
    'GET /rbac/roles/starters': { starters },
    'POST /rbac/roles': request => ({ role: { _id: 'r9', ...request.body } }),
    'POST /rbac/roles/starters': { added: [{ _id: 'r5', key: 'technician', name: 'Maintenance Technician' }] }
  });
  screen.show(<RoleManagement onUpdate={() => {}} />, { plant: { registry } });
  await screen.settle();
  return server;
}
const every = [
  { key: 'operator', name: 'Operator', exists: true },
  { key: 'technician', name: 'Maintenance Technician', exists: true }
];

describe('the role page', () => {
  it('copies a role: a new role with what the copied one holds, and the kind it was made from', async () => {
    const server = await show(every);
    screen.click(screen.button('Copy Operator'));
    expect(document.getElementById('role-name').value).toBe('Operator (copy)');
    // The form opens on what the copy holds: its level in each area
    expect(document.getElementById('role-area-lines').value).toBe('run');
    screen.type(document.getElementById('role-name'), 'Packer');
    screen.click([...document.querySelectorAll('button[type=submit]')].find(button => button.textContent.trim() === 'Add Role'));
    await screen.settle();
    const sent = server.sent('POST', '/rbac/roles')[0].body;
    expect(sent).toMatchObject({ name: 'Packer', key: 'packer', description: 'Runs a line', permissions: ['p1', 'p2'], starter: 'operator' });
  });

  it('a level holds the levels before it: picking one sets exactly those permissions', async () => {
    const server = await show(every);
    screen.click(screen.button('Copy Operator'));
    screen.type(document.getElementById('role-area-lines'), 'fix');
    screen.type(document.getElementById('role-name'), 'Fixer');
    screen.click([...document.querySelectorAll('button[type=submit]')].find(button => button.textContent.trim() === 'Add Role'));
    await screen.settle();
    expect(server.sent('POST', '/rbac/roles')[0].body.permissions.sort()).toEqual(['p1', 'p2', 'p3']);
  });

  it('a role that matches no level shows Custom, keeps what it holds, and a single tick stands apart', async () => {
    const odd = { _id: 'r2', key: 'odd', name: 'Odd', description: 'Resolves without reporting', permissions: [resolve], isSystem: false };
    await show(every, [odd]);
    screen.click(screen.button('Edit role'));
    expect(document.getElementById('role-area-lines').value).toBe('custom');
    expect(screen.text()).toContain('Also');
    const tick = [...document.querySelectorAll('[data-testid="role-levels"] input[type=checkbox]')];
    expect(tick).toHaveLength(1);
    expect(tick[0].checked).toBe(false);
  });

  it('every permission is still there behind a button', async () => {
    await show(every);
    screen.click(screen.button('Copy Operator'));
    expect(screen.text()).not.toContain('Resolve Issues');
    screen.click(screen.button('Show every permission'));
    expect(screen.text()).toContain('Resolve Issues');
  });

  it('the Administrator is not copied', async () => {
    await show(every);
    expect(screen.button('Copy Administrator')).toBeUndefined();
  });

  it('offers to add the kinds of starting role the plant has none of, and says nothing when it has them all', async () => {
    const server = await show([every[0], { ...every[1], exists: false }]);
    expect(document.querySelector('[data-testid="missing-starters"]').textContent).toContain('This plant has no role of this kind yet: Maintenance Technician.');
    screen.click(screen.button('Add them'));
    await screen.settle();
    expect(server.sent('POST', '/rbac/roles/starters')).toHaveLength(1);
    screen.close();
    screen = createScreen();
    await show(every);
    expect(document.querySelector('[data-testid="missing-starters"]')).toBeNull();
  });
});
