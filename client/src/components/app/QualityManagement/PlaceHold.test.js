// client/src/components/app/QualityManagement/PlaceHold.test.js
// Placing a hold that comes from no issue, from the quality page.

import React from 'react';

import { createScreen, fakeServer, refuse } from '../../../testUtils/screen';
import PlaceHold from './PlaceHold';

let screen;
beforeEach(() => { screen = createScreen(); });
// The plant's units
const units = { 'GET /lists': { lists: [{ key: 'units', name: 'Units', entries: [{ key: 'pieces', name: 'pieces', isActive: true }, { key: 'pallets', name: 'pallets', isActive: true }] }] } };
afterEach(() => screen.close());

describe('placing a hold with no issue', () => {
  it('asks what, where it came from and where it is, and places it', async () => {
    const server = fakeServer({ ...units, 'POST /quality/holds': request => ({ _id: 'h1', standalone: true, description: request.body.title }) });
    let placed = 0;
    screen.show(<PlaceHold onPlaced={() => { placed += 1; }} />);
    screen.click(screen.button('Place a hold'));
    // (the plant's units arrive)
    await screen.settle();
    expect(screen.button('Place the hold').disabled).toBe(true);
    screen.type(screen.field('What is on hold, and why'), 'Flour lot 4471: possible foreign material');
    screen.type(screen.field('Where it came from'), 'supplier');
    screen.type(screen.field('How much is on hold (optional)'), '12');
    screen.type(screen.field('Counted in'), 'pallets');
    screen.type(screen.field('Where the product is'), 'Warehouse bay 3');
    screen.type(screen.field('Lot (optional)'), 'F-4471');
    // A second place, with how much is there
    screen.click(screen.button('Add another place'));
    screen.type(document.querySelector('#place-hold-where-1'), 'Dock 2');
    screen.type(document.querySelector('#place-hold-there-1'), '4');
    screen.click(screen.button('Place the hold'));
    await screen.settle();
    expect(server.sent('POST', '/quality/holds')[0].body).toEqual({
      title: 'Flour lot 4471: possible foreign material', source: 'supplier', holdTagNumber: '',
      quantity: { amount: 12, unit: 'pallets' },
      places: [{ where: 'Warehouse bay 3', lot: 'F-4471' }, { where: 'Dock 2', lot: '', amount: 4 }]
    });
    expect(placed).toBe(1);
    expect(screen.text()).toContain('The hold is placed');
    // The form closes again
    expect(screen.button('Place a hold')).toBeTruthy();
  });

  it('says why a hold was refused and keeps what was typed', async () => {
    fakeServer({ 'POST /quality/holds': refuse(403, 'FORBIDDEN', {}, 'Your role does not place holds') });
    screen.show(<PlaceHold onPlaced={() => {}} />);
    screen.click(screen.button('Place a hold'));
    screen.type(screen.field('What is on hold, and why'), 'Returned pallet');
    screen.type(screen.field('Where the product is'), 'Dock 1');
    screen.click(screen.button('Place the hold'));
    await screen.settle();
    expect(screen.text()).toContain('Your role does not place holds');
    expect(screen.field('Where the product is').value).toBe('Dock 1');
  });
});
