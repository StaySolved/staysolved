// client/src/components/app/HeldStrip.test.js
// "Not sent" at the top of every page: only the signed-in person's own, sent by itself as
// the page opens once the server answers, a refused one with its reason, removed on a yes.

import React from 'react';

import { createScreen, fakeServer, refuse } from '../../testUtils/screen';
import { hold, heldBy } from '../../utils/outbox';
import HeldStrip from './HeldStrip';

const down = () => { throw new Error('Network Error'); };
const ben = { id: 'u1', name: 'Ben Ito', permissions: ['VIEW_LINES'] };
const report = (key, by) => hold({ key, by, kind: 'report', title: 'Line 1: Seal leak', form: true, method: 'post', url: '/lines/m1/issues', body: { description: 'Seal leak' } });

let screen;
beforeEach(() => { screen = createScreen(); });
afterEach(() => { window.localStorage.clear(); screen.close(); });

describe('not sent', () => {
  it('shows nothing where the person holds nothing (another person\'s held report is theirs)', async () => {
    report('k1', 'u2');
    const server = fakeServer({ 'POST /lines/:id/issues': down });
    screen.show(<HeldStrip user={ben} />);
    await screen.settle();
    expect(document.querySelector('[data-testid="held"]')).toBeNull();
    expect(server.sent('POST', '/lines/m1/issues')).toHaveLength(0);
  });

  it('says plainly what is not sent while the server cannot be reached', async () => {
    report('k1', 'u1');
    fakeServer({ 'POST /lines/:id/issues': down });
    screen.show(<HeldStrip user={ben} />);
    await screen.settle();
    expect(document.querySelector('[data-testid="held"]').textContent).toContain('1 not sent.');
    expect(document.querySelector('[data-held="k1"]').textContent).toContain('Line 1: Seal leak');
  });

  it('is sent by itself once the server answers, and goes', async () => {
    report('k1', 'u1');
    const server = fakeServer({ 'POST /lines/:id/issues': { _id: 'i9' } });
    screen.show(<HeldStrip user={ben} />);
    await screen.settle();
    await screen.settle();
    expect(server.sent('POST', '/lines/m1/issues')).toHaveLength(1);
    expect(document.querySelector('[data-testid="held"]')).toBeNull();
    expect(heldBy('u1')).toEqual([]);
  });

  it('keeps one the server refused, with its reason, until the person removes it', async () => {
    report('k1', 'u1');
    fakeServer({ 'POST /lines/:id/issues': refuse(409, 'CONFLICT', {}, 'Line 1 is retired') });
    screen.show(<HeldStrip user={ben} />);
    await screen.settle();
    await screen.settle();
    expect(document.querySelector('[data-held="k1"]').textContent).toContain('The server refused it: Line 1 is retired');
    screen.click(document.querySelector('[data-held="k1"] button'));
    await screen.settle();
    screen.click([...document.querySelectorAll('[role="dialog"] button')].find(button => button.textContent.trim() === 'Remove'));
    await screen.settle();
    expect(heldBy('u1')).toEqual([]);
    expect(document.querySelector('[data-testid="held"]')).toBeNull();
  });
});
