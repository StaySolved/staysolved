// client/src/components/app/QualityManagement/CheckAgain.test.js
// Product sorted or reworked, checked again: good and still bad add up to the step, and the
// bad gets a disposition that is not another sort or rework.

import React from 'react';

import { createScreen, fakeServer } from '../../../testUtils/screen';
import CheckAgain from './CheckAgain';

const lists = {
  'GET /lists': { lists: [
    { key: 'units', name: 'Units', entries: [{ key: 'cases', name: 'cases', isActive: true }] },
    { key: 'dispositions', name: 'Dispositions', entries: [
      { key: 'scrap', name: 'Scrap', means: 'scrapped', isActive: true },
      { key: 'rework', name: 'Rework', means: 'reworked', isActive: true },
      { key: 'released', name: 'Release', means: 'released', isActive: true }
    ] }
  ] }
};
const row = { _id: 'i1', hold: 'h1', description: 'Wrapper misfeed', qualityHold: { quantity: { amount: 100, unit: 'cases' }, rechecks: [{ _id: 's1', productName: 'Oat Cookie', status: 'rework', quantity: 80, done: false }] } };

let screen;
beforeEach(() => { screen = createScreen(); });
afterEach(() => screen.close());

describe('to check again', () => {
  it('shows nothing while nothing waits', async () => {
    fakeServer({ ...lists, 'GET /quality/issues/to-check-again': { issues: [] } });
    screen.show(<CheckAgain canAct />);
    await screen.settle();
    expect(document.querySelector('[data-testid="check-again"]')).toBeNull();
  });

  it('a step: good and still bad add up to it, and the bad gets a disposition that is not another rework', async () => {
    const server = fakeServer({ ...lists, 'GET /quality/issues/to-check-again': { issues: [row] }, 'PUT /quality/holds/:id/rechecks/:step': { _id: 'i1' } });
    let changed = 0;
    screen.show(<CheckAgain canAct onChanged={() => { changed += 1; }} />);
    await screen.settle();
    expect(screen.text()).toContain('Rework: 80 cases of Oat Cookie');
    // What the rest can become: not another rework
    expect([...document.querySelector('#bad-status-h1-s1').options].map(option => option.textContent)).toEqual(['Pick one', 'Scrap', 'Release']);
    screen.type(document.querySelector('#good-h1-s1'), '70');
    screen.type(document.querySelector('#bad-h1-s1'), '5');
    expect(screen.button('Save').disabled).toBe(true);
    screen.type(document.querySelector('#bad-h1-s1'), '10');
    expect(screen.button('Save').disabled).toBe(true);
    screen.type(document.querySelector('#bad-status-h1-s1'), 'scrap');
    screen.click(screen.button('Save'));
    await screen.settle();
    expect(server.sent('PUT', '/quality/holds/h1/rechecks/s1')[0].body).toEqual({ good: 70, bad: 10, badStatus: 'scrap' });
    expect(changed).toBe(1);
  });

  it('is read only for whoever may not release product', async () => {
    fakeServer({ ...lists, 'GET /quality/issues/to-check-again': { issues: [row] } });
    screen.show(<CheckAgain />);
    await screen.settle();
    expect(screen.text()).toContain('Rework: 80 cases of Oat Cookie');
    expect(screen.button('Save')).toBeUndefined();
  });
});
