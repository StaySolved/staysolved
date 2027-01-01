// client/src/utils/userShape.test.js
// The signed-in person as the client holds them. A field the server sends that is not
// carried here never reaches the app (a role's start page, a person's areas and their
// notice choices were each lost this way once).

import { processUserObject } from './userShape';

const fromServer = {
  id: 'u2', name: 'Sam Patel', email: 'sam@plant.example', language: 'es', isVerified: true, isActive: true,
  primaryRole: { id: 'r1', name: 'Maintenance Technician', key: 'technician', startPage: '/checks' },
  additionalRoles: [{ _id: 'r2', name: 'First Aider', key: 'first_aider' }],
  permissions: ['VIEW_CHECKS', 'DO_CHECKS'],
  badgeNumber: '1042', isDisplayAccount: false, tourSeen: true, twoFactorEnabled: true,
  areas: ['a1', 'a2'], tell: { app: true, email: false }
};

describe('the signed-in person as the client holds them', () => {
  it('is nobody when the server sends nobody', () => {
    expect(processUserObject(null)).toBeNull();
  });

  it('keeps who they are, their role by name, and what they may do', () => {
    const user = processUserObject(fromServer);
    expect(user).toMatchObject({
      id: 'u2', name: 'Sam Patel', email: 'sam@plant.example', language: 'es',
      primaryRole: 'Maintenance Technician', role: 'Maintenance Technician', roleStatus: 'assigned',
      additionalRoles: [{ id: 'r2', name: 'First Aider', key: 'first_aider' }],
      permissions: ['VIEW_CHECKS', 'DO_CHECKS'], badgeNumber: '1042', tourSeen: true, twoFactorEnabled: true
    });
  });

  it('carries where their role lands, the areas they work in, and how they are told', () => {
    const user = processUserObject(fromServer);
    expect(user.startPage).toBe('/checks');
    expect(user.areas).toEqual(['a1', 'a2']);
    expect(user.tell).toEqual({ app: true, email: false });
  });

  it('has the usual place, no areas and every notice on where the server says nothing of them', () => {
    const user = processUserObject({ id: 'u9', name: 'New Person', primaryRole: 'No Role' });
    expect(user).toMatchObject({ startPage: '', areas: [], tell: { app: true, email: true }, roleStatus: 'unassigned', permissions: [] });
  });
});
