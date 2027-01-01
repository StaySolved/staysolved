// client/src/components/app/ResolutionManagement/components/UnlistedReports.test.js
// Problems reported as "something else", for the keeper of the problem list: each with the
// person's words, where and when, and made a problem: a new one, or one in the list.

import React from 'react';

import { createScreen, fakeServer } from '../../../../testUtils/screen';
import UnlistedReports from './UnlistedReports';

const problems = [{ _id: 'p1', problemName: 'Product jam' }, { _id: 'p2', problemName: 'Seal leak' }];
const reports = [
  { _id: 'i1', words: 'Grease dripping from the gearbox', line: { _id: 'l1', name: 'Line 1' }, status: 'open', reportedAt: '2026-11-27T10:00:00.000Z', reportedBy: 'Jo Carter', photos: [] },
  { _id: 'i2', words: '', line: { _id: 'l2', name: 'Line 2' }, status: 'open', reportedAt: '2026-11-27T11:00:00.000Z', reportedBy: 'Ana Ruiz', photos: ['/uploads/a.jpg'] }
];

let screen;
let named;
beforeEach(() => { screen = createScreen(); named = 0; });
afterEach(() => screen.close());

async function show(list = reports) {
  let left = list;
  const server = fakeServer({
    'GET /problems/unlisted': () => ({ reports: left }),
    'POST /problems/unlisted/:id/name': (request) => {
      left = left.filter(report => !request.url.includes(report._id));
      return { problem: { _id: 'p9', problemName: request.body.problemName || 'Seal leak' } };
    }
  });
  screen.show(<UnlistedReports problems={problems} onNamed={() => { named += 1; }} />);
  await screen.settle();
  return server;
}
const report = id => document.querySelector(`[data-report="${id}"]`);

describe('problems reported as something else', () => {
  it('shows nothing where there are none', async () => {
    await show([]);
    expect(document.querySelector('[data-testid="unlisted-reports"]')).toBeNull();
  });

  it('lists each with the person\'s words, where, who and its photos', async () => {
    await show();
    expect(screen.text()).toContain('2 problems were reported that are not in your list');
    expect(report('i1').textContent).toContain('Grease dripping from the gearbox');
    expect(report('i1').textContent).toContain('Line 1 · Jo Carter');
    expect(report('i2').textContent).toContain('(a photo, with no words)');
    expect(report('i2').querySelector('a').getAttribute('href')).toBe('/uploads/a.jpg');
    // The new problem's name starts as the person's words
    expect(report('i1').querySelector('input').value).toBe('Grease dripping from the gearbox');
  });

  it('makes one a new problem, and another one that is in the list already', async () => {
    const server = await show();
    screen.type(report('i1').querySelector('input'), 'Gearbox leak');
    screen.click(report('i1').querySelector('button'));
    await screen.settle();
    expect(server.sent('POST', '/problems/unlisted/i1/name')[0].body).toEqual({ problemName: 'Gearbox leak' });
    expect(screen.text()).toContain('It is now "Gearbox leak"');
    expect(named).toBe(1);
    expect(report('i1')).toBeNull();

    // A photo alone has no words to name it from: the button waits for a name or a pick
    expect(report('i2').querySelector('button').disabled).toBe(true);
    screen.type(report('i2').querySelector('select'), 'p2');
    screen.click(report('i2').querySelector('button'));
    await screen.settle();
    expect(server.sent('POST', '/problems/unlisted/i2/name')[0].body).toEqual({ problemId: 'p2' });
    expect(document.querySelector('[data-testid="unlisted-reports"]')).toBeNull();
  });
});
