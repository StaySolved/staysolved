// client/src/components/app/AssetManagement/shared/ProductLimits.test.js
// A product's own limits: shown, added to, saved by themselves.

import React from 'react';

import { createScreen, fakeServer, refuse } from '../../../../testUtils/screen';
import ProductLimits from './ProductLimits';

const bar = { _id: 'p1', productName: 'Nut Bar', limits: [{ key: 'weight', name: 'Weight', unit: 'g', min: 48, max: 52 }] };

let screen;
beforeEach(() => { screen = createScreen(); });
afterEach(() => screen.close());

describe('a product\'s limits', () => {
  it('shows what it has, takes another, and saves them all', async () => {
    const server = fakeServer({ 'PUT /products/:id/limits': request => ({ limits: request.body.limits }) });
    let saved = 0;
    screen.show(<ProductLimits product={bar} onSaved={() => { saved += 1; }} />);
    await screen.settle();
    const rows = () => [...document.querySelectorAll('[data-limit]')];
    expect(rows()).toHaveLength(1);
    // A limit that exists keeps its name (checks follow it by that)
    expect(rows()[0].querySelector('input[aria-label="What is measured"]').disabled).toBe(true);
    screen.type(rows()[0].querySelector('input[aria-label="Warn above"]'), '51');
    screen.click(screen.button('Add a limit'));
    screen.type(rows()[1].querySelector('input[aria-label="What is measured"]'), 'Length');
    screen.type(rows()[1].querySelector('input[aria-label="Highest allowed"]'), '120');
    screen.click(screen.button('Save the limits'));
    await screen.settle();
    const [{ body }] = server.sent('PUT', '/products/p1/limits');
    expect(body.limits).toEqual([
      expect.objectContaining({ key: 'weight', name: 'Weight', min: 48, max: 52, warnMax: '51' }),
      expect.objectContaining({ name: 'Length', max: '120' })
    ]);
    expect(screen.text()).toContain('The limits are saved');
    expect(saved).toBe(1);
  });

  it('says why they were not saved', async () => {
    fakeServer({ 'PUT /products/:id/limits': refuse(400, 'VALIDATION_ERROR', {}, 'Weight: the lowest allowed is above the highest') });
    screen.show(<ProductLimits product={bar} />);
    await screen.settle();
    screen.click(screen.button('Save the limits'));
    await screen.settle();
    expect(screen.text()).toContain('Weight: the lowest allowed is above the highest');
  });
});
