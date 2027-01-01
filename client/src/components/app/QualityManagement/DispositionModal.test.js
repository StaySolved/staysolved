// client/src/components/app/QualityManagement/DispositionModal.test.js
// Saying what happens to held product: where the hold says how much is on hold, the form
// says how much is said so far and what is left, and the dispositions add up to all of it.

import React from 'react';

import { createScreen, fakeServer } from '../../../testUtils/screen';
import DispositionModal from './DispositionModal';

const issue = {
  _id: 'i1', description: 'Seal leak', status: 'open',
  qualityHold: { affectedProductNames: ['Oat Cookie'], quantity: { amount: 100, unit: 'cases' }, places: [{ where: 'Cage 2' }], holdDetails: { holdTagNumber: 'QH-9' } }
};
const lists = {
  'GET /lists': { lists: [
    { key: 'units', name: 'Units', entries: [{ key: 'cases', name: 'cases', isActive: true }] },
    { key: 'dispositions', name: 'Dispositions', entries: [{ key: 'scrap', name: 'Scrap', isActive: true }, { key: 'released', name: 'Release', isActive: true }] }
  ] }
};

let screen;
beforeEach(() => { screen = createScreen(); });
afterEach(() => screen.close());
const total = () => document.querySelector('[data-testid="disposition-total"]').textContent;
const rows = () => ({ selects: [...document.querySelectorAll('select')], amounts: [...document.querySelectorAll('input[type="number"]')] });

describe('the disposition of a hold with its quantity', () => {
  it('says what is left, and refuses dispositions that do not add up to all of it', async () => {
    fakeServer(lists);
    const sent = [];
    screen.show(<DispositionModal isOpen issue={issue} onClose={() => {}} onSubmit={data => sent.push(data)} />);
    await screen.settle();
    expect(total()).toBe('Of the 100 cases on hold: 0 said so far, 100 left.');
    screen.type(rows().selects[0], 'scrap');
    screen.type(rows().amounts[0], '30');
    screen.click(screen.button('Add another disposition'));
    screen.type(rows().selects[1], 'released');
    screen.type(rows().amounts[1], '50');
    expect(total()).toBe('Of the 100 cases on hold: 80 said so far, 20 left.');
    screen.click([...document.querySelectorAll('button')].find(button => button.textContent.includes('Complete')));
    expect(screen.text()).toContain('The dispositions add up to 80 of the 100 cases on hold: they must add up to all of it.');
    expect(sent).toHaveLength(0);
    screen.type(rows().amounts[1], '70');
    screen.click([...document.querySelectorAll('button')].find(button => button.textContent.includes('Complete')));
    expect(sent).toEqual([{ productDispositions: [{ productName: 'Oat Cookie', dispositions: [{ status: 'scrap', quantity: 30 }, { status: 'released', quantity: 70 }] }], notes: '' }]);
  });

  it('asks a concession\'s limit, and sends it with the day it ends', async () => {
    fakeServer({ 'GET /lists': { lists: [
      { key: 'units', name: 'Units', entries: [{ key: 'cases', name: 'cases', isActive: true }] },
      { key: 'dispositions', name: 'Dispositions', entries: [{ key: 'concession', name: 'Concession', means: 'concession', isActive: true }] }
    ] } });
    const sent = [];
    screen.show(<DispositionModal isOpen issue={issue} onClose={() => {}} onSubmit={data => sent.push(data)} />);
    await screen.settle();
    screen.type(rows().selects[0], 'concession');
    screen.type(rows().amounts[0], '100');
    screen.click([...document.querySelectorAll('button')].find(button => button.textContent.includes('Complete')));
    expect(screen.text()).toContain('A concession says its limit');
    expect(sent).toHaveLength(0);
    screen.type(screen.field('The concession\'s limit'), ' To Acme only, deviation D-12 ');
    screen.type(screen.field('Until (optional)'), '2026-12-31');
    screen.click([...document.querySelectorAll('button')].find(button => button.textContent.includes('Complete')));
    expect(sent[0].productDispositions[0].dispositions).toEqual([{ status: 'concession', quantity: 100, concession: { limit: 'To Acme only, deviation D-12', until: '2026-12-31' } }]);
  });
});

