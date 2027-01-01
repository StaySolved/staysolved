// client/src/components/app/Notices/Notices.test.js
// "What I was told": a person's notices, read by opening the page, and how they are told.

import React from 'react';

import { createScreen, fakeServer } from '../../../testUtils/screen';
import Notices from './index';

const sam = { id: 'u2', name: 'Sam Patel', tell: { app: true, email: true } };
const notices = [
  { _id: 'n2', event: 'call.reported', title: 'Line 3: Wrapper jam', body: 'Film torn', link: '/dashboard', at: '2026-11-27T12:05:00.000Z', readAt: null },
  { _id: 'n1', event: 'action.passed_up', title: 'Passed up to you: Order a new scale', body: '', link: '/actions', at: '2026-11-26T09:00:00.000Z', readAt: '2026-11-26T10:00:00.000Z' }
];

let screen;
beforeEach(() => { screen = createScreen(); });
afterEach(() => screen.close());

describe('what I was told', () => {
  it('lists the notices newest first, marks the new one, and counts as read by being opened', async () => {
    const server = fakeServer({ 'GET /tell/mine': { notices, unread: 1 }, 'POST /tell/mine/seen': null });
    screen.show(<Notices user={sam} />);
    await screen.settle();
    const cards = [...document.querySelectorAll('[data-notice]')];
    expect(cards.map(card => card.querySelector('a').getAttribute('href'))).toEqual(['/dashboard', '/actions']);
    expect(cards[0].textContent).toContain('Line 3: Wrapper jam');
    expect(cards[0].textContent).toContain('New');
    expect(cards[0].textContent).toContain('A call was reported');
    expect(cards[0].textContent).toContain('Film torn');
    expect(cards[1].textContent).not.toContain('New');
    expect(server.sent('POST', '/tell/mine/seen')).toHaveLength(1);
  });

  it('says so when there is nothing, and takes how the person wants to be told', async () => {
    const server = fakeServer({ 'GET /tell/mine': { notices: [], unread: 0 }, 'PUT /tell/mine/choice': request => ({ tell: { app: true, email: true, ...request.body } }) });
    screen.show(<Notices user={sam} />);
    await screen.settle();
    expect(screen.text()).toContain('Nothing yet');
    expect(server.sent('POST', '/tell/mine/seen')).toHaveLength(0);
    const choice = document.querySelector('[data-testid="notice-choice"]');
    screen.click([...choice.querySelectorAll('input,button,[role="switch"]')].pop());
    await screen.settle();
    expect(server.sent('PUT', '/tell/mine/choice')[0].body).toEqual({ email: false });
  });
});
