// client/src/components/app/ProblemSolving/ProblemSolving.test.js
// Opening a problem-solving record (from a problem that keeps coming back, the form starts
// with it), and a record's page: its steps, the cause each call was closed with beside its
// own, and closing it, which its owner may not do.

import React from 'react';
import { Route, Routes } from 'react-router-dom';

import { createScreen, fakeServer } from '../../../testUtils/screen';
import ProblemSolving from './index';
import ProblemCase from './ProblemCase';
import { OpenAgainst } from '../common/Issues/SeenBefore';
import KindsSetup from './components/KindsSetup';
import { clearListsCache } from '../../../hooks/useList';

const lists = { 'GET /lists': { lists: [
  { key: 'problem_solving_kinds', name: 'Kinds', entries: [{ key: 'five_whys', name: '5 Whys', isActive: true }] },
  { key: 'root_causes', name: 'Root causes', entries: [{ key: 'loose', name: 'Loose sensor', isActive: true }] }
] } };
const problems = { 'GET /problems': { problems: [{ _id: 'p1', problemName: 'Seal jaw too hot', isActive: true }] } };
const lines = { 'GET /lines': { lines: [{ _id: 'l1', name: 'Line 3' }] } };
const opener = { id: 'u1', name: 'Dan Brooks', permissions: ['VIEW_PROBLEM_SOLVING', 'OPEN_PROBLEM_SOLVING'] };
const record = {
  _id: 'c1', number: 'PS2026-0001', title: 'Seal jaw runs hot', state: 'open', kind: 'five_whys', kindName: '5 Whys', source: 'floor',
  owner: { person: 'u9', name: 'Ana Silva' }, team: [], problem: { _id: 'p1', problemName: 'Seal jaw too hot' }, line: { _id: 'l1', name: 'Line 3' },
  steps: { contain: { due: '2026-11-29T10:00:00.000Z', doneAt: '2026-11-28T12:00:00.000Z' }, cause: { due: '2026-11-20T10:00:00.000Z', late: true }, close: { due: '2026-12-28T10:00:00.000Z' } },
  callsShown: [{ _id: 'i1', createdAt: '2026-11-27T10:00:00.000Z', line: { name: 'Line 3' }, description: 'Seal jaw too hot', cause: 'Worn heater' }],
  cause: { says: 'The thermocouple sat loose', rootCause: 'loose' }, rootCauseName: 'Loose sensor', containment: {}, changed: [], waitingOn: {},
  actions: [], history: [{ at: '2026-11-27T10:00:00.000Z', by: { name: 'Ana Silva' }, says: 'Opened' }], fields: [], answers: [], reopened: [], cameBack: null
};

let screen;
beforeEach(() => { screen = createScreen(); });
afterEach(() => screen.close());

describe('problem solving', () => {
  it('opens a record from a problem that keeps coming back, starting with that problem and line', async () => {
    const server = fakeServer({ ...lists, ...problems, ...lines, 'GET /problem-solving': { records: [] }, 'POST /problem-solving': { _id: 'c9' } });
    screen.show(<Routes><Route path="/problem-solving" element={<ProblemSolving user={opener} />} /><Route path="/problem-solving/:id" element={<p>opened</p>} /></Routes>, { route: '/problem-solving?problem=p1&line=l1' });
    await screen.settle();
    expect(screen.field('Problem (optional)').value).toBe('p1');
    expect(screen.field('Where (optional)').value).toBe('l1');
    screen.type(screen.field('Kind'), 'five_whys');
    screen.type(screen.field('What it is about'), 'Seal jaw runs hot');
    screen.click(screen.button('Open it'));
    await screen.settle();
    expect(server.sent('POST', '/problem-solving')[0].body).toEqual({ kind: 'five_whys', title: 'Seal jaw runs hot', source: 'floor', from: '', problem: 'p1', line: 'l1' });
    expect(screen.location().pathname).toBe('/problem-solving/c9');
  });

  it('shows its steps and the cause each call was closed with beside its own, and lets someone other than its owner close it', async () => {
    const server = fakeServer({ ...lists, 'GET /problem-solving/:id': record, 'POST /problem-solving/:id/close': { ...record, state: 'closed', closed: { confirmedBy: { name: 'Dan Brooks' }, at: '2026-11-28T15:00:00.000Z' }, cameBack: 0 } });
    screen.show(<Routes><Route path="/problem-solving/:id" element={<ProblemCase user={opener} />} /></Routes>, { route: '/problem-solving/c1' });
    await screen.settle();
    expect(document.querySelector('[data-step="cause"]').textContent).toContain('late');
    expect(screen.text()).toContain('closed with: Worn heater');
    expect(screen.text()).toContain('The thermocouple sat loose · Loose sensor');
    screen.type(screen.field('How you know it held (optional)'), 'Two weeks without it');
    screen.click(screen.button('Close it: the fix held'));
    await screen.settle();
    expect(server.sent('POST', '/problem-solving/c1/close')[0].body).toEqual({ note: 'Two weeks without it' });
    expect(screen.text()).toContain('The problem has not come back since it closed.');
  });

  it('does not offer closing to its owner', async () => {
    fakeServer({ ...lists, 'GET /problem-solving/:id': record });
    screen.show(<Routes><Route path="/problem-solving/:id" element={<ProblemCase user={{ ...opener, id: 'u9' }} />} /></Routes>, { route: '/problem-solving/c1' });
    await screen.settle();
    expect(screen.button('Close it: the fix held')).toBeUndefined();
  });

  it('is offered where a problem has come back, and linked where one is open', () => {
    fakeServer({});
    screen.show(<OpenAgainst items={[{ kind: 'problem_solving_offer', times: 3, days: 28, problem: 'p1', line: 'l1' }]} />);
    expect(screen.text()).toContain('This problem has had 3 calls here in 28 days.');
    expect(document.querySelector('a').getAttribute('href')).toBe('/problem-solving?problem=p1&line=l1');
    screen.show(<OpenAgainst items={[{ kind: 'problem_solving', what: 'PS2026-0001: Seal jaw runs hot', item: 'c1', owner: 'Ana Silva' }]} />);
    expect(document.querySelector('a').getAttribute('href')).toBe('/problem-solving/c1');
  });

  it('sets the days of a kind\'s steps for whoever manages problem solving', async () => {
    clearListsCache();
    const server = fakeServer({
      'GET /lists': { lists: [{ key: 'problem_solving_kinds', name: 'Kinds', entries: [{ _id: 'k1', key: 'five_whys', name: '5 Whys', isActive: true, extra: { fields: [], days: { contain: 1, cause: 7, close: 30 } } }] }] },
      'PUT /lists/:key/entries/:id': { _id: 'k1' }
    });
    screen.show(<KindsSetup />);
    await screen.settle();
    expect(screen.field('Days to: Cause found').value).toBe('7');
    screen.type(screen.field('Days to: Cause found'), '5');
    screen.click(screen.button('Save'));
    await screen.settle();
    expect(server.sent('PUT', '/lists/problem_solving_kinds/entries/k1')[0].body).toEqual({ extra: { days: { contain: 1, cause: 5, close: 30 }, fields: [] } });
  });
});

