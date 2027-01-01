// client/src/components/app/Safety/NearMiss.test.js
// A near miss in two taps, and where an incident happened picked from the plant's tree.

import React from 'react';

import { createScreen, fakeServer } from '../../../testUtils/screen';
import NearMiss from './NearMiss';
import IncidentForm from './IncidentForm';
import { BasicInfoSection } from './IncidentForm/sections/BasicInfoSection';

const things = { 'GET /forms/things': { things: [
  { _id: 'a1', name: 'Packing', role: 'area' }, { _id: 'l1', name: 'Line 1', role: 'line' }, { _id: 's1', name: 'Wrapper', role: 'station' }
] } };

let screen;
beforeEach(() => { screen = createScreen(); });
afterEach(() => screen.close());

describe('a near miss', () => {
  it('is offered on the page anyone may open, to someone who cannot see the safety pages', async () => {
    fakeServer(things);
    screen.show(<IncidentForm user={{ id: 'u9', name: 'Jo Carter', permissions: [] }} />, { route: '/safety/incidents/new' });
    await screen.settle();
    expect(document.querySelector('[data-testid="near-miss-open"]')).not.toBeNull();
  });

  it('is what could have happened and where, sent in two taps', async () => {
    const server = fakeServer({ ...things, 'POST /safety/near-miss': { incident: { _id: 'n1' } } });
    let reported = 0;
    screen.show(<NearMiss onReported={() => { reported += 1; }} />);
    screen.click(screen.button('Report a near miss'));
    await screen.settle();
    // Only the plant's areas and lines are offered
    expect([...screen.field('Where').options].map(option => option.textContent)).toEqual(['Not said', 'Packing', 'Line 1']);
    expect(screen.button('Send').disabled).toBe(true);
    screen.type(screen.field('What could have happened?'), 'A pallet slid off the forks by the dock door.');
    screen.type(screen.field('Where'), 'l1');
    screen.click(screen.button('Send'));
    await screen.settle();
    expect(server.sent('POST', '/safety/near-miss')[0].body).toEqual({ words: 'A pallet slid off the forks by the dock door.', area: 'l1' });
    expect(reported).toBe(1);
    expect(screen.button('Report a near miss')).toBeTruthy();
  });
});

describe('where an incident happened', () => {
  it('is picked from the plant\'s areas and lines, or typed for somewhere else', async () => {
    fakeServer(things);
    const changes = [];
    screen.show(<BasicInfoSection data={{ area: '', areaDescription: '' }} errors={{}} onChange={(field, value) => changes.push([field, value])} />);
    await screen.settle();
    const textBoxes = () => document.querySelectorAll('input[type="text"]').length;
    const before = textBoxes();
    screen.type(document.querySelector('[data-testid="incident-place"]'), 'a1');
    expect(changes).toEqual([['area', 'a1'], ['areaDescription', 'Packing']]);
    expect(textBoxes()).toBe(before);
    // Somewhere else: the place is cleared and a box asks for it in words
    screen.type(document.querySelector('[data-testid="incident-place"]'), 'elsewhere');
    expect(changes.slice(-2)).toEqual([['area', ''], ['areaDescription', '']]);
    expect(textBoxes()).toBe(before + 1);
  });
});
