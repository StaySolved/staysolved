// client/src/components/app/DisplaySignIn.test.js
// Where a wall display's link lands: it signs in with the token after the #, and says so
// when the link does not work.

import React from 'react';

import { createScreen, fakeServer, refuse } from '../../testUtils/screen';
import DisplaySignIn, { wallAddress } from './DisplaySignIn';

let screen;
beforeEach(() => { screen = createScreen(); });
afterEach(() => { window.location.hash = ''; screen.close(); });

describe('a wall display\'s link', () => {
  it('opens the wall display, on the link\'s area where it names one', () => {
    expect(wallAddress('')).toBe('/dashboard?display=wall');
    expect(wallAddress('b'.repeat(24))).toBe(`/dashboard?display=wall&area=${'b'.repeat(24)}`);
    // (anything that is not an id is left out)
    expect(wallAddress('x&display=none')).toBe('/dashboard?display=wall');
  });

  it('says so when the link carries no token, and asks the server nothing', async () => {
    const server = fakeServer({});
    screen.show(<DisplaySignIn />);
    await screen.settle();
    expect(document.querySelector('h1').textContent).toBe('This display link does not work');
    expect(server.sent('POST', '/auth/display')).toHaveLength(0);
  });

  it('signs in with the token after the #, and says so when it is refused', async () => {
    const server = fakeServer({ 'POST /auth/display': refuse(401, 'UNAUTHORIZED') });
    window.location.hash = '#ssc_gone';
    screen.show(<DisplaySignIn />);
    await screen.settle();
    expect(server.sent('POST', '/auth/display')[0].body).toEqual({ token: 'ssc_gone' });
    expect(screen.text()).toContain('Ask whoever set up the display for a new link.');
  });
});
