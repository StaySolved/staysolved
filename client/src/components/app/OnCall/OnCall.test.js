// client/src/components/app/OnCall/OnCall.test.js
// Who is on call for each trade: read by anyone, set by a supervisor.

import React from 'react';

import { createScreen, fakeServer } from '../../../testUtils/screen';
import OnCall from './index';

const weeks = ['2026-11-23', '2026-11-30'];
const trades = [
  { _id: 't1', name: 'Electrical', onCall: { '2026-11-23': { person: 'u2', name: 'Sam Patel' } } },
  { _id: 't2', name: 'Mechanical', onCall: {} }
];
const people = [{ _id: 'u1', name: 'Jo Carter', trades: [] }, { _id: 'u2', name: 'Sam Patel', trades: ['t1'] }];

let screen;
beforeEach(() => { screen = createScreen(); });
afterEach(() => screen.close());

describe('on call', () => {
  it('says who is on call for each trade this week and next, to someone who only reads it', async () => {
    fakeServer({ 'GET /tell/on-call': { weeks, trades, people: [] } });
    screen.show(<OnCall user={{ id: 'u1', permissions: ['VIEW_DASHBOARD'] }} />);
    await screen.settle();
    const row = id => document.querySelector(`[data-trade="${id}"]`);
    expect([...row('t1').querySelectorAll('td')].map(cell => cell.textContent)).toEqual(['Sam Patel', 'Nobody']);
    expect([...row('t2').querySelectorAll('td')].map(cell => cell.textContent)).toEqual(['Nobody', 'Nobody']);
    expect(document.querySelector('select')).toBeNull();
  });

  it('a supervisor picks the person, the people of the trade first', async () => {
    const server = fakeServer({
      'GET /tell/on-call': { weeks, trades, people },
      'PUT /tell/on-call': request => ({ weeks, trades: trades.map(trade => (trade._id === request.body.trade ? { ...trade, onCall: { ...trade.onCall, [request.body.week]: { person: request.body.person, name: 'Jo Carter' } } } : trade)) })
    });
    screen.show(<OnCall user={{ id: 'u3', permissions: ['VIEW_DASHBOARD', 'MANAGE_ON_CALL'] }} />);
    await screen.settle();
    const first = screen.field('On call for Electrical this week');
    expect(first.value).toBe('u2');
    expect([...first.options].map(option => option.textContent)).toEqual(['Nobody', 'Sam Patel', 'Jo Carter']);
    screen.type(screen.field('On call for Mechanical next week'), 'u1');
    await screen.settle();
    expect(server.sent('PUT', '/tell/on-call')[0].body).toEqual({ trade: 't2', week: '2026-11-30', person: 'u1' });
    expect(screen.field('On call for Mechanical next week').value).toBe('u1');
  });
});
