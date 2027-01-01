// client/src/components/app/KaizenManagement/KaizenSaved.test.js
// What a kaizen that is done saved: said by whoever put it forward or manages kaizen, and
// shown on its card.

import React from 'react';

import { createScreen, fakeServer } from '../../../testUtils/screen';
import KaizenItem from './KaizenItem';

const done = { _id: 'k1', title: 'Kanban for the film rolls', description: 'Two bins by the wrapper.', impactArea: 'quality', status: 'completed', submittedBy: { _id: 'u1', name: 'Ana Ruiz' }, createdAt: '2026-11-20T10:00:00.000Z', votes: {}, voters: [] };

let screen;
beforeEach(() => { screen = createScreen(); });
afterEach(() => screen.close());

describe('what a kaizen saved', () => {
  it('is said by whoever put it forward, with an amount and its unit', async () => {
    const server = fakeServer({ 'PUT /kaizen/:id/saved': { ...done, saved: { what: 'Fewer stops for film', amount: 40, unit: 'hours a year' } } });
    const changed = [];
    screen.show(<KaizenItem kaizen={done} currentUser={{ id: 'u1', permissions: ['VIEW_KAIZEN'] }} onStatusChange={one => changed.push(one)} />);
    screen.click(screen.button('Say what it saved'));
    screen.type(screen.field('What it saved'), ' Fewer stops for film ');
    screen.type(screen.field('How much (optional)'), '40');
    expect(screen.button('Save').disabled).toBe(true);
    screen.type(screen.field('Counted in, e.g. hours a year'), 'hours a year');
    screen.click(screen.button('Save'));
    await screen.settle();
    expect(server.sent('PUT', '/kaizen/k1/saved')[0].body).toEqual({ what: 'Fewer stops for film', amount: 40, unit: 'hours a year' });
    expect(changed[0].saved.amount).toBe(40);
  });

  it('shows on the card once it is said, and is not offered to someone else', () => {
    fakeServer({});
    screen.show(<KaizenItem kaizen={{ ...done, saved: { what: 'Fewer stops for film', amount: 40, unit: 'hours a year' } }} currentUser={{ id: 'u2', permissions: ['VIEW_KAIZEN'] }} />);
    expect(document.querySelector('[data-testid="kaizen-saved-k1"]').textContent).toContain('Fewer stops for film (40 hours a year)');
    screen.show(<KaizenItem kaizen={done} currentUser={{ id: 'u2', permissions: ['VIEW_KAIZEN'] }} />);
    expect(screen.button('Say what it saved')).toBeUndefined();
  });
});
