// client/src/components/app/Timeline/TimelineViews.test.js
// The timeline keeps its filters in its address: it opens the way the person left it, a
// change on the page goes into the address (so it is kept and can be saved), and a view
// kept on today opens on the day it is opened.

import React from 'react';

import { createScreen, fakeServer } from '../../../testUtils/screen';
import Timeline from './index';

const lines = [{ _id: 'l1', name: 'Wrapper 1' }, { _id: 'l2', name: 'Oven 2' }];
const answers = (last) => ({
  'GET /views': { named: [], last, roleDefault: null },
  'GET /lines': { lines },
  'GET /timeline': { events: [], summary: {}, pagination: { page: 1, pages: 1, total: 0 } }
});
const asked = server => server.calls.filter(call => call.url === '/timeline').map(call => call.params);
const user = { id: 'u1', permissions: ['VIEW_LINES'] };

let screen;
beforeEach(() => { screen = createScreen(); });
afterEach(() => screen.close());

describe('the timeline\'s views', () => {
  it('open the page the way the person left it', async () => {
    const server = fakeServer(answers('from=2026-11-02&line=l2&shift=first&to=2026-11-03'));
    screen.show(<Timeline user={user} />, { route: '/timeline' });
    await screen.settle();
    await screen.settle();
    expect(asked(server).at(-1)).toMatchObject({ lineId: 'l2', startDate: '2026-11-02', endDate: '2026-11-03', shift: 'first' });
    expect(screen.location().search).toBe('?from=2026-11-02&line=l2&shift=first&to=2026-11-03');
  });

  it('put a change on the page into the address, and say no dates for today', async () => {
    const server = fakeServer(answers(null));
    screen.show(<Timeline user={user} />, { route: '/timeline' });
    await screen.settle();
    await screen.settle();
    // Opened on the first line, today
    expect(screen.location().search).toBe('?line=l1');
    screen.click(document.querySelector('button[title="Next line"]'));
    await screen.settle();
    expect(screen.location().search).toBe('?line=l2');
    expect(asked(server).at(-1)).toMatchObject({ lineId: 'l2' });
  });

  it('open on the first line where the address names one it does not have', async () => {
    fakeServer(answers('line=gone'));
    screen.show(<Timeline user={user} />, { route: '/timeline' });
    await screen.settle();
    await screen.settle();
    expect(screen.location().search).toBe('?line=l1');
  });
});
