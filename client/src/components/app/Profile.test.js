// client/src/components/app/Profile.test.js
// A person's own page: who they are and how they sign in. A person who signs in with a
// badge number and a PIN has no email, and the page is theirs too: it shows their badge
// number and says who resets a PIN. Nobody sets a work status here: who is absent is the
// supervisor's tick on the shift's report.

import React from 'react';

import { createScreen, fakeServer } from '../../testUtils/screen';
import Profile from './Profile';

const now = new Date().toISOString();
const withEmail = { _id: 'u1', name: 'Pam Lopez', email: 'pam@plant.test', createdAt: now, passwordChangedAt: now, permissions: [] };
const withBadge = { _id: 'u2', name: 'Jo Carter', badgeNumber: '1001', createdAt: now, permissions: [] };

let screen;
let server;

beforeEach(() => {
  screen = createScreen();
  server = fakeServer({ 'GET /users/me/merlin-memory': { profile: null } });
});

afterEach(() => screen.close());

async function show(user) {
  screen.show(<Profile user={user} setUser={() => {}} />);
  await screen.settle();
}

describe('the profile', () => {
  it('shows a person with an email their email, and lets them change their password', async () => {
    await show(withEmail);
    const said = screen.text();
    expect(said).toContain('Pam Lopez');
    expect(said).toContain('pam@plant.test');
    expect(screen.button('Change Password')).toBeDefined();
  });

  it('opens for a person who signs in with a badge number: their number, and who resets a PIN', async () => {
    await show(withBadge);
    const said = screen.text();
    expect(said).toContain('Jo Carter');
    expect(said).toContain('Badge or employee number');
    expect(said).toContain('1001');
    expect(said).toContain('An administrator resets your PIN.');
    expect(said).not.toContain('Unable to load');
    // No password to change, and no warning about its age
    expect(screen.button('Change Password')).toBeUndefined();
    expect(said).not.toMatch(/expired/i);
  });

  it('asks nobody for a work status', async () => {
    await show(withEmail);
    expect(screen.text()).not.toMatch(/Work Status|Take Break/);
    expect(server.sent('GET', '/users/me/availability')).toEqual([]);
  });
});
