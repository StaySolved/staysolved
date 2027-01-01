// client/src/components/app/LineYear/LineYear.test.js
// Twelve months of one line: a line picked, its months and the year's totals, only the
// columns the plant has.

import React from 'react';

import { createScreen, fakeServer } from '../../../testUtils/screen';
import LineYear from './index';

const month = (name, more = {}) => ({ month: name, issues: 0, repeats: 0, fixHours: 0, fixMedian: null, respondMedian: null, holds: 0, checksOnTime: 0, checksLate: 0, checksMissed: 0, ...more });
const year = {
  line: { _id: 'l3', name: 'Line 3' },
  months: [month('2026-10', { issues: 12, repeats: 4, fixHours: 9.5, fixMedian: 38, respondMedian: 6, holds: 1 }), month('2026-11', { issues: 7, repeats: 1, fixHours: 4, fixMedian: 30, respondMedian: 5, checksOnTime: 4 })],
  total: { issues: 19, repeats: 5, fixHours: 13.5, holds: 1, checksOnTime: 4, checksLate: 0, checksMissed: 0 }
};
const user = { id: 'u3', name: 'Dan Brooks', permissions: ['VIEW_ANALYTICS'] };

let screen;
beforeEach(() => { screen = createScreen(); });
afterEach(() => screen.close());

describe('a line over twelve months', () => {
  it('opens on the first line when the address names none, then on the line picked', async () => {
    const server = fakeServer({ 'GET /lines': { lines: [{ _id: 'l3', name: 'Line 3' }, { _id: 'l4', name: 'Line 4' }] }, 'GET /analytics/line-year': year });
    screen.show(<LineYear user={user} />, { route: '/line-year' });
    await screen.settle();
    // (the test plant has kept the starting word, "line")
    expect(screen.text()).not.toContain('Pick a line to see its year');
    expect(server.sent('GET', '/analytics/line-year')[0].params).toEqual({ lineId: 'l3' });
    expect(screen.location().search).toBe('?line=l3');

    screen.type(document.querySelector('select'), 'l4');
    await screen.settle();
    expect(server.sent('GET', '/analytics/line-year').at(-1).params).toEqual({ lineId: 'l4' });
    const row = name => [...document.querySelector(`[data-month="${name}"]`).querySelectorAll('td')].map(cell => cell.textContent);
    // (the plant has no changeovers module here: those columns are not shown)
    expect([...document.querySelectorAll('thead th')].map(cell => cell.textContent)).toEqual(['Month', 'Problems', 'Reported again', 'Hours to fix', 'Median fix (min)', 'Median response (min)', 'Holds', 'Checks on time', 'Checks late', 'Checks not done']);
    expect(document.querySelector('[data-month="2026-10"] th').textContent).toBe('October 2026');
    expect(row('2026-10')).toEqual(['12', '4', '9.5', '38', '6', '1', '0', '0', '0']);
    // A median is not added up: the year's row leaves it empty
    expect(row('total')).toEqual(['19', '5', '13.5', '', '', '1', '4', '0', '0']);
  });

  it('opens on the line in its address', async () => {
    const server = fakeServer({ 'GET /lines': { lines: [{ _id: 'l3', name: 'Line 3' }] }, 'GET /analytics/line-year': year });
    screen.show(<LineYear user={user} />, { route: '/line-year?line=l3' });
    await screen.settle();
    expect(server.sent('GET', '/analytics/line-year')[0].params).toEqual({ lineId: 'l3' });
    expect(document.querySelector('[data-testid="line-year"]')).not.toBeNull();
  });
});
