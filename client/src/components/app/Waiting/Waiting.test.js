// client/src/components/app/Waiting/Waiting.test.js
// "Waiting for me": each part with what is in it and where it is worked; nothing where
// nothing waits; a part the person's role does not have is not shown.

import React from 'react';

import { createScreen, fakeServer } from '../../../testUtils/screen';
import Waiting from './index';

let screen;
beforeEach(() => { screen = createScreen(); });
afterEach(() => screen.close());
const part = key => document.querySelector(`[data-testid="waiting-${key}"]`);

describe('waiting for me', () => {
  it('says so when nothing waits', async () => {
    fakeServer({ 'GET /waiting': { total: 0, calls: { asked: [], mine: [] }, actions: { mine: [], passedUp: [] }, checks: { due: [], open: [] }, notices: { unread: 0 } } });
    screen.show(<Waiting />);
    await screen.settle();
    expect(screen.text()).toContain('Nothing is waiting for you');
    expect(document.querySelector('[data-waiting]')).toBeNull();
  });

  it('lists each part with a count and a way to where it is worked', async () => {
    fakeServer({ 'GET /waiting': {
      total: 5,
      calls: { asked: [{ _id: 'i1', description: 'Sensor fault', line: { _id: 'l3', name: 'Line 3' }, urgent: true, createdAt: '2026-11-27T12:00:00.000Z', asksFor: 'Electrical' }], mine: [] },
      actions: { mine: [{ _id: 'a1', what: 'Fix the guard', overdue: true, due: { date: '2026-11-20' }, about: 'Line 3' }, { _id: 'a2', what: 'Order belts', overdue: false }], passedUp: [{ _id: 'a3', what: 'New scale needed' }] },
      checks: { due: [{ _id: 'p1', name: 'Technician round', place: 'Line 3', due: { key: 'd' } }], open: [] },
      notices: { unread: 2 }
    } });
    screen.show(<Waiting />);
    await screen.settle();
    expect(part('asked').textContent).toContain('1 call asks for you');
    expect(part('asked').textContent).toContain('Line 3: Sensor fault');
    expect(part('asked').textContent).toContain('Urgent');
    expect(part('asked').textContent).toContain('asks for Electrical');
    expect(part('asked').querySelector('a').getAttribute('href')).toBe('/dashboard');
    // (a part with nothing in it, and one the role does not have, are left out)
    expect(part('myCalls')).toBeNull();
    expect(part('holds')).toBeNull();
    expect(part('passedUp').textContent).toContain('1 action passed up to you');
    expect(part('actions').textContent).toContain('2 actions of yours');
    expect(part('actions').querySelector('[data-waiting="a1"]').textContent).toContain('Late');
    expect(part('actions').querySelector('a').getAttribute('href')).toBe('/actions');
    expect(part('checksDue').textContent).toContain('Technician round, Line 3');
    expect(part('notices').textContent).toBe('2 things you were told and have not read');
  });

  it('lists the documents the person must read, with their version', async () => {
    fakeServer({ 'GET /waiting': { total: 1, actions: { mine: [], passedUp: [] }, documents: { toRead: [{ _id: 'd1', title: 'Wrapper lockout', version: 2 }] }, notices: { unread: 0 } } });
    screen.show(<Waiting />);
    await screen.settle();
    expect(part('documents').textContent).toContain('1 document to read and say you understood');
    expect(part('documents').textContent).toContain('Wrapper lockout (version 2)');
    expect(part('documents').querySelector('a').getAttribute('href')).toBe('/document-control');
  });
});

