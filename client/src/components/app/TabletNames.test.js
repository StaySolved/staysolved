// client/src/components/app/TabletNames.test.js
// On a registered shared tablet: names to tap (those who work where it stands first), and a
// tap fills in the badge number so the person types only their PIN.

import React from 'react';

import { createScreen, fakeServer, refuse } from '../../testUtils/screen';
import { keepTabletToken } from '../../utils/tablet';
import TabletNames from './TabletNames';

const people = [
  { name: 'Ana Ruiz', badgeNumber: '1042', here: true },
  { name: 'Ben Cole', badgeNumber: '1043', here: false }
];

let screen;
beforeEach(() => { screen = createScreen(); });
afterEach(() => { keepTabletToken(''); screen.close(); });
const names = () => [...document.querySelectorAll('[data-testid="tablet-names"] button')].map(button => button.textContent);

describe('the names on a shared tablet', () => {
  it('show nothing, and ask nothing, on a browser that is not a registered tablet', async () => {
    const server = fakeServer({});
    screen.show(<TabletNames onPick={() => {}} />);
    await screen.settle();
    expect(document.querySelector('[data-testid="tablet-names"]')).toBeNull();
    expect(server.sent('GET', '/tablets/people')).toHaveLength(0);
  });

  it('list those who work here first, everyone on a tap, and hand on the name tapped', async () => {
    keepTabletToken('sst_abc');
    const server = fakeServer({ 'GET /tablets/people': { tablet: { name: 'Packing tablet', place: { name: 'Packer 1' } }, people } });
    const picked = [];
    screen.show(<TabletNames onPick={person => picked.push(person)} />);
    await screen.settle();
    expect(server.sent('GET', '/tablets/people')[0].headers['X-Tablet-Token']).toBe('sst_abc');
    expect(screen.text()).toContain('Packing tablet: tap your name');
    expect(names()).toEqual(['Ana Ruiz', 'Show everyone']);
    screen.click(screen.button('Show everyone'));
    expect(names()).toEqual(['Ana Ruiz', 'Ben Cole']);
    screen.click(screen.button('Ben Cole'));
    expect(picked).toEqual([people[1]]);
    expect(document.querySelector('[data-picked]').textContent).toBe('Ben Cole, type your PIN and sign in.');
  });

  it('go back to the usual sign-in where the registration was taken back', async () => {
    keepTabletToken('sst_gone');
    fakeServer({ 'GET /tablets/people': refuse(401, 'UNAUTHORIZED') });
    screen.show(<TabletNames onPick={() => {}} />);
    await screen.settle();
    expect(document.querySelector('[data-testid="tablet-names"]')).toBeNull();
  });
});
