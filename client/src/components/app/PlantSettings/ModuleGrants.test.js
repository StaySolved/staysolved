// client/src/components/app/PlantSettings/ModuleGrants.test.js
// "Who uses it?", the window that follows switching a module on: what it ticks to begin
// with, what it sends, and that nothing goes out without a signature.

import React from 'react';

import { createScreen, fakeServer } from '../../../testUtils/screen';
import ModuleGrants from './ModuleGrants';

const permissions = [
  { _id: 'p1', key: 'VIEW_KAIZEN', name: 'View Kaizen', description: 'See improvement ideas' },
  { _id: 'p2', key: 'CREATE_KAIZEN', name: 'Create Kaizen', description: 'Submit an idea' },
  { _id: 'p3', key: 'MANAGE_KAIZEN', name: 'Manage Kaizen', description: 'Review ideas' }
];
const roles = [
  { _id: 'r0', name: 'Administrator', starter: null, administrator: true, own: true, holds: [], suggested: [] },
  { _id: 'r1', name: 'Operator', starter: 'operator', administrator: false, own: false, holds: [], suggested: ['p1', 'p2'] },
  { _id: 'r2', name: 'Line leads', starter: null, administrator: false, own: false, holds: ['p1'], suggested: [] }
];
const grants = { module: { key: 'kaizen', name: 'Kaizen' }, permissions, roles };

let screen;
let server;
let closed;

beforeEach(() => {
  screen = createScreen();
  closed = 0;
});

afterEach(() => screen.close());

async function show(data = grants) {
  server = fakeServer({
    'GET /rbac/modules/kaizen/grants': data,
    'PUT /rbac/modules/kaizen/grants': { changed: 1, ...data }
  });
  screen.show(<ModuleGrants moduleKey="kaizen" onClose={() => { closed += 1; }} />);
  await screen.settle();
}

/** The tick box of a permission under a role's name */
const box = (role, permission) => {
  const group = [...document.querySelectorAll('fieldset')].find(f => f.querySelector('legend').textContent === role);
  return [...group.querySelectorAll('label')].find(l => l.textContent.includes(permission)).querySelector('input');
};

describe('who uses a module', () => {
  it('ticks what a role holds and what its kind of role usually gets, and leaves the administrator out', async () => {
    await show();
    expect(screen.text()).toContain('Who uses Kaizen?');
    expect(screen.text()).not.toContain('Administrator');
    expect([box('Operator', 'View Kaizen').checked, box('Operator', 'Create Kaizen').checked, box('Operator', 'Manage Kaizen').checked])
      .toEqual([true, true, false]);
    // A role made by hand: only what it holds already
    expect([box('Line leads', 'View Kaizen').checked, box('Line leads', 'Create Kaizen').checked]).toEqual([true, false]);
  });

  it('sends only the roles that change, signed', async () => {
    await show();
    screen.click(screen.button('Give these out'));
    // Nothing goes out before the person signs
    expect(server.sent('PUT', '/rbac/modules/kaizen/grants')).toHaveLength(0);
    screen.type(screen.field('Password'), 'my-password');
    screen.click(screen.button('Confirm'));
    await screen.settle();

    const [sent] = server.sent('PUT', '/rbac/modules/kaizen/grants');
    expect(sent.body.grants).toEqual([{ role: 'r1', permissions: ['p1', 'p2'] }]);
    expect(sent.body.signature_password).toBe('my-password');
    expect(closed).toBe(1);
  });

  it('"Not now" changes nothing', async () => {
    await show();
    screen.click(screen.button('Not now'));
    expect(server.sent('PUT', '/rbac/modules/kaizen/grants')).toHaveLength(0);
    expect(closed).toBe(1);
  });

  it('says where to add roles when the plant has none but the administrator\'s', async () => {
    await show({ ...grants, roles: [roles[0]] });
    expect(screen.text()).toContain('There are no roles besides the administrator\'s yet.');
    expect(screen.button('Give these out').disabled).toBe(true);
  });
});
