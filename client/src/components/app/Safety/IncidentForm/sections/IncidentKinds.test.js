// client/src/components/app/Safety/IncidentForm/sections/IncidentKinds.test.js
// The kinds of incident are the plant's list: the form offers its own kinds, and one that
// counts as an injury asks the injury's questions.

import React from 'react';

import { createScreen, fakeServer } from '../../../../../testUtils/screen';
import { IncidentTypeSection } from './IncidentTypeSection';
import { TypeSpecificDetails } from './TypeSpecificDetails';

const lists = { 'GET /lists': { lists: [{ key: 'incident_types', name: 'Kinds of safety incident', entries: [
  { key: 'near_miss', name: 'Near miss', means: 'near_miss', isActive: true },
  { key: 'slip_or_trip', name: 'Slip or trip', means: 'injury', isActive: true }
] }] } };

let screen;
beforeEach(() => { screen = createScreen(); });
afterEach(() => screen.close());

describe('the plant\'s kinds of incident', () => {
  it('the form offers the plant\'s own kinds', async () => {
    fakeServer(lists);
    const picked = [];
    screen.show(<IncidentTypeSection selectedTypes={[]} onToggle={key => picked.push(key)} />);
    await screen.settle();
    expect(screen.text()).toContain('Slip or trip');
    expect(screen.text()).toContain('Near miss');
    screen.click([...document.querySelectorAll('input[type="checkbox"]')][1]);
    expect(picked).toEqual(['slip_or_trip']);
  });

  it('a kind of the plant\'s own that counts as an injury asks the injury\'s questions; a near miss asks none', async () => {
    fakeServer(lists);
    const handlers = { errors: {}, onUpdateNested: () => {}, onToggleArray: () => {} };
    screen.show(<TypeSpecificDetails incidentTypes={['slip_or_trip']} injuryDetails={{ bodyParts: [], injuryTypes: [], treatmentProvided: '' }} {...handlers} />);
    await screen.settle();
    expect(screen.text()).toContain('Affected Body Parts');
    screen.show(<TypeSpecificDetails incidentTypes={['near_miss']} {...handlers} />);
    await screen.settle();
    expect(screen.text()).toBe('');
  });
});
