// client/src/components/app/PlantSettings/DisplayLinks.test.js
// Wall display links: made for a display account, shown once as an address with the token
// after the #, narrowed to an area, taken back.

import React from 'react';

import { createScreen, fakeServer } from '../../../testUtils/screen';
import DisplayLinks from './DisplayLinks';

const admin = { id: 'u9', permissions: ['MANAGE_DISPLAY_LINKS'] };
const accounts = [{ _id: 'a'.repeat(24), name: 'Packing wall' }];
const areas = [{ _id: 'b'.repeat(24), name: 'Packing' }];
const links = [
  { _id: 'k1', label: 'By the ovens', user: { _id: 'a'.repeat(24), name: 'Packing wall' }, lastUsedAt: null, revokedAt: null },
  { _id: 'k2', label: 'Old screen', user: { _id: 'a'.repeat(24), name: 'Packing wall' }, lastUsedAt: '2026-11-20T10:00:00.000Z', revokedAt: '2026-11-21T10:00:00.000Z' }
];

let screen;
beforeEach(() => { screen = createScreen(); });
afterEach(() => screen.close());

describe('wall display links', () => {
  it('are shown only to whoever manages them', async () => {
    const server = fakeServer({ 'GET /display-links': { links, accounts, areas } });
    screen.show(<DisplayLinks user={{ id: 'u1', permissions: ['MANAGE_PLANT_SETTINGS'] }} />);
    await screen.settle();
    expect(document.querySelector('[data-testid="display-links"]')).toBeNull();
    expect(server.sent('GET', '/display-links')).toHaveLength(0);
  });

  it('list each link with where it stands, and say what to do first where there is no display account', async () => {
    fakeServer({ 'GET /display-links': { links, accounts: [], areas } });
    screen.show(<DisplayLinks user={admin} />);
    await screen.settle();
    expect(document.querySelector('[data-link="k1"]').textContent).toContain('Packing wall: By the ovens');
    expect(document.querySelector('[data-link="k1"]').textContent).toContain('Works');
    expect(document.querySelector('[data-link="k1"]').textContent).toContain('Never used.');
    expect(document.querySelector('[data-link="k2"]').textContent).toContain('Taken back');
    expect(document.querySelector('[data-link="k2"] button')).toBeNull();
    expect(document.querySelector('[data-no-accounts]')).not.toBeNull();
    expect(screen.button('Make a link')).toBeFalsy();
  });

  it('make a link for an account and an area, shown once as the address for the screen', async () => {
    const server = fakeServer({ 'GET /display-links': { links: [], accounts, areas }, 'POST /display-links': { token: 'ssc_abc', record: {} } });
    screen.show(<DisplayLinks user={admin} />);
    await screen.settle();
    screen.click(screen.button('Make a link'));
    screen.type(document.querySelector('#link-account'), 'a'.repeat(24));
    screen.type(document.querySelector('#link-area'), 'b'.repeat(24));
    screen.type(document.querySelector('#link-label'), 'By the packing lines');
    screen.click(screen.button('Make the link'));
    await screen.settle();
    expect(server.sent('POST', '/display-links')[0].body).toEqual({ userId: 'a'.repeat(24), label: 'By the packing lines' });
    const made = document.querySelector('[data-testid="link-made"]');
    expect(made.textContent).toContain(`${window.location.origin}/display?area=${'b'.repeat(24)}#ssc_abc`);
    expect(made.textContent).toContain('it is not shown again');
  });
});
