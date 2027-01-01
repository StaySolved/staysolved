// client/src/components/app/IssueAnalytics/config/issueAnalyticsConfig.test.js

import i18n from '../../../../i18n';
import { heldSays, toApiParams, getRangeDates, FILTER_DEFAULTS, TRIAL_RUNS } from './issueAnalyticsConfig';

describe('what Issue Analytics asks the server for', () => {
  it('leaves the trial runs out unless they are what is asked for', () => {
    expect(toApiParams({ ...FILTER_DEFAULTS, range: '7' })).not.toHaveProperty('runs');
    expect(toApiParams({ ...FILTER_DEFAULTS, range: '7', runs: TRIAL_RUNS })).toMatchObject({ runs: 'trial' });
    // Anything else in the address is not passed on
    expect(toApiParams({ ...FILTER_DEFAULTS, range: '7', runs: 'every' })).not.toHaveProperty('runs');
  });

  it('sends the line, station and shift only when they are picked', () => {
    expect(Object.keys(toApiParams({ ...FILTER_DEFAULTS, range: '7' })).sort()).toEqual(['endDate', 'startDate']);
    expect(toApiParams({ ...FILTER_DEFAULTS, range: '7', line: 'm1', shift: 'first' })).toMatchObject({ lineId: 'm1', shift: 'first' });
  });

  it('waits for both dates of a custom range', () => {
    expect(toApiParams({ ...FILTER_DEFAULTS, range: 'custom', from: '2026-11-01' })).toBeNull();
  });

  it('turns a custom range into the plant\'s midnights, its last day included', () => {
    // (the plant of the tests is in New York, whose clocks went back on Nov 1, 2026)
    expect(getRangeDates({ range: 'custom', from: '2026-11-01', to: '2026-11-07' }))
      .toEqual({ startDate: '2026-11-01T04:00:00.000Z', endDate: '2026-11-08T05:00:00.000Z' });
    // An end before its start, or a day that isn't one, is no range
    expect(getRangeDates({ range: 'custom', from: '2026-11-07', to: '2026-11-01' })).toBeNull();
    expect(getRangeDates({ range: 'custom', from: 'soon', to: '2026-11-01' })).toBeNull();
  });
});

describe('whether a root cause\'s fixes held', () => {
  const says = fixes => heldSays(i18n.getFixedT('en', 'analytics'), fixes);

  it('says how many came back, and that the others held', () => {
    expect(says({ count: 4, cameBack: 1, tooNew: 0, days: 7 })).toBe('1 of 4 fixes came back within 7 days');
    expect(says({ count: 4, cameBack: 0, tooNew: 0, days: 7 })).toBe('4 fixes, all held');
  });

  it('never says a fix held while it could still come back', () => {
    expect(says({ count: 4, cameBack: 1, tooNew: 2, days: 14 })).toBe('1 of 4 fixes came back within 14 days, 2 too new to judge');
    expect(says({ count: 4, cameBack: 0, tooNew: 1, days: 7 })).toBe('4 fixes: 3 held, 1 too new to judge');
    expect(says({ count: 1, cameBack: 0, tooNew: 1, days: 7 })).toBe('1 fix, too new to judge');
  });
});
