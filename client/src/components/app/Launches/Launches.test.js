// client/src/components/app/Launches/Launches.test.js
// Opening a launch, and a launch's page: a readiness line ticked, the stage it is at signed for
// a function with open points, a day moved with why, and put on hold with why.

import React from 'react';
import { Route, Routes } from 'react-router-dom';

import { createScreen, fakeServer } from '../../../testUtils/screen';
import Launches from './index';
import LaunchRecord from './LaunchRecord';
import KindsSetup from './components/KindsSetup';
import { clearListsCache } from '../../../hooks/useList';

const lists = { 'GET /lists': { lists: [
  { key: 'launch_kinds', name: 'Kinds', entries: [{ key: 'new_tool', name: 'A new tool', isActive: true }] },
  { key: 'launch_functions', name: 'Functions', entries: [{ key: 'production', name: 'Production', isActive: true }, { key: 'quality', name: 'Quality', isActive: true }] }
] } };
const manager = { id: 'u1', name: 'Maria Lopez', permissions: ['VIEW_LAUNCHES', 'MANAGE_LAUNCHES', 'SIGN_LAUNCH_STAGES'] };
const launch = {
  _id: 'la1', number: 'LA2026-0001', title: 'Die 77', state: 'active', kind: 'new_tool', kindName: 'A new tool', owner: { name: 'Maria Lopez' }, at: 0,
  products: [{ _id: 'p1', productName: 'Oat Bar' }], toolings: [{ _id: 't1', name: 'Die 77' }], lines: [], functions: ['production', 'quality'],
  plantDate: { date: '2026-12-15T00:00:00.000Z', first: '2026-12-15T00:00:00.000Z', moves: [] }, customerDate: {},
  stages: [
    { _id: 's1', key: 'trial', name: 'Trial runs', current: true, runs: 1, lines: [{ _id: 'r1', says: 'Its PM is written', done: false, stands: null }], signoffs: [], missing: ['production', 'quality'] },
    { _id: 's2', key: 'release', name: 'Release', current: false, runs: 1, lines: [], signoffs: [], missing: ['production', 'quality'] }
  ],
  actions: [], trials: [], documents: [], comments: [], history: []
};

let screen;
beforeEach(() => { screen = createScreen(); });
afterEach(() => screen.close());

describe('launches', () => {
  it('opens a launch of a kind, with what it covers and its days', async () => {
    const server = fakeServer({
      ...lists, 'GET /launches': { launches: [] }, 'POST /launches': { _id: 'la9' },
      'GET /products': { products: [{ _id: 'p1', productName: 'Oat Bar' }] }, 'GET /tooling': { toolings: [{ _id: 't1', name: 'Die 77' }] }, 'GET /lines': { lines: [] }
    });
    screen.show(<Routes><Route path="/launches" element={<Launches user={manager} />} /><Route path="/launches/:id" element={<p>opened</p>} /></Routes>, { route: '/launches' });
    await screen.settle();
    screen.click(screen.button('Open a launch'));
    await screen.settle();
    screen.type(screen.field('Kind'), 'new_tool');
    screen.type(screen.field('What is launched'), 'Die 77 for the oat bar');
    const toolings = screen.field('Tooling');
    toolings.options[0].selected = true;
    toolings.dispatchEvent(new Event('change', { bubbles: true }));
    screen.type(screen.field('Our day (optional)'), '2026-12-15');
    screen.click(screen.button('Open it'));
    await screen.settle();
    expect(server.sent('POST', '/launches')[0].body).toEqual({ kind: 'new_tool', title: 'Die 77 for the oat bar', products: [], toolings: ['t1'], lines: [], plantDate: '2026-12-15', customerDate: null });
    expect(screen.location().pathname).toBe('/launches/la9');
  });

  it('ticks a readiness line and signs the stage it is at for a function, with open points', async () => {
    const server = fakeServer({ ...lists, 'GET /launches/:id': launch, 'PUT /launches/:id/stages/:stage/lines/:line': launch, 'POST /launches/:id/stages/:stage/sign': launch });
    screen.show(<Routes><Route path="/launches/:id" element={<LaunchRecord user={manager} />} /></Routes>, { route: '/launches/la1' });
    await screen.settle();
    screen.click(document.querySelector('[data-line="r1"] input[type="checkbox"]'));
    await screen.settle();
    expect(server.sent('PUT', '/launches/la1/stages/s1/lines/r1')[0].body).toEqual({ done: true });
    screen.type(screen.field('Sign for'), 'production');
    screen.type(screen.field('Open points (one a line, optional)'), 'Teach the night crew\nOrder spare inserts');
    screen.click(screen.button('Sign this stage'));
    await screen.settle();
    expect(server.sent('POST', '/launches/la1/stages/s1/sign')[0].body).toEqual({ function: 'production', openPoints: ['Teach the night crew', 'Order spare inserts'] });
    // Only the stage it is at offers signing
    expect(document.querySelector('[data-testid="sign-release"]')).toBeNull();
  });

  it('moves a day with why, and puts it on hold with why', async () => {
    const server = fakeServer({ ...lists, 'GET /launches/:id': launch, 'PUT /launches/:id': launch });
    screen.show(<Routes><Route path="/launches/:id" element={<LaunchRecord user={manager} />} /></Routes>, { route: '/launches/la1' });
    await screen.settle();
    screen.click(document.querySelector('[data-day="plantDate"] button'));
    screen.type(screen.field('New day'), '2026-12-22');
    screen.type(screen.field('Why it moves'), 'The die came late');
    screen.click(document.querySelector('[data-day="plantDate"] button'));
    await screen.settle();
    expect(server.sent('PUT', '/launches/la1')[0].body).toEqual({ plantDate: { date: '2026-12-22', why: 'The die came late' } });
    screen.click(screen.button('Put on hold'));
    screen.type(screen.field('Why'), 'Customer paused it');
    screen.click(screen.button('Save'));
    await screen.settle();
    expect(server.sent('PUT', '/launches/la1')[1].body).toEqual({ state: 'on_hold', why: 'Customer paused it' });
  });

  it('sets a kind\'s stages, what each is to have ready, and who signs them', async () => {
    clearListsCache();
    const server = fakeServer({
      'GET /lists': { lists: [
        { key: 'launch_kinds', name: 'Kinds', entries: [{ _id: 'k1', key: 'new_tool', name: 'A new tool', isActive: true, extra: { stages: [{ key: 'trial', name: 'Trial runs', lines: ['Its PM is written'] }], functions: ['production'] } }] },
        { key: 'launch_functions', name: 'Functions', entries: [{ key: 'production', name: 'Production', isActive: true }, { key: 'quality', name: 'Quality', isActive: true }] }
      ] },
      'PUT /lists/:key/entries/:id': { _id: 'k1' }
    });
    screen.show(<KindsSetup />);
    await screen.settle();
    screen.click(screen.button('Add a stage'));
    screen.type(screen.field('Stage 2'), 'Release');
    screen.type(screen.field('Stage 2').closest('div').parentElement.querySelector('textarea'), 'The customer approved it');
    screen.click([...document.querySelectorAll('input[type="checkbox"]')].find(box => box.parentElement.textContent.includes('Quality')));
    screen.click(screen.button('Save'));
    await screen.settle();
    expect(server.sent('PUT', '/lists/launch_kinds/entries/k1')[0].body).toEqual({ extra: {
      stages: [{ key: 'trial', name: 'Trial runs', lines: ['Its PM is written'] }, { key: '', name: 'Release', lines: ['The customer approved it'] }],
      functions: ['production', 'quality']
    } });
  });
});

