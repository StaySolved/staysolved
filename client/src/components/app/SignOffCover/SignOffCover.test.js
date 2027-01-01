// client/src/components/app/SignOffCover/SignOffCover.test.js
// Who can run what: each line and skill with who is signed off, who is on shift, and where
// nobody on shift is; a sign-off given and one taken back with why.

import React from 'react';

import { createScreen, fakeServer } from '../../../testUtils/screen';
import SignOffCover from './index';

const cover = {
  shift: { key: 'first', name: 'First shift' },
  rows: [
    { kind: 'line', item: 'l1', name: 'Wrapper Line', coveredNow: true, people: [{ _id: 'u1', signOff: 's1', name: 'Ana Ruiz', onNow: true, until: null }, { _id: 'u2', signOff: 's2', name: 'Ben Cole', onNow: false, until: '2026-12-31' }] },
    { kind: 'line', item: 'l2', name: 'Oven Line', coveredNow: false, people: [] },
    { kind: 'skill', key: 'forklift', name: 'Forklift', coveredNow: false, people: [{ _id: 'u2', signOff: 's3', name: 'Ben Cole', onNow: false, until: null }] }
  ]
};
const supervisor = { id: 'u9', permissions: ['SIGN_OFF_PEOPLE'] };
const row = name => document.querySelector(`[data-row="${name}"]`);

let screen;
beforeEach(() => { screen = createScreen(); });
afterEach(() => screen.close());

describe('who can run what', () => {
  it('lists who is signed off, who is on shift, and where nobody on shift is', async () => {
    fakeServer({ 'GET /sign-offs/cover': cover });
    screen.show(<SignOffCover user={{ id: 'u3', permissions: ['VIEW_TRAINING_REPORTS'] }} />);
    await screen.settle();
    expect(screen.text()).toContain('On shift now: First shift.');
    expect(row('Wrapper Line').textContent).toContain('Ana RuizOn shift');
    expect(row('Wrapper Line').querySelector('[data-nobody]')).toBeNull();
    expect(row('Oven Line').textContent).toContain('Nobody on shift');
    expect(row('Oven Line').textContent).toContain('Nobody');
    expect(row('Forklift').textContent).toContain('(skill)');
    // Read only without the permission to sign people off
    expect(screen.button('Sign someone off')).toBeUndefined();
  });

  it('a sign-off is given, and one is taken back with why', async () => {
    const server = fakeServer({
      'GET /sign-offs/cover': cover,
      'GET /forms/people': { people: [{ _id: 'u1', name: 'Ana Ruiz' }, { _id: 'u2', name: 'Ben Cole' }] },
      'POST /sign-offs': { _id: 's9' },
      'PUT /sign-offs/:id/take-back': { _id: 's2' }
    });
    screen.show(<SignOffCover user={supervisor} />);
    await screen.settle();
    screen.click(screen.button('Sign someone off'));
    screen.type(screen.field('Person'), 'u1');
    screen.type(screen.field('On'), 'skill:forklift');
    screen.type(screen.field('Until (optional)'), '2027-06-30');
    screen.click(screen.button('Sign off'));
    await screen.settle();
    expect(server.sent('POST', '/sign-offs')[0].body).toEqual({ person: 'u1', kind: 'skill', key: 'forklift', until: '2027-06-30' });

    screen.click([...document.querySelector('[data-person="Ben Cole"]').querySelectorAll('button')][0]);
    expect(screen.button('Take it back', document.querySelector('[data-testid="take-back"]'))).toBeTruthy();
    screen.type(document.querySelector('#take-back-why'), 'Has not run it in a year');
    screen.click([...document.querySelector('[data-testid="take-back"]').querySelectorAll('button')][0]);
    await screen.settle();
    expect(server.sent('PUT', '/sign-offs/s2/take-back')[0].body).toEqual({ why: 'Has not run it in a year' });
  });
});
