// client/src/components/app/ShiftAbsences.test.js
// Who is absent, on a shift's report: everyone who sees the report reads who is absent;
// whoever may mark people absent sees the people due on the shift and sets one tick each,
// for the shift or from a time in it.

import React from 'react';

import { createScreen, fakeServer } from '../../testUtils/screen';
import ShiftAbsences from './ShiftAbsences';

const jo = { _id: 'u1', name: 'Jo Carter', crew: { name: 'Day crew' }, absent: null };
const ben = { _id: 'u2', name: 'Ben Ito', crew: null, absent: null };
// 10:30 in New York (the plant of the tests) on Nov 26, 2026
const TEN_THIRTY = '2026-11-26T15:30:00.000Z';

let screen;

beforeEach(() => {
  screen = createScreen();
});

afterEach(() => screen.close());

async function show(answer, { canMark = false, routes = {} } = {}) {
  const server = fakeServer({ 'GET /absences': answer, ...routes });
  screen.show(<ShiftAbsences date="2026-11-26" shift="first" canMark={canMark} />);
  await screen.settle();
  return server;
}
const section = () => document.querySelector('[data-testid="shift-absences"]');

describe('who is absent on a shift', () => {
  it('says nothing where nobody is absent and the person may not mark anyone', async () => {
    await show({ people: [jo, ben], absent: [] });
    expect(section()).toBeNull();
  });

  it('tells everyone who is absent, and from when', async () => {
    await show({ people: [jo, ben], absent: [{ _id: 'u2', name: 'Ben Ito', from: TEN_THIRTY }, { _id: 'u1', name: 'Jo Carter', from: null }] });
    expect(section().textContent).toContain('Ben Ito (from 10:30 AM), Jo Carter');
    // Reading only: no ticks
    expect(screen.button('Mark who is absent')).toBeUndefined();
  });

  it('lets whoever may mark people absent tick a person, with the shift\'s people to choose from', async () => {
    const server = await show({ people: [jo, ben], absent: [] }, {
      canMark: true,
      routes: { 'PUT /absences': { people: [{ ...jo, absent: { from: null } }, ben], absent: [{ _id: 'u1', name: 'Jo Carter', from: null }] } }
    });
    expect(section().textContent).toContain('Nobody is marked absent.');
    screen.click(screen.button('Mark who is absent'));
    expect([...section().querySelectorAll('li')].map(row => row.textContent.trim())).toEqual(['Jo Carter · Day crew', 'Ben Ito']);
    screen.click(document.getElementById('absent-u1'));
    await screen.settle();
    expect(server.sent('PUT', '/absences')[0].body).toEqual({ date: '2026-11-26', shift: 'first', person: 'u1', absent: true });
    expect(section().textContent).toContain('Jo Carter');
    expect(document.getElementById('absent-u1').checked).toBe(true);
    // Ticked: a time can be given, and it is sent as the plant's time of day
    screen.type(document.getElementById('absent-from-u1'), '10:30');
    await screen.settle();
    expect(server.sent('PUT', '/absences')[1].body).toEqual({ date: '2026-11-26', shift: 'first', person: 'u1', absent: true, from: '10:30' });
  });

  it('shows a tick that was set from a time with that time, and takes a tick back', async () => {
    const server = await show({ people: [{ ...jo, absent: { from: TEN_THIRTY } }, ben], absent: [{ _id: 'u1', name: 'Jo Carter', from: TEN_THIRTY }] }, {
      canMark: true,
      routes: { 'PUT /absences': { people: [jo, ben], absent: [] } }
    });
    screen.click(screen.button('Mark who is absent'));
    expect(document.getElementById('absent-from-u1').value).toBe('10:30');
    screen.click(document.getElementById('absent-u1'));
    await screen.settle();
    expect(server.sent('PUT', '/absences')[0].body).toEqual({ date: '2026-11-26', shift: 'first', person: 'u1', absent: false });
    expect(section().textContent).toContain('Nobody is marked absent.');
  });
});
