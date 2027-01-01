// client/src/components/app/LineDashboard/components/MyReportsStrip.test.js
// The note on the board that tells a person what happened to their report: what it says,
// when it shows, and that "Got it" puts it away.

import React from 'react';

import { createScreen, fakeServer } from '../../../../testUtils/screen';
import MyReportsStrip from './MyReportsStrip';

const operator = { id: 'u1', name: 'Ben Ito', permissions: ['VIEW_LINES'] };
const fixedReport = {
  _id: 'i1', unseen: true, line: { _id: 'm1', name: 'Line 1' }, problem: 'Product jam', status: 'resolved',
  fixed: { by: ['Luis Ortega'], minutes: 25, rootCause: 'Worn infeed guide', actions: ['Cleared the jam', 'Adjusted the guide'], temporary: true }
};
const setAside = {
  _id: 'i2', unseen: true, line: { _id: 'm2', name: 'Line 2' }, problem: 'Seal leak', status: 'long_term_action',
  setAside: { reason: 'Waiting for the supplier', plannedAction: 'New jaws at the next shutdown.' }
};
const seen = { ...fixedReport, _id: 'i3', unseen: false, problem: 'Sensor fault' };

let screen;

beforeEach(() => {
  screen = createScreen();
});

afterEach(() => screen.close());

async function show(reports, user = operator) {
  let list = reports;
  const server = fakeServer({
    'GET /lines/my-reports': () => ({ reports: list, unseen: list.filter(r => r.unseen).length, days: 7 }),
    // Seen: nothing is new any more
    'PUT /users/me/reports-seen': () => { list = list.map(r => ({ ...r, unseen: false })); return {}; }
  });
  screen.show(<MyReportsStrip user={user} />);
  await screen.settle();
  return server;
}

describe('the note about a person\'s own reports', () => {
  it('says who fixed it, in how long, the cause and what was done', async () => {
    await show([fixedReport]);
    expect(screen.text()).toContain('Your report on Line 1, Product jam, was fixed by Luis Ortega in 25 minutes. '
      + 'Cause: Worn infeed guide. Done: Cleared the jam, Adjusted the guide. It is a temporary fix for now.');
  });

  it('says why a report was set aside and what the plan is', async () => {
    await show([setAside]);
    expect(screen.text()).toContain('Your report on Line 2, Seal leak, was set aside for a long-term fix. '
      + 'Why: Waiting for the supplier. The plan: New jaws at the next shutdown.');
  });

  it('shows only what is new to the person', async () => {
    await show([fixedReport, seen]);
    expect(screen.text()).toContain('Product jam');
    expect(screen.text()).not.toContain('Sensor fault');
  });

  it('shows nothing when nothing is new', async () => {
    await show([seen]);
    expect(screen.text()).toBe('');
  });

  it('goes away on "Got it", and leads to the page with all of them', async () => {
    const server = await show([fixedReport]);
    expect(screen.byText('My reports').getAttribute('href')).toBe('/my-reports');
    screen.click(screen.button('Got it'));
    await screen.settle();
    expect(server.sent('PUT', '/users/me/reports-seen')).toHaveLength(1);
    expect(screen.text()).toBe('');
  });

  it('asks for no reports for someone who cannot see the lines', async () => {
    const server = await show([fixedReport], { id: 'u9', name: 'Visitor', permissions: [] });
    // (The plant's problem names, which anyone signed in may read, are still asked for.
    // This test said "asks nothing" while an earlier test's list was still in memory.)
    expect(server.calls.filter(call => call.url !== '/problems')).toEqual([]);
    expect(screen.text()).toBe('');
  });
});
