// client/src/components/app/PlantSettings/Tablets.test.js
// Shared tablets: registered with a name and where it stands, its link shown once, this
// device registered in place, taken back.

import React from 'react';

import { createScreen, fakeServer } from '../../../testUtils/screen';
import { keepTabletToken, tabletToken } from '../../../utils/tablet';
import Tablets from './Tablets';

const admin = { id: 'u9', permissions: ['MANAGE_TABLETS'] };
const places = [{ _id: 'b'.repeat(24), name: 'Packer 1', role: 'line' }];
const tablets = [
  { _id: 't1', name: 'Packing tablet', place: { _id: 'b'.repeat(24), name: 'Packer 1' }, lastSeenAt: null, revokedAt: null },
  { _id: 't2', name: 'Old tablet', place: null, lastSeenAt: '2026-11-20T10:00:00.000Z', revokedAt: '2026-11-21T10:00:00.000Z' }
];

let screen;
beforeEach(() => { screen = createScreen(); });
afterEach(() => { keepTabletToken(''); screen.close(); });

describe('shared tablets', () => {
  it('are shown only to whoever manages them', async () => {
    const server = fakeServer({ 'GET /tablets': { tablets, places } });
    screen.show(<Tablets user={{ id: 'u1', permissions: ['MANAGE_PLANT_SETTINGS'] }} />);
    await screen.settle();
    expect(document.querySelector('[data-testid="tablets"]')).toBeNull();
    expect(server.sent('GET', '/tablets')).toHaveLength(0);
  });

  it('list each tablet with where it stands', async () => {
    fakeServer({ 'GET /tablets': { tablets, places } });
    screen.show(<Tablets user={admin} />);
    await screen.settle();
    expect(document.querySelector('[data-tablet="t1"]').textContent).toContain('Packing tablet: Packer 1');
    expect(document.querySelector('[data-tablet="t1"]').textContent).toContain('Has not shown its sign-in page yet.');
    expect(document.querySelector('[data-tablet="t2"]').textContent).toContain('Taken back');
    expect(document.querySelector('[data-tablet="t2"] button')).toBeNull();
  });

  it('register a tablet, show its link once, and can make this device the tablet', async () => {
    const server = fakeServer({ 'GET /tablets': { tablets: [], places }, 'POST /tablets': { token: 'sst_new', record: {} } });
    screen.show(<Tablets user={admin} />);
    await screen.settle();
    screen.click(screen.button('Register a tablet'));
    screen.type(document.querySelector('#tablet-name'), 'Line tablet');
    screen.type(document.querySelector('#tablet-place'), 'b'.repeat(24));
    screen.click(screen.button('Register the tablet'));
    await screen.settle();
    expect(server.sent('POST', '/tablets')[0].body).toEqual({ name: 'Line tablet', place: 'b'.repeat(24) });
    expect(document.querySelector('[data-testid="tablet-made"]').textContent).toContain(`${window.location.origin}/tablet#sst_new`);
    expect(tabletToken()).toBe('');
    screen.click(screen.button('This device is the tablet'));
    expect(tabletToken()).toBe('sst_new');
    expect(document.querySelector('[data-this-device]')).not.toBeNull();
  });
});
