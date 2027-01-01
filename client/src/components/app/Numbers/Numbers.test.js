// client/src/components/app/Numbers/Numbers.test.js
// The plant's numbers: each with its period, the period before, its target and whether it
// is met; the period picked; targets set by whoever manages the plant's settings.

import React from 'react';

import { createScreen, fakeServer } from '../../../testUtils/screen';
import Numbers from './index';

const numbers = [
  { key: 'fixMedian', says: 'Median time to fix', unit: 'minutes', better: 'lower', now: false, value: 42.5, before: 51, target: 45, meets: true },
  { key: 'heldPct', says: 'Fixes that held, of those old enough to judge', unit: 'percent', better: 'higher', now: false, value: 62, before: 70, target: 80, meets: false },
  { key: 'openCalls', says: 'Problems open now', unit: 'count', better: 'lower', now: true, value: 3, before: null, target: null, meets: null },
  { key: 'pmOnTime', says: 'PM checks done in their period', unit: 'percent', better: 'higher', now: false, value: null, before: null, target: null, meets: null }
];
const manager = { id: 'u3', name: 'Dan Brooks', permissions: ['VIEW_ANALYTICS', 'MANAGE_PLANT_SETTINGS'] };
const supervisor = { id: 'u4', name: 'Tom Ward', permissions: ['VIEW_ANALYTICS'] };

let screen;
beforeEach(() => { screen = createScreen(); });
afterEach(() => screen.close());
const card = key => document.querySelector(`[data-number="${key}"]`);

describe('the plant\'s numbers', () => {
  it('shows each number with its period, the one before, its target and whether it is met', async () => {
    const server = fakeServer({ 'GET /numbers': { days: 28, numbers } });
    screen.show(<Numbers user={supervisor} />, { route: '/numbers' });
    await screen.settle();
    expect(card('fixMedian').textContent).toContain('42.5 min');
    expect(card('fixMedian').textContent).toContain('The last 28 days');
    expect(card('fixMedian').textContent).toContain('The period before: 51 min');
    expect(card('fixMedian').textContent).toContain('Target: at most 45 min');
    expect(card('fixMedian').textContent).toContain('On target');
    // (the name says it: a fix that could still come back is not counted as one that held)
    expect(card('heldPct').textContent).toContain('Fixes that held, of those old enough to judge');
    expect(card('heldPct').textContent).toContain('Target: at least 80%');
    expect(card('heldPct').textContent).toContain('Off target');
    // What stands now has no "before"; a number with nothing behind it says so
    expect(card('openCalls').textContent).toContain('Right now');
    expect(card('openCalls').textContent).not.toContain('The period before');
    expect(card('pmOnTime').textContent).toContain('Nothing to show yet');
    // Someone who does not manage the plant's settings is not offered the targets
    expect(screen.button('Set the targets')).toBeFalsy();

    screen.type(screen.field('Period'), '90');
    await screen.settle();
    expect(server.sent('GET', '/numbers').pop().params).toEqual({ days: '90' });
  });

  it('whoever manages the plant\'s settings sets the targets: a number, or none', async () => {
    const server = fakeServer({ 'GET /numbers': { days: 28, numbers }, 'PUT /numbers/targets': { days: 28, numbers: numbers.map(number => (number.key === 'openCalls' ? { ...number, target: 5, meets: true } : number)) } });
    screen.show(<Numbers user={manager} />, { route: '/numbers' });
    await screen.settle();
    screen.click(screen.button('Set the targets'));
    expect(screen.field('Target for Median time to fix').value).toBe('45');
    screen.type(screen.field('Target for Problems open now'), '5');
    screen.type(screen.field('Target for Fixes that held, of those old enough to judge'), '');
    screen.click(screen.button('Save the targets'));
    await screen.settle();
    expect(server.sent('PUT', '/numbers/targets')[0].body).toEqual({ targets: { fixMedian: 45, heldPct: null, openCalls: 5, pmOnTime: null } });
    expect(card('openCalls').textContent).toContain('Target: at most 5');
    expect(screen.text()).toContain('The targets are saved');
  });
});
