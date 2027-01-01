// client/src/components/app/AssetManagement/tabs/ToolingTab.test.js
// The setup page for tooling: where each one is (in a line, or out with a status, a note and
// a date it is due back), put it in a line, take it out, retire it, and the plant's own
// words for where a tooling is while it is out.

import React from 'react';

import { createScreen, fakeServer } from '../../../../testUtils/screen';
import ToolingTab from './ToolingTab';

const admin = { id: 'u1', name: 'Ada Admin', permissions: ['VIEW_LINES', 'VIEW_TOOLING', 'MANAGE_TOOLING'] };
const viewer = { id: 'u2', name: 'Vic Viewer', permissions: ['VIEW_LINES', 'VIEW_TOOLING'] };
const press = { _id: 'l1', name: 'Press 1' };
const press2 = { _id: 'l2', name: 'Press 2' };
const repair = { _id: 's2', name: 'In repair', inUse: 1 };
const rack = { _id: 's1', name: 'On the rack', inUse: 0 };
const inLine = { _id: 't1', name: 'Die A', associatedLines: [press], installedIn: press, away: { status: null, note: '' }, switchedOffAt: null };
const out = { _id: 't2', name: 'Die B', associatedLines: [press2], installedIn: null, away: { status: repair, note: 'Cracked insert', dueBack: '2026-12-10T00:00:00.000Z', since: '2026-11-20T00:00:00.000Z' }, switchedOffAt: null };
const gone = { _id: 't3', name: 'Die Old', associatedLines: [], installedIn: null, away: { status: null, note: '' }, switchedOffAt: '2026-11-01T00:00:00.000Z' };

let screen;

beforeEach(() => {
  screen = createScreen();
});

afterEach(() => screen.close());

async function show(user = admin, toolings = [inLine, out, gone]) {
  const server = fakeServer({
    'GET /tooling': { toolings },
    'GET /lines': { lines: [press, press2] },
    'GET /tooling/away-statuses': { statuses: [rack, repair] }
  });
  screen.show(<ToolingTab user={user} />);
  await screen.settle();
  return server;
}
const row = name => [...document.querySelectorAll('tbody tr')].find(tr => tr.textContent.includes(name));
const inRow = (name, words) => [...row(name).querySelectorAll('button')].find(b => b.textContent.trim() === words || b.getAttribute('aria-label') === words);

describe('the setup page for tooling', () => {
  it('says where each tooling is: in a line, out with its status, note and date, or retired', async () => {
    await show();
    expect(row('Die A').textContent).toContain('In Press 1');
    expect(row('Die B').textContent).toContain('In repair');
    expect(row('Die B').textContent).toContain('Cracked insert · due back 12/10/2026');
    expect(row('Die Old').textContent).toContain('Retired');
    expect(screen.text()).toContain('In a Line1Installed now');
    expect(screen.text()).toContain('Out1On the rack, in repair, at a vendor');
  });

  it('takes a tooling out of its line, asking where it goes', async () => {
    const server = await show();
    screen.click(inRow('Die A', 'Take out'));
    expect(screen.text()).toContain('Take Die A out');
    screen.type(screen.field('Where it is'), 's1');
    screen.type(screen.field('Note (optional)'), 'For polishing');
    screen.type(screen.field('Due back (optional)'), '2026-12-05');
    screen.click([...document.querySelectorAll('[role=dialog] button')].find(b => b.textContent.trim() === 'Take out'));
    await screen.settle();
    expect(server.sent('POST', '/tooling/t1/take-out')[0].body).toEqual({ statusId: 's1', note: 'For polishing', dueBack: '2026-12-05' });
    expect(screen.text()).toContain('Saved for Die A');
    expect(document.querySelector('[role=dialog]')).toBeNull();
  });

  it('puts a tooling in a line, the lines it fits first', async () => {
    const server = await show();
    screen.click(inRow('Die B', 'Put in a line'));
    const line = screen.field('Line');
    expect([...line.options].map(o => o.text)).toEqual(['Press 2', 'Press 1']);
    screen.click([...document.querySelectorAll('[role=dialog] button')].find(b => b.textContent.trim() === 'Put in a line'));
    await screen.settle();
    expect(server.sent('POST', '/tooling/t2/install')[0].body).toEqual({ lineId: 'l2' });
    expect(screen.text()).toContain('Die B is in Press 2');
  });

  it('retires a tooling that is out, after asking; one in a line has no such button', async () => {
    const server = await show();
    expect(inRow('Die A', 'Retire Die A')).toBeUndefined();
    screen.click(inRow('Die B', 'Retire Die B'));
    expect(screen.text()).toContain('It leaves every list people pick from.');
    screen.click(screen.button('Retire'));
    await screen.settle();
    expect(server.sent('POST', '/tooling/t2/retire')).toHaveLength(1);
    screen.click(inRow('Die Old', 'Bring back Die Old'));
    await screen.settle();
    expect(server.sent('POST', '/tooling/t3/bring-back')).toHaveLength(1);
  });

  it('adds one of the plant\'s own words for where a tooling is while it is out', async () => {
    const server = await show();
    const list = document.querySelector('[data-testid="away-statuses"]');
    expect(list.textContent).toContain('In repair1 out with it');
    screen.type(screen.field('Name of a new place'), 'At the tool room');
    screen.click([...list.querySelectorAll('button')].find(b => b.textContent.trim() === 'Add'));
    await screen.settle();
    expect(server.sent('POST', '/tooling/away-statuses')[0].body).toEqual({ name: 'At the tool room' });
  });

  it('shows where each one is to someone who cannot manage tooling, with no buttons to change it', async () => {
    await show(viewer);
    expect(row('Die A').textContent).toContain('In Press 1');
    expect(inRow('Die A', 'Take out')).toBeUndefined();
    expect(inRow('Die B', 'Put in a line')).toBeUndefined();
  });
});
