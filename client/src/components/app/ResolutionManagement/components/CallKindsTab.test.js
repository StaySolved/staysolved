// client/src/components/app/ResolutionManagement/components/CallKindsTab.test.js
// The tab where a plant keeps its kinds of call: each with its icon, how it closes and how
// many calls were sent as it; add, change, switch off and on, remove.

import React from 'react';

import { createScreen, fakeServer, refuse } from '../../../../testUtils/screen';
import CallKindsTab from './CallKindsTab';

const kinds = [
  { _id: 'k1', name: 'Problem', icon: 'alert-triangle', asksFix: true, countedOnly: false, builtIn: 'problem', calls: 40 },
  { _id: 'k2', name: 'Waiting for material', icon: 'package', asksFix: false, countedOnly: false, builtIn: null, calls: 3 },
  { _id: 'k3', name: 'Cleared it myself', icon: 'wrench', asksFix: false, countedOnly: true, builtIn: null, calls: 0, switchedOffAt: '2026-11-01T00:00:00.000Z' }
];

let screen;
beforeEach(() => { screen = createScreen(); });
afterEach(() => screen.close());

async function show(routes = {}) {
  const server = fakeServer({ 'GET /call-kinds': { kinds }, ...routes });
  screen.show(<CallKindsTab />);
  await screen.settle();
  return server;
}
const row = name => document.querySelector(`[data-kind="${name}"]`);
const inRow = (name, words) => [...row(name).querySelectorAll('button')].find(button => button.textContent.trim() === words);

describe('the kinds of call a plant keeps', () => {
  it('lists each kind with how it closes and how many calls were sent as it', async () => {
    await show();
    expect(row('Problem').textContent).toContain('Closed with a cause and a fix');
    expect(row('Waiting for material').textContent).toContain('Closed with one tap');
    expect(row('Waiting for material').textContent).toContain('3 calls');
    expect(row('Cleared it myself').textContent).toContain('Counted only: closes itself');
    expect(row('Cleared it myself').textContent).toContain('Switched off');
    // The problem kind is the app's: changed, never switched off or removed
    expect(inRow('Problem', 'Change')).toBeDefined();
    expect(inRow('Problem', 'Switch off')).toBeUndefined();
    expect(inRow('Problem', 'Remove')).toBeUndefined();
    // A kind that calls were sent as is switched off, not removed
    expect(inRow('Waiting for material', 'Remove')).toBeUndefined();
    expect(inRow('Cleared it myself', 'Remove')).toBeDefined();
    expect(inRow('Cleared it myself', 'Offer again')).toBeDefined();
  });

  it('adds a kind with its icon and how it closes', async () => {
    const server = await show({ 'POST /call-kinds': request => ({ _id: 'k9', ...request.body }) });
    screen.type(screen.field('Name of a new kind of call'), 'Need a forklift');
    screen.type(screen.field('Icon'), 'truck');
    screen.type(screen.field('How a call of this kind closes'), 'counted');
    expect(screen.text()).toContain('For something the person already dealt with.');
    screen.click(screen.button('Add kind'));
    await screen.settle();
    expect(server.sent('POST', '/call-kinds')[0].body).toEqual({ name: 'Need a forklift', names: {}, icon: 'truck', asksFix: false, countedOnly: true, forQuality: false });
    expect(screen.text()).toContain('"Need a forklift" added');
  });

  it('changes a kind; the problem kind keeps its rules', async () => {
    const server = await show({ 'PUT /call-kinds/:id': request => ({ ...request.body }) });
    screen.click(inRow('Problem', 'Change'));
    expect(screen.field('Name of "Problem"').value).toBe('Problem');
    expect(screen.field('How a call of this kind closes')).toBeUndefined();
    screen.type(screen.field('Name of "Problem"'), 'Breakdown');
    screen.click(screen.button('Save'));
    await screen.settle();
    expect(server.sent('PUT', '/call-kinds/k1')[0].body).toEqual({ name: 'Breakdown', names: {}, icon: 'alert-triangle' });
  });

  it('marks a kind as answered by quality', async () => {
    const server = await show({ 'PUT /call-kinds/:id': request => ({ ...request.body }) });
    screen.click(inRow('Waiting for material', 'Change'));
    const quality = screen.button('Quality answers it');
    expect(quality.getAttribute('aria-checked')).toBe('false');
    screen.click(quality);
    screen.click(screen.button('Save'));
    await screen.settle();
    expect(server.sent('PUT', '/call-kinds/k2')[0].body).toMatchObject({ name: 'Waiting for material', forQuality: true });
  });

  it('switches a kind off and on, and says why a change was refused', async () => {
    const server = await show({
      'PUT /call-kinds/:id/active': {},
      'DELETE /call-kinds/:id': refuse(409, 'CONFLICT', { reason: 'KIND_IN_USE' }, '2 calls were sent as this kind. Switch it off instead.')
    });
    screen.click(inRow('Waiting for material', 'Switch off'));
    await screen.settle();
    expect(server.sent('PUT', '/call-kinds/k2/active')[0].body).toEqual({ isActive: false });
    screen.click(inRow('Cleared it myself', 'Offer again'));
    await screen.settle();
    expect(server.sent('PUT', '/call-kinds/k3/active')[0].body).toEqual({ isActive: true });
    screen.click(inRow('Cleared it myself', 'Remove'));
    await screen.settle();
    screen.click([...document.querySelectorAll('[role=dialog], [role=alertdialog]')].pop().querySelector('button:last-of-type'));
    await screen.settle();
    expect(screen.text()).toContain('Switch it off instead.');
  });
});
