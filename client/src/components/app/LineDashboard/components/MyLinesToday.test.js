// client/src/components/app/LineDashboard/components/MyLinesToday.test.js
// Which lines a person is on today, on the board: their usual lines until they say, what
// they say sent to the server, and "Only my lines" told to the board.

import React from 'react';

import { createScreen, fakeServer } from '../../../../testUtils/screen';
import MyLinesToday from './MyLinesToday';

const lines = [{ _id: 'l1', name: 'Line 1' }, { _id: 'l2', name: 'Line 2' }, { _id: 'l3', name: 'Line 3' }];
const one = { id: 'l1', name: 'Line 1' };
const two = { id: 'l2', name: 'Line 2' };

let screen;
let told;

beforeEach(() => {
  screen = createScreen();
  told = [];
});

afterEach(() => screen.close());

function Board() {
  const [mine, setMine] = React.useState({ ids: [], only: false });
  const keep = React.useCallback((next) => { told.push(next); setMine(next); }, []);
  return <MyLinesToday lines={lines} only={mine.only} onChange={keep} />;
}

async function show(routes) {
  const server = fakeServer(routes);
  screen.show(<Board />);
  await screen.settle();
  return server;
}
const last = () => told[told.length - 1];

describe('my lines today', () => {
  it('names the usual lines of a person who has said nothing, and tells the board', async () => {
    await show({ 'GET /users/me/lines-today': { said: false, lines: [one] } });
    expect(screen.text()).toContain('On today: Line 1');
    expect(last()).toEqual({ ids: ['l1'], only: false });
    screen.click(screen.button('On today: Line 1'));
    expect(screen.text()).toContain('These are your usual lines. Change them here for today.');
    expect(screen.button('Back to my usual lines')).toBeUndefined();
  });

  it('asks a person with no lines to say, and offers no "only mine"', async () => {
    await show({ 'GET /users/me/lines-today': { said: false, lines: [] } });
    expect(screen.button('Say which lines you are on today')).toBeDefined();
    expect(screen.button('Only my lines')).toBeUndefined();
  });

  it('"Only my lines" narrows the board, and widens it again', async () => {
    await show({ 'GET /users/me/lines-today': { said: true, lines: [one, two] } });
    screen.click(screen.button('Only my lines'));
    expect(last()).toEqual({ ids: ['l1', 'l2'], only: true });
    expect(screen.button('Only my lines').getAttribute('aria-pressed')).toBe('true');
    screen.click(screen.button('Only my lines'));
    expect(last().only).toBe(false);
  });

  it('goes back to the usual lines, where the person had said something for today', async () => {
    const server = await show({
      'GET /users/me/lines-today': { said: true, lines: [two] },
      'DELETE /users/me/lines-today': { said: false, lines: [one] }
    });
    screen.click(screen.button('On today: Line 2'));
    expect(screen.text()).toContain('This holds for today.');
    screen.click(screen.button('Back to my usual lines'));
    await screen.settle();
    expect(server.sent('DELETE', '/users/me/lines-today')).toHaveLength(1);
    expect(screen.text()).toContain('On today: Line 1');
    expect(last().ids).toEqual(['l1']);
  });
});
