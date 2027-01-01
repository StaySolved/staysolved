// client/src/components/app/AssetManagement/tabs/LinesTab.test.js
// The setup page for lines: each line with its kind and area, the form's kind and place,
// and Retire and Bring back.

import React from 'react';

import { createScreen, fakeServer, refuse } from '../../../../testUtils/screen';
import LinesTab from './LinesTab';

const admin = { id: 'u1', name: 'Ada Admin', permissions: ['VIEW_LINES', 'MANAGE_LINES'] };
const bakery = { _id: 'a1', name: 'Bakery' };
const oven = { _id: 'l1', name: 'Oven 1', kind: { _id: 'k1', name: 'Line' }, parent: 'a1', area: bakery, adminRank: 1, switchedOffAt: null };
const wrapper = { _id: 'l2', name: 'Wrapper 1', kind: { _id: 'k2', name: 'Wrapper' }, parent: 'p1', area: null, adminRank: 2, switchedOffAt: null };
const old = { _id: 'l3', name: 'Old Line', kind: { _id: 'k1', name: 'Line' }, parent: 'p1', area: null, adminRank: null, switchedOffAt: '2026-11-20T10:00:00.000Z' };
const choices = {
  kinds: [{ _id: 'k1', name: 'Line' }, { _id: 'k2', name: 'Wrapper' }],
  places: [{ _id: 'p1', name: 'StaySolved Test Co.', path: 'StaySolved Test Co.' }, { _id: 'a1', name: 'Bakery', path: 'StaySolved Test Co. > Bakery' }],
  defaultPlace: 'p1'
};

let screen;

beforeEach(() => {
  screen = createScreen();
});

afterEach(() => screen.close());

async function show(routes = {}, lines = [oven, wrapper, old], offered = choices) {
  let list = lines;
  const server = fakeServer({
    'GET /lines': () => ({ lines: list }),
    'GET /lines/choices': offered,
    'POST /lines': request => ({ _id: 'new', ...request.body }),
    'POST /lines/:id/retire': (request) => {
      list = list.map(line => (request.url.includes(line._id) ? { ...line, switchedOffAt: '2026-11-26T08:00:00.000Z' } : line));
      return {};
    },
    'POST /lines/:id/bring-back': (request) => {
      list = list.map(line => (request.url.includes(line._id) ? { ...line, switchedOffAt: null } : line));
      return {};
    },
    ...routes
  });
  screen.show(<LinesTab user={admin} />);
  await screen.settle();
  return server;
}
// (The test plant has not picked its own word for a line, so the screens say "line".)
const retired = () => document.querySelector('[data-testid="retired-lines"]');

describe('the setup page for lines', () => {
  it('asks for the retired lines too, and lists them apart from the ones in use', async () => {
    const server = await show();
    expect(server.calls.find(call => call.url === '/lines' && call.method === 'GET')).toBeTruthy();
    expect(screen.text()).toContain('Oven 1Line · Bakery');
    expect(screen.text()).toContain('Wrapper 1Wrapper');
    expect(retired().textContent).toContain('Old Line');
    expect(retired().textContent).toContain('Retired');
    // A retired line has no place in the order
    expect(screen.button('Retire Old Line')).toBeUndefined();
  });

  it('retires a line after asking, and brings one back', async () => {
    const server = await show();
    screen.click(screen.button('Retire Wrapper 1'));
    expect(screen.text()).toContain('It leaves the board and every list people pick from.');
    expect(server.sent('POST', '/lines/l2/retire')).toHaveLength(0);
    screen.click(screen.button('Retire'));
    await screen.settle();
    expect(server.sent('POST', '/lines/l2/retire')).toHaveLength(1);
    expect(retired().textContent).toContain('Wrapper 1');
    expect(screen.text()).toContain('Wrapper 1 is retired');

    const row = [...retired().querySelectorAll('li')].find(item => item.textContent.includes('Old Line'));
    screen.click(row.querySelector('button'));
    await screen.settle();
    expect(server.sent('POST', '/lines/l3/bring-back')).toHaveLength(1);
    expect(retired().textContent).not.toContain('Old Line');
    expect(screen.button('Retire Old Line')).toBeTruthy();
  });

  it('says why a line cannot be retired', async () => {
    await show({ 'POST /lines/:id/retire': refuse(409, 'CONFLICT', { reason: 'RETIRE_HAS_OPEN_ISSUES' }, '"Oven 1" has an issue that is not closed. Close it first, then retire.') });
    screen.click(screen.button('Retire Oven 1'));
    screen.click(screen.button('Retire'));
    await screen.settle();
    expect(screen.text()).toContain('"Oven 1" has an issue that is not closed. Close it first, then retire.');
    expect(retired().textContent).not.toContain('Oven 1');
  });

  it('adds a line of a kind, in a place: the plant by default', async () => {
    const server = await show();
    expect(screen.field('Kind of line').value).toBe('k1');
    expect(screen.field('Where it is').value).toBe('p1');
    screen.type(screen.field('Line Name'), 'Wrapper 2');
    screen.type(screen.field('Kind of line'), 'k2');
    screen.type(screen.field('Where it is'), 'a1');
    screen.click(screen.button('Add Line'));
    await screen.settle();
    expect(server.sent('POST', '/lines')[0].body).toMatchObject({ name: 'Wrapper 2', typeId: 'k2', parentId: 'a1' });
  });

  it('asks for no kind where the plant has one, and for no place where the tree has none', async () => {
    const server = await show({}, [oven], { kinds: [choices.kinds[0]], places: [], defaultPlace: null });
    expect(screen.field('Kind of line')).toBeUndefined();
    expect(screen.field('Where it is')).toBeUndefined();
    screen.type(screen.field('Line Name'), 'Line 2');
    screen.click(screen.button('Add Line'));
    await screen.settle();
    const sent = server.sent('POST', '/lines')[0].body;
    expect(sent.name).toBe('Line 2');
    expect('parentId' in sent || 'typeId' in sent).toBe(false);
  });
});
