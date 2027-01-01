// client/src/components/app/IssueAnalytics/IssueAnalytics.test.js
// Issue Analytics by root cause: fixes whose cause is "not known yet" are counted apart, said
// beside the chart, and left out of the causes; and whether each cause's fixes held, with the
// ones too new to judge never counted as held.

import React from 'react';

import { createScreen, fakeServer } from '../../../testUtils/screen';
import IssueAnalytics from './index';

const times = { median: 30, p90: 60, count: 3 };
const page = notKnown => ({
  summary: { issues: 9, open: 1, resolved: 8, repeatPct: 0, respond: times, fix: times, untimedCount: 0 },
  byProblem: [{ key: 'p:jam', label: 'Product jam', count: 9, fix: times, pct: 100, cumulativePct: 100 }],
  byRootCause: [{ key: 'worn_guide', label: 'Worn infeed guide', count: 4, fix: times, pct: 100, cumulativePct: 100, cameBackWithinWeek: 1 }],
  notKnownYet: { count: notKnown, fix: times },
  byLine: [], byShift: [], byCrew: [], byStation: [], top: [], heatmap: [], trend: [],
  partsWait: { issues: 0, minutes: 0, byLine: [], byProblem: [], byKind: [] },
  range: {}
});
const manager = { id: 'u3', name: 'Dan Brooks', permissions: ['VIEW_ANALYTICS'] };

// The charts measure their box; the test's page has no layout to measure
beforeAll(() => {
  global.ResizeObserver = global.ResizeObserver || class { observe() {} unobserve() {} disconnect() {} };
});

let screen;
beforeEach(() => { screen = createScreen(); });
afterEach(() => screen.close());

describe('Issue Analytics by root cause', () => {
  it('says how many fixes\' cause is not known yet, apart from the causes', async () => {
    fakeServer({ 'GET /analytics/issues': page(3) });
    screen.show(<IssueAnalytics user={manager} />, { route: '/analytics/issues?pareto=cause' });
    await screen.settle();
    expect(document.querySelector('[data-testid="not-known-yet"]').textContent).toBe('3 fixes closed with the cause "Not known yet" are left out of the causes. Correct each fix once its cause is found.');
  });

  it('says what share of the fixes held and what each cause\'s did, with the ones too new to judge', async () => {
    const answer = page(0);
    answer.summary = { ...answer.summary, cameBackDays: 7, held: { pct: 66.7, judged: 3, newer: 2 } };
    answer.byRootCause = [
      { ...answer.byRootCause[0], count: 3, cameBackWithinWeek: 1, tooNewToJudge: 1 },
      { ...answer.byRootCause[0], key: 'dirty_sensor', label: 'Dirty sensor', count: 2, cameBackWithinWeek: 0, tooNewToJudge: 1 }
    ];
    fakeServer({ 'GET /analytics/issues': answer, 'GET /analytics/issues/list': { issues: [], total: 2 } });
    screen.show(<IssueAnalytics user={manager} />, { route: '/analytics/issues?pareto=cause' });
    await screen.settle();
    expect(document.querySelector('[data-testid="held-share"]').textContent).toBe('Of the 3 fixes made 7 days ago or more, 66.7% held. 2 newer fixes are not in that share yet.');
    const rows = [...document.querySelectorAll('section[aria-label="Did it hold?"] li')].map(row => row.textContent);
    expect(rows).toEqual(['Worn infeed guide1 of 3 fixes came back within 7 days, 1 too new to judge', 'Dirty sensor2 fixes: 1 held, 1 too new to judge']);
    // The window behind a cause says the same
    screen.click(document.querySelectorAll('section[aria-label="Did it hold?"] li button')[1]);
    await screen.settle();
    expect(document.querySelector('[role="dialog"]').textContent).toContain('2 fixes: 1 held, 1 too new to judge.');
  });

  it('says it is too soon for a share while no fix is old enough', async () => {
    const answer = page(0);
    answer.summary = { ...answer.summary, cameBackDays: 7, held: { pct: null, judged: 0, newer: 4 } };
    answer.byRootCause = [{ ...answer.byRootCause[0], cameBackWithinWeek: 0, tooNewToJudge: 4 }];
    fakeServer({ 'GET /analytics/issues': answer });
    screen.show(<IssueAnalytics user={manager} />, { route: '/analytics/issues?pareto=cause' });
    await screen.settle();
    expect(document.querySelector('[data-testid="held-share"]').textContent).toBe('No fix here is 7 days old yet, so it is too soon to say what share held.');
    expect(document.querySelector('section[aria-label="Did it hold?"] li').textContent).toBe('Worn infeed guide4 fixes, too new to judge');
  });

  it('says nothing where every fix named its cause', async () => {
    fakeServer({ 'GET /analytics/issues': page(0) });
    screen.show(<IssueAnalytics user={manager} />, { route: '/analytics/issues?pareto=cause' });
    await screen.settle();
    expect(document.querySelector('[data-testid="not-known-yet"]')).toBeNull();
  });
});
