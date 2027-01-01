// client/src/components/app/QualityManagement/HoldRecord.test.js
// A hold's whole record on one page: what, where from, who placed it, the clean point, how
// much and where, each disposition (a concession with its limit) and each step checked again.

import React from 'react';
import { Route, Routes } from 'react-router-dom';

import { createScreen, fakeServer, refuse } from '../../../testUtils/screen';
import HoldRecord from './HoldRecord';

const lists = {
  'GET /lists': { lists: [
    { key: 'units', name: 'Units', entries: [{ key: 'cases', name: 'cases', isActive: true }] },
    { key: 'dispositions', name: 'Dispositions', entries: [
      { key: 'scrap', name: 'Scrap', means: 'scrapped', isActive: true }, { key: 'rework', name: 'Rework', means: 'reworked', isActive: true },
      { key: 'concession', name: 'Concession', means: 'concession', isActive: true }
    ] }
  ] }
};
const row = {
  _id: 'i1', hold: 'h1', description: 'Seal leak', line: { name: 'Line 2' },
  qualityHold: {
    source: 'issue', affectedProductNames: ['Oat Cookie'], productOnHold: 'yes', cleanPointDescription: 'Since 14:00',
    holdDetails: { holdTagNumber: 'QH-9', holdPlacedAt: '2026-11-27T15:00:00.000Z', holdPlacedBy: { name: 'Grace Kim' } },
    quantity: { amount: 100, unit: 'cases' }, places: [{ where: 'Cage 2', lot: 'L-2211', amount: 60 }, { where: 'Dock' }],
    productDispositions: [{ productName: 'Oat Cookie', dispositions: [
      { status: 'scrap', quantity: 20, dispositionedAt: '2026-11-28T09:00:00.000Z', dispositionedBy: { name: 'Dan Brooks' } },
      { status: 'concession', quantity: 0, concession: { limit: 'To Acme only' }, dispositionedAt: '2026-11-28T09:00:00.000Z', dispositionedBy: { name: 'Dan Brooks' } },
      { status: 'rework', quantity: 80, dispositionedAt: '2026-11-28T09:00:00.000Z', dispositionedBy: { name: 'Dan Brooks' } }
    ] }],
    rechecks: [{ _id: 's1', status: 'rework', quantity: 80, done: true, good: 70, bad: 10, badStatus: 'scrap', at: '2026-11-28T11:00:00.000Z', by: { name: 'Grace Kim' } }]
  }
};

let screen;
beforeEach(() => { screen = createScreen(); });
afterEach(() => screen.close());
const show = () => screen.show(<Routes><Route path="/quality/holds/:id" element={<HoldRecord />} /></Routes>, { route: '/quality/holds/h1' });

describe('a hold\'s record', () => {
  it('says the whole of it on one page', async () => {
    const server = fakeServer({ ...lists, 'GET /quality/issues/:id': { issue: row } });
    show();
    await screen.settle();
    expect(server.sent('GET', '/quality/issues/h1')).toHaveLength(1);
    expect(document.querySelector('h1').textContent).toBe('Hold: Seal leak');
    const facts = document.querySelector('[data-testid="hold-facts"]').textContent;
    ['Seal leak', 'An issue', 'Line 2', 'Oat Cookie', 'QH-9', 'Since 14:00', '100 cases', 'Cage 2 (lot L-2211, 60 there); Dock', 'Grace Kim'].forEach(words => expect(facts).toContain(words));
    const said = [...document.querySelectorAll('[data-disposition]')].map(item => item.textContent);
    expect(said[0]).toContain('Oat Cookie: Scrap, 20.');
    expect(said[1]).toContain('Concession: To Acme only.');
    expect(document.querySelector('[data-recheck]').textContent).toContain('Rework, 80: 70 good, 10 still bad (Scrap).');
    expect(screen.button('Print the record')).toBeTruthy();
  });

  it('says so when there is no such hold', async () => {
    fakeServer({ ...lists, 'GET /quality/issues/:id': refuse(404, 'NOT_FOUND') });
    show();
    await screen.settle();
    expect(document.querySelector('h1').textContent).toBe('This hold was not found');
  });
});

describe('a hold\'s record, from an answer with no hold in it', () => {
  it('says it was not found instead of waiting', async () => {
    fakeServer({ ...lists, 'GET /quality/issues/:id': {} });
    show();
    await screen.settle();
    expect(document.querySelector('h1').textContent).toBe('This hold was not found');
  });
});
