// client/src/components/app/QualityManagement/QualityDashboard.test.js
// The Quality Overview lists the calls the floor sent for quality while they wait (a kind of
// call the plant says quality answers). It used to say "All caught up" with one waiting.

import React from 'react';

import { createScreen, fakeServer } from '../../../testUtils/screen';
import QualityDashboard from './QualityDashboard';

const user = { id: 'u1', name: 'Ana', email: 'ana@plant.test', permissions: ['VIEW_QUALITY_DASHBOARD'] };
const summary = { needsFollowUp: 0, notOnHold: 0, pendingDisposition: 0, toCheckAgain: 0, dispositioned: {} };
const waiting = {
  _id: 'c1', kind: { name: 'Need quality', icon: 'clipboard-check' }, status: 'open',
  createdAt: new Date(Date.now() - 25 * 60000).toISOString(), line: { _id: 'l1', name: 'Line 1' }, createdBy: 'Jo Carter'
};

let screen;
beforeEach(() => { screen = createScreen(); });
afterEach(() => screen.close());

describe('the Quality Overview', () => {
  it('lists a call for quality that waits, opens its line, and is not all caught up', async () => {
    fakeServer({ 'GET /quality/dashboard': { summary: { ...summary, calls: 1 }, calls: [waiting] } });
    screen.show(<QualityDashboard user={user} />);
    await screen.settle();
    expect(screen.text()).toContain('Called for quality (1)');
    expect(screen.text()).toContain('Need quality on Line 1');
    expect(screen.text()).toContain('Sent by Jo Carter, 25 min ago');
    expect(document.querySelector('[data-call="c1"] a').getAttribute('href')).toBe('/dashboard?line=l1');
    expect(screen.text()).not.toContain('All caught up');
  });

  it('shows nothing of calls while none waits', async () => {
    fakeServer({ 'GET /quality/dashboard': { summary: { ...summary, calls: 0 }, calls: [] } });
    screen.show(<QualityDashboard user={user} />);
    await screen.settle();
    expect(document.querySelector('[data-testid="quality-calls"]')).toBeNull();
    expect(screen.text()).toContain('All caught up');
  });
});
