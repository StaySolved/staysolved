// client/src/components/app/PlantSettings/PlantDetails.test.js
// The plant's shifts in Plant Settings: each shift the plant has is saved with its own key
// (moving, renaming or re-timing it changes nothing in what was recorded under it), a shift
// that is added has no key yet and needs a name, and a shift's paid hours are never more
// than it lasts.

import React from 'react';

import { createScreen, fakeServer } from '../../../testUtils/screen';
import PlantDetails from './PlantDetails';

const weekdays = [1, 2, 3, 4, 5];
// A starter shift the plant has not named, and one it added: paid 7.5 of its 8 hours
const plant = {
  plantName: 'Cookie Plant',
  timezone: 'America/New_York',
  defaultLanguage: 'en',
  shifts: [
    { key: 'first', name: '', start: '06:00', end: '14:00', days: weekdays, paidMinutes: null },
    { key: 'shift-ab12cd', name: 'Late', start: '14:00', end: '22:00', days: weekdays, paidMinutes: 450 }
  ]
};

let screen;
let server;

beforeEach(() => {
  screen = createScreen();
  server = fakeServer({ 'PUT /plant-settings/plant': { settings: {} } });
  screen.show(<PlantDetails />, { plant });
});

afterEach(() => screen.close());

const field = id => document.getElementById(id);
const save = async () => {
  screen.click(screen.button('Save plant details'));
  await screen.settle();
};

describe('the plant\'s shifts', () => {
  it('shows each shift with its name, its hours and its paid hours', () => {
    // No name of the plant's own: the language's name is offered, and nothing is typed in
    expect(field('shift-name-0').value).toBe('');
    expect(field('shift-name-0').placeholder).toBe('First Shift');
    // Paid for all of it: empty, with the shift's length shown
    expect(field('shift-paid-0').value).toBe('');
    expect(field('shift-paid-0').placeholder).toBe('8');
    expect(field('shift-name-1').value).toBe('Late');
    expect(field('shift-paid-1').value).toBe('7.5');
  });

  it('saves each shift with its key, and a shift that is added with none', async () => {
    screen.click(screen.button('Add a shift'));
    // It starts where the last one ends
    expect(field('shift-start-2').value).toBe('22:00');
    screen.type(field('shift-end-2'), '06:00');
    await save();
    expect(screen.text()).toContain('A shift you add needs a name.');
    expect(server.sent('PUT', '/plant-settings/plant')).toHaveLength(0);

    screen.type(field('shift-name-2'), 'Nights');
    screen.type(field('shift-name-0'), 'Days');
    screen.type(field('shift-paid-0'), '7.75');
    await save();
    expect(server.sent('PUT', '/plant-settings/plant')[0].body.shifts).toEqual([
      { key: 'first', name: 'Days', start: '06:00', end: '14:00', days: weekdays, paidMinutes: 465 },
      { key: 'shift-ab12cd', name: 'Late', start: '14:00', end: '22:00', days: weekdays, paidMinutes: 450 },
      { name: 'Nights', start: '22:00', end: '06:00', days: [0, 1, 2, 3, 4, 5, 6] }
    ]);
  });

  it('does not send a shift paid for longer than it lasts, or two that overlap', async () => {
    screen.type(field('shift-paid-1'), '8.25');
    await save();
    expect(screen.text()).toContain('A shift can\'t be paid for longer than it lasts.');
    screen.type(field('shift-paid-1'), '8');
    screen.type(field('shift-start-1'), '13:00');
    await save();
    expect(screen.text()).toContain('Shifts on the same day can\'t overlap');
    expect(server.sent('PUT', '/plant-settings/plant')).toHaveLength(0);
  });
});
