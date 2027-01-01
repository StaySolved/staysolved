// client/src/components/app/People/HandOn.test.js
// In the window that removes a person: it says what they still hold and asks who takes it.
// A person who holds nothing is asked nothing.

import React from 'react';

import { createScreen } from '../../../testUtils/screen';
import HandOn, { holdsSomething } from './HandOn';

const people = [{ _id: 'u1', name: 'Dan Brooks' }, { _id: 'u3', name: 'Maria Lopez' }];

let screen;
let picked;

beforeEach(() => {
  screen = createScreen();
  picked = [];
});

afterEach(() => screen.close());

const show = (holds, value = '') => screen.show(<HandOn holds={holds} people={people} value={value} onChange={to => picked.push(to)} />);

describe('handing a leaver\'s work on', () => {
  it('says what the person holds, and offers the plant\'s people', () => {
    show({ reports: 3, standIns: 1, issues: 2 });
    expect(screen.text()).toContain('They still hold: 3 people report to them; they stand in for 1 person; 2 issues in progress.');
    expect([...document.getElementById('hand-on-to').options].map(option => option.text)).toEqual(['Nobody', 'Dan Brooks', 'Maria Lopez']);
    // Nobody picked yet: it says what happens then
    expect(screen.text()).toContain('With nobody picked, those people have nobody set');
    screen.type(document.getElementById('hand-on-to'), 'u3');
    expect(picked).toEqual(['u3']);
  });

  it('names only what there is', () => {
    show({ reports: 0, standIns: 0, issues: 1 }, 'u1');
    expect(screen.text()).toContain('They still hold: 1 issue in progress.');
    expect(screen.text()).toContain('They take it all as this person is removed');
  });

  it('asks nothing about a person who holds nothing', () => {
    show({ reports: 0, standIns: 0, issues: 0 });
    expect(document.querySelector('[data-testid="hand-on"]')).toBeNull();
    expect(holdsSomething(null)).toBe(false);
    expect(holdsSomething({ reports: 1, standIns: 0, issues: 0 })).toBe(true);
  });
});
