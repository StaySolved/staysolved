// client/src/components/app/Navbar.test.js
// The menus list what each module declares (server/modules/), to the people who may open
// it, while the module is on. Nothing in the menu's own code says who sees what.

import React from 'react';

import { plantWith } from '../../testUtils/declared';
import { createScreen, fakeServer } from '../../testUtils/screen';
import Navbar from './Navbar';

const person = (name, ...permissions) => ({ id: 'u1', name, permissions });
const NEW_INSTALL = { changeovers: true, quality: true, pm: true, parameters: true, merlin: false };

let screen;

beforeEach(() => {
  screen = createScreen();
  fakeServer({ 'GET /lines/my-reports': { reports: [], unseen: 2, days: 7 } });
});

afterEach(() => screen.close());

async function show(user, modules = NEW_INSTALL) {
  screen.show(<Navbar user={user} logout={() => {}} />, { route: '/dashboard', plant: plantWith(modules) });
  await screen.settle();
}

/** Open one of the bar's menus and read what it lists */
const open = (name) => {
  screen.click(screen.button(name));
  return screen.text();
};

describe('the menu', () => {
  it('shows an operator the board and their own reports, and no menu they have nothing in', async () => {
    await show(person('Jo Carter', 'VIEW_DASHBOARD', 'VIEW_LINES'));
    expect(screen.button('Manage')).toBeFalsy();
    expect(screen.button('Setup')).toBeFalsy();

    const operations = open('Operations');
    expect(operations).toContain('Wall display');
    expect(operations).not.toContain('PM Overview');

    // What is new on their reports is counted beside the entry
    expect(open('Jo')).toContain('My reports (2 new)');
  });

  it('lists a module\'s pages only while the module is on', async () => {
    const lead = person('Dan Brooks', 'VIEW_DASHBOARD', 'VIEW_CHECKS', 'VIEW_KAIZEN', 'CREATE_KAIZEN');
    await show(lead);
    expect(open('Operations')).not.toContain('Submit Idea');
    screen.close();

    screen = createScreen();
    await show(lead, { ...NEW_INSTALL, kaizen: true });
    const operations = open('Operations');
    expect(operations).toContain('Submit Idea');
    expect(operations).toContain('PM Overview');
  });

  it('names the plant\'s own words where an entry uses them', async () => {
    await show(person('Maria Lopez', 'SUPER_ADMIN'));
    expect(open('Setup')).toContain('Lines | Tooling | Products');
  });
});
