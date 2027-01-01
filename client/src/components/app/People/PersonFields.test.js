// client/src/components/app/People/PersonFields.test.js
// What a person has beside their role, on the forms that add and change a person: the
// plant's trades, areas and lines to pick from, who they report to and who stands in for
// them. A list the plant has nothing in shows no field, and nobody reports to themselves.

import React from 'react';

import { createScreen, fakeServer } from '../../../testUtils/screen';
import PersonFields, { personFieldsOf, personFieldsChanged, personFieldsToSend } from './PersonFields';

const choices = {
  trades: [{ _id: 't1', name: 'Electrician' }, { _id: 't2', name: 'Mechanic' }],
  areas: [{ _id: 'a1', name: 'Bakery', path: 'Plant > Bakery' }],
  lines: [{ _id: 'l1', name: 'Line 1' }],
  people: [{ _id: 'u1', name: 'Dan Brooks' }, { _id: 'u2', name: 'Jo Carter' }]
};
// A person as the list of people sends them
const jo = { _id: 'u2', trades: [{ id: 't1', name: 'Electrician' }], areas: [], lines: [{ id: 'l1', name: 'Line 1' }], reportsTo: { id: 'u1', name: 'Dan Brooks' }, standIn: null };

let screen;
let changes;

beforeEach(() => {
  screen = createScreen();
  changes = [];
});

afterEach(() => screen.close());

const show = (value, options = choices, personId = 'u2') => screen.show(
  <PersonFields idPrefix="edit" choices={options} value={value} onChange={next => changes.push(next)} personId={personId} />
);

describe('what a person has beside their role', () => {
  it('opens on what the person has', () => {
    show(personFieldsOf(jo));
    expect(personFieldsOf(jo)).toEqual({ trades: ['t1'], areas: [], lines: ['l1'], reportsTo: 'u1', standIn: '', answers: {} });
    expect(document.getElementById('edit-reportsTo').value).toBe('u1');
    expect(document.getElementById('edit-standIn').value).toBe('');
    // The areas are named with what is above them, and the lines by the plant's own word
    expect(screen.text()).toContain('Electrician');
    expect([...document.querySelectorAll('[role="group"]')].map(group => group.getAttribute('aria-label'))).toEqual(['Trades', 'Areas', 'Lines']);
  });

  it('nobody reports to, or stands in for, themselves', () => {
    show(personFieldsOf(jo));
    const offered = id => [...document.getElementById(id).options].map(option => option.text);
    expect(offered('edit-reportsTo')).toEqual(['Nobody set', 'Dan Brooks']);
    expect(offered('edit-standIn')).toEqual(['Nobody set', 'Dan Brooks']);
  });

  it('says what changed, keeping the rest', () => {
    show(personFieldsOf(jo));
    screen.type(document.getElementById('edit-standIn'), 'u1');
    expect(changes).toEqual([{ trades: ['t1'], areas: [], lines: ['l1'], reportsTo: 'u1', standIn: 'u1', answers: {} }]);
    expect(personFieldsChanged(changes[0], personFieldsOf(jo))).toBe(true);
    // The order of a list is no change
    expect(personFieldsChanged({ ...personFieldsOf(jo), trades: ['t1'] }, personFieldsOf(jo))).toBe(false);
    expect(personFieldsChanged({ ...personFieldsOf(jo), lines: [] }, personFieldsOf(jo))).toBe(true);
  });

  it('shows no field for a list the plant has nothing in', () => {
    show(personFieldsOf(), { trades: [], areas: [], lines: [], people: [{ _id: 'u2', name: 'Jo Carter' }] });
    expect(document.querySelectorAll('[role="group"]')).toHaveLength(0);
    // The only person there is: nobody else to report to
    expect(document.getElementById('edit-reportsTo')).toBeNull();
  });
  it('follows the plant\'s set-up of the person form: a hidden field goes, a needed one is marked, its own fields are asked', async () => {
    const fields = [{ key: 'locker', name: 'Locker', type: 'text', order: 0 }, { key: 'old', name: 'Old', type: 'text', order: 1, retired: true }];
    fakeServer({
      'GET /forms': { forms: [{ key: 'person', builtIn: [{ key: 'areas', hidden: true }, { key: 'reportsTo', required: true }, { key: 'standIn', hidden: true }], fields }] }
    });
    const value = personFieldsOf({ ...jo, answers: [{ field: 'locker', name: 'Locker', type: 'text', value: '14' }, { field: 'old', name: 'Old', type: 'text', value: 'x' }] });
    show(value);
    await screen.settle();
    expect([...document.querySelectorAll('[role="group"]')].map(group => group.getAttribute('aria-label'))).toEqual(['Trades', 'Lines']);
    expect(document.getElementById('edit-standIn')).toBeNull();
    expect(screen.text()).toContain('Reports to *');
    expect(screen.field('Locker').value).toBe('14');
    expect(screen.text()).not.toContain('Old');
    screen.type(screen.field('Locker'), '22');
    expect(changes[changes.length - 1].answers).toEqual({ locker: '22', old: 'x' });
    // Only what the form asks today is sent, and always an `answers`
    expect(personFieldsToSend(changes[changes.length - 1], fields).answers).toEqual({ locker: '22' });
    expect(personFieldsToSend(personFieldsOf(jo), []).answers).toEqual({});
    expect(personFieldsChanged(value, changes[changes.length - 1])).toBe(true);
  });
});
