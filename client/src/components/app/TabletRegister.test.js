// client/src/components/app/TabletRegister.test.js
// Where a shared tablet's link lands: a whole link keeps the token in this browser; any
// other says it registers nothing.

import React from 'react';

import { createScreen, fakeServer } from '../../testUtils/screen';
import { keepTabletToken, tabletToken } from '../../utils/tablet';
import TabletRegister from './TabletRegister';

let screen;
beforeEach(() => { screen = createScreen(); fakeServer({}); });
afterEach(() => { keepTabletToken(''); window.location.hash = ''; screen.close(); });

describe('a shared tablet\'s link', () => {
  it('registers this browser and leaves the address bar', async () => {
    window.location.hash = `#sst_${'a'.repeat(64)}`;
    screen.show(<TabletRegister />);
    await screen.settle();
    expect(tabletToken()).toBe(`sst_${'a'.repeat(64)}`);
    expect(window.location.hash).toBe('');
    expect(document.querySelector('h1').textContent).toBe('This tablet is registered');
  });

  it('registers nothing with a link that is cut short', async () => {
    window.location.hash = '#sst_abc';
    screen.show(<TabletRegister />);
    await screen.settle();
    expect(tabletToken()).toBe('');
    expect(document.querySelector('h1').textContent).toBe('This link does not register a tablet');
  });
});
