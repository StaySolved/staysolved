// client/src/components/app/PlantSettings/Crews.test.js
// Plant Settings > Crews: each crew is listed with what it works in words; a crew is saved
// either always on one shift or on a pattern of days, each on a shift or off; and the form
// shows what a pattern gives for the days ahead.

import React from 'react';

import { applyFacilitySettings, currentShifts } from '../../../constants/facility';
import { createScreen, fakeServer } from '../../../testUtils/screen';
import Crews from './Crews';

const NIGHTS = 'shift-n1ght5';
const shifts = [
  { key: 'first', name: 'Days', start: '06:00', end: '18:00', days: [0, 1, 2, 3, 4, 5, 6] },
  { key: NIGHTS, name: 'Nights', start: '18:00', end: '06:00', days: [0, 1, 2, 3, 4, 5, 6] }
];
const crews = [
  { _id: 'c1', name: 'A crew', shift: null, pattern: { startsOn: '2026-11-02', days: ['first', 'first', 'first', 'first', null, null, null, null] }, people: 3 },
  { _id: 'c2', name: 'Helpers', shift: NIGHTS, people: 0 }
];

let screen;
let server;

beforeAll(() => applyFacilitySettings({ timezone: 'America/Chicago', shifts }));
afterAll(() => applyFacilitySettings({ timezone: 'America/New_York' }));

beforeEach(async () => {
  screen = createScreen();
  server = fakeServer({
    'GET /crews': { crews },
    'POST /crews': request => ({ _id: 'c9', ...request.body }),
    'PUT /crews/:id': request => ({ _id: 'c1', ...request.body })
  });
  screen.show(<Crews />, { plant: { shifts: currentShifts() } });
  await screen.settle();
});

afterEach(() => screen.close());

const field = id => document.getElementById(id);
const radio = words => [...document.querySelectorAll('input[type=radio]')].find(input => input.parentElement.textContent.trim() === words);

describe('the plant\'s crews', () => {
  it('lists each crew with what it works and how many people are in it', () => {
    const rows = [...document.querySelectorAll('[data-testid="crews"] li')].map(row => [row.querySelector('strong').textContent, row.querySelector('strong').nextSibling.textContent.replace(/\s+/g, ' ').trim()]);
    expect(rows).toEqual([
      ['A crew', '4 days on Days, 4 days off · 3 people'],
      ['Helpers', 'Always on Nights · 0 people']
    ]);
  });

  it('saves a crew that is always on one shift', async () => {
    screen.click(screen.button('Add a crew'));
    // Nothing to save until it has a name
    expect(screen.button('Save crew').disabled).toBe(true);
    screen.type(field('crew-name'), 'Night helpers');
    screen.type(field('crew-shift'), NIGHTS);
    screen.click(screen.button('Save crew'));
    await screen.settle();
    expect(server.sent('POST', '/crews')[0].body).toEqual({ name: 'Night helpers', shift: NIGHTS });
  });

  it('saves a crew on a pattern, and shows what the pattern gives for the days ahead', async () => {
    screen.click(screen.button('Add a crew'));
    screen.type(field('crew-name'), 'B crew');
    screen.click(radio('A pattern that repeats'));
    // A week to begin with, each day on the plant's first shift
    expect([0, 1, 2, 3, 4, 5, 6].map(i => field(`crew-day-${i}`).value)).toEqual(Array(7).fill('first'));
    screen.type(field('crew-starts'), '2026-11-02');
    screen.type(field('crew-day-4'), NIGHTS);
    screen.type(field('crew-day-5'), '');
    screen.type(field('crew-day-6'), '');
    screen.click(screen.button('Add a day'));
    const ahead = [...document.querySelectorAll('[data-testid="crew-preview"] li')].map(li => li.textContent.split(': ')[1]);
    expect(ahead).toHaveLength(14);
    expect(new Set(ahead)).toEqual(new Set(['Days', 'Nights', 'Off']));
    screen.click(screen.button('Save crew'));
    await screen.settle();
    expect(server.sent('POST', '/crews')[0].body).toEqual({
      name: 'B crew',
      pattern: { startsOn: '2026-11-02', days: ['first', 'first', 'first', 'first', NIGHTS, null, null, null] }
    });
  });

  it('opens a crew on what it has, and saves a change to the crew itself', async () => {
    screen.click(screen.button('Change A crew'));
    expect(field('crew-name').value).toBe('A crew');
    expect(field('crew-starts').value).toBe('2026-11-02');
    expect(field('crew-day-7').value).toBe('');
    screen.click(screen.button('Remove the last day'));
    screen.click(screen.button('Save crew'));
    await screen.settle();
    expect(server.sent('PUT', '/crews/c1')[0].body.pattern.days).toEqual(['first', 'first', 'first', 'first', null, null, null]);
  });
});
