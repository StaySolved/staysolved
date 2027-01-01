// client/src/components/app/WallDashboard.test.js
// The wall display shows the lines with something on them: a problem nobody is on yet, and
// also one someone is fixing or waiting for parts on (those used to drop off the wall while
// the line was still down). A line with nothing on it is left off. The page names its tab.

import React from 'react';

import { createScreen, fakeServer } from '../../testUtils/screen';
import WallDashboard from './WallDashboard';

const user = { id: 'u1', name: 'Wall', email: 'wall@plant.test', permissions: [] };
const issue = (id, description, status) => ({ _id: id, description, status, createdAt: new Date().toISOString() });
const line = (id, name, { open = [], inProgress = [] } = {}) => ({
  _id: id, name,
  openIssuesCount: open.length, inProgressIssuesCount: inProgress.length, longTermIssuesCount: 0,
  openIssues: open, inProgressIssues: inProgress, installedToolings: [], holdsOpen: []
});

let screen;
beforeEach(() => { screen = createScreen(); });
afterEach(() => screen.close());

describe('the wall display', () => {
  it('shows a line someone is fixing as well as one nobody is on yet, and leaves a quiet line off', async () => {
    fakeServer({
      'GET /dashboard/lines': {
        lines: [
          line('l1', 'Line 1', { open: [issue('i1', 'Wrapper misfeed', 'open')] }),
          line('l2', 'Line 2', { inProgress: [issue('i2', 'Underweight pack', 'in_progress')] }),
          line('l3', 'Line 3')
        ]
      }
    });
    screen.show(<WallDashboard user={user} />);
    await screen.settle();
    const text = document.body.textContent;
    expect(text).toContain('Line 1');
    expect(text).toContain('Line 2');
    expect(text).toContain('Underweight pack');
    expect(text).not.toContain('Line 3');
    expect(document.querySelector('h1').textContent).toBe('Wall display');
  });

  it('says all is well, under the same heading, when no line has anything on it', async () => {
    fakeServer({ 'GET /dashboard/lines': { lines: [line('l1', 'Line 1')] } });
    screen.show(<WallDashboard user={user} />);
    await screen.settle();
    expect(document.querySelector('h1').textContent).toBe('Wall display');
    expect(document.body.textContent).not.toContain('Line 1');
  });
});
