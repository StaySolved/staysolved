// client/src/components/app/Timeline/TimelineKinds.test.js
// A line's timeline offers only the kinds of entry whose module is on (the demo tour showed a
// "Purchases" chip, a module the plant doesn't have), and while a search is set it shows only
// the counts of what the search found: "Issues 0" said nothing about the line.

import React from 'react';

import { createScreen, fakeServer } from '../../../testUtils/screen';
import Timeline from './index';

const user = { id: 'u1', permissions: ['VIEW_LINES'] };
const answers = {
  'GET /views': { named: [], last: null, roleDefault: null },
  'GET /lines': { lines: [{ _id: 'l1', name: 'Line 3' }] },
  'GET /timeline': { events: [], summary: { workNotes: 2 }, pagination: { page: 1, pages: 1, total: 0 } }
};
const chips = () => [...document.querySelectorAll('main button, button')].map(button => button.textContent);
const stats = () => document.body.textContent;

let screen;
beforeEach(() => { screen = createScreen(); });
afterEach(() => screen.close());

describe('the timeline\'s kinds of entry', () => {
  it('leave out a switched-off module, and keep the ones that are on', async () => {
    fakeServer(answers);
    screen.show(<Timeline user={user} />, { route: '/timeline?line=l1', plant: { modules: { changeovers: true, quality: false, parameters: true } } });
    await screen.settle();
    await screen.settle();
    const said = chips();
    expect(said.some(text => text.startsWith('Changeovers'))).toBe(true);
    expect(said.some(text => text.startsWith('Purchases'))).toBe(false);
    expect(said.some(text => text.startsWith('Quality'))).toBe(false);
  });

  it('show only what a search found', async () => {
    const server = fakeServer(answers);
    screen.show(<Timeline user={user} />, { route: '/timeline?line=l1&search=parts%20crib' });
    await screen.settle();
    await screen.settle();
    // (a search is sent a moment after it is typed: useTimelineData waits 300 ms)
    await new Promise(resolve => setTimeout(resolve, 350));
    await screen.settle();
    expect(server.calls.some(call => call.url === '/timeline' && call.params.search === 'parts crib')).toBe(true);
    expect(stats()).toContain('Work Notes2');
    expect(stats()).not.toMatch(/Param Changes\s*0/);
  });
});
