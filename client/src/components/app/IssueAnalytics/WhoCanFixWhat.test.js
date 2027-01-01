// client/src/components/app/IssueAnalytics/WhoCanFixWhat.test.js
// "Who can fix what" and, under it, the time to fix by trade: only a trade of three people or
// more, its fixes and their time added up, and never a person.

import React from 'react';

import { createScreen, fakeServer } from '../../../testUtils/screen';
import WhoCanFixWhat from './components/WhoCanFixWhat';

const filters = { range: '28d' };
const knowledge = (trades) => ({
  rows: [{ lineId: 'l1', line: 'Line 1', problem: 'Burner flame out', problemKey: 'p1', fixes: 5, onePerson: true, people: [{ name: 'Sam Patel', fixes: 5 }] }],
  minFixes: 3,
  share: 0.8,
  trades
});

let screen;
beforeEach(() => { screen = createScreen(); });
afterEach(() => screen.close());

describe('the time to fix by trade', () => {
  it('says each trade of three people or more, with its fixes and their hours, and names no one', async () => {
    fakeServer({ 'GET /analytics/issues/knowledge': knowledge({ minPeople: 3, leftOut: 2, rows: [
      { tradeId: 't1', trade: 'Mechanical', people: 4, fixes: 12, hours: 9.5, medianMinutes: 31 },
      { tradeId: 't2', trade: 'Electrical', names: { es: 'Eléctrico' }, people: 3, fixes: 0, hours: 0, medianMinutes: null }
    ] }) });
    screen.show(<WhoCanFixWhat filters={filters} onOpen={() => {}} />);
    await screen.settle();
    const part = document.querySelector('[data-testid="time-by-trade"]');
    expect(part.querySelector('h4').textContent).toBe('Time to fix by trade');
    expect([...part.querySelectorAll('li')].map(row => row.textContent)).toEqual([
      'Mechanical4 people · 12 fixes · 9.5 h in all · median 31 min',
      'Electrical3 people · no fixes in this period'
    ]);
    expect(part.textContent).toContain('2 fixes were by nobody of these trades');
    // A trade's row opens nothing, and holds no person's name
    expect(part.querySelector('button')).toBeNull();
    expect(part.textContent).not.toContain('Sam Patel');
  });

  it('says how to give people their trades where no trade has three people yet', async () => {
    fakeServer({ 'GET /analytics/issues/knowledge': knowledge({ minPeople: 3, leftOut: 16, rows: [] }) });
    screen.show(<WhoCanFixWhat filters={filters} onOpen={() => {}} />);
    await screen.settle();
    expect(document.querySelector('[data-testid="time-by-trade"]').textContent).toContain('No trade has 3 people yet.');
    expect(document.querySelector('[data-testid="time-by-trade"]').textContent).not.toContain('nobody of these trades');
  });
});
