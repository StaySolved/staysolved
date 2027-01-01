// client/src/components/app/PlantSettings/Calendar.test.js
// Plant Settings > Calendar: each holiday and shutdown of the year ahead is listed with when
// it is and who it is for; an entry is saved for the whole plant or for the crews and areas
// that are ticked; only a single day can come back every year.

import React from 'react';

import { createScreen, fakeServer } from '../../../testUtils/screen';
import Calendar from './Calendar';

const night = { _id: 'c2', name: 'Night crew' };
const paint = { _id: 'a1', name: 'Paint shop', path: 'Plant > Paint shop' };
const entries = [
  { _id: 'e1', name: 'Thanksgiving', kind: 'holiday', from: '2026-11-26', to: '2026-11-26', starts: '2026-11-26', ends: '2026-11-26', everyYear: false, crews: [], areas: [] },
  { _id: 'e2', name: 'Christmas Day', kind: 'holiday', from: '2020-12-25', to: '2020-12-25', starts: '2026-12-25', ends: '2026-12-25', everyYear: true, crews: [], areas: [] },
  { _id: 'e3', name: 'Paint shop rebuild', kind: 'shutdown', from: '2026-12-07', to: '2026-12-11', starts: '2026-12-07', ends: '2026-12-11', everyYear: false, crews: [night], areas: [paint], note: 'New booth' }
];

let screen;
let server;

beforeEach(async () => {
  screen = createScreen();
  server = fakeServer({
    'GET /calendar': { entries },
    'GET /calendar/choices': { crews: [{ _id: 'c1', name: 'Day crew' }, night], areas: [paint] },
    'POST /calendar': request => ({ _id: 'e9', ...request.body }),
    'PUT /calendar/:id': request => ({ _id: 'e3', ...request.body })
  });
  screen.show(<Calendar />);
  await screen.settle();
});

afterEach(() => screen.close());

const field = id => document.getElementById(id);
const tick = words => [...document.querySelectorAll('input[type=radio], input[type=checkbox]')].find(input => input.parentElement.textContent.trim() === words);
const rows = () => [...document.querySelectorAll('[data-testid="calendar"] li')].map(row => [row.querySelector('strong').textContent, row.querySelector('strong').nextSibling.textContent.replace(/\s+/g, ' ').trim()]);

describe('the plant\'s calendar', () => {
  it('lists each entry with when it is, what it is and who it is for', () => {
    expect(rows()).toEqual([
      ['Thanksgiving', 'Thu, Nov 26 · A holiday · The whole plant'],
      ['Christmas Day', 'Fri, Dec 25 · A holiday, every year · The whole plant'],
      ['Paint shop rebuild', 'Mon, Dec 7 to Fri, Dec 11 · A shutdown · Night crew, Paint shop · New booth']
    ]);
  });

  it('saves a holiday for the whole plant that comes back every year', async () => {
    screen.click(screen.button('Add a holiday or a shutdown'));
    expect(screen.button('Save entry').disabled).toBe(true);
    screen.type(field('calendar-name'), 'New Year\'s Day');
    screen.type(field('calendar-from'), '2027-01-01');
    screen.type(field('calendar-every-year'), true);
    screen.click(screen.button('Save entry'));
    await screen.settle();
    expect(server.sent('POST', '/calendar')[0].body).toEqual({
      name: 'New Year\'s Day', kind: 'holiday', from: '2027-01-01', to: '2027-01-01', everyYear: true, crews: [], areas: [], note: ''
    });
  });

  it('saves a shutdown of some days for the crews and areas that are ticked, and never every year', async () => {
    screen.click(screen.button('Add a holiday or a shutdown'));
    screen.type(field('calendar-name'), 'Night audit');
    screen.click(tick('A shutdown'));
    screen.type(field('calendar-from'), '2027-02-01');
    screen.type(field('calendar-every-year'), true);
    // With an end day it is more than one day: "every year" is no longer offered, nor sent
    screen.type(field('calendar-to'), '2027-02-03');
    expect(field('calendar-every-year')).toBeNull();
    screen.click(tick('Some crews or areas'));
    // Nobody ticked yet: nothing to save
    expect(screen.button('Save entry').disabled).toBe(true);
    screen.click(tick('Night crew'));
    screen.click(tick('Plant > Paint shop'));
    screen.click(screen.button('Save entry'));
    await screen.settle();
    expect(server.sent('POST', '/calendar')[0].body).toEqual({
      name: 'Night audit', kind: 'shutdown', from: '2027-02-01', to: '2027-02-03', everyYear: false, crews: ['c2'], areas: ['a1'], note: ''
    });
  });

  it('opens an entry on what it has, and an end before the start cannot be saved', async () => {
    screen.click(screen.button('Change Paint shop rebuild'));
    expect([field('calendar-name').value, field('calendar-from').value, field('calendar-to').value, field('calendar-note').value]).toEqual(['Paint shop rebuild', '2026-12-07', '2026-12-11', 'New booth']);
    expect(tick('Night crew').checked).toBe(true);
    expect(tick('Day crew').checked).toBe(false);
    screen.type(field('calendar-to'), '2026-12-01');
    expect(screen.button('Save entry').disabled).toBe(true);
    screen.type(field('calendar-to'), '2026-12-12');
    screen.click(screen.button('Save entry'));
    await screen.settle();
    expect(server.sent('PUT', '/calendar/e3')[0].body).toMatchObject({ from: '2026-12-07', to: '2026-12-12', crews: ['c2'], areas: ['a1'] });
  });
});
