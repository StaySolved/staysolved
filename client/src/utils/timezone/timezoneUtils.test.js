// client/src/utils/timezone/timezoneUtils.test.js
// The plant's time comes from the browser's own Intl: a day starts at the plant's midnight,
// a day on is a calendar day on across the change to and from summer time, and a time typed
// in the plant means the plant's clock whatever the browser's timezone. Every answer is a
// fixed UTC moment, so the browser's own timezone can't make these pass.

import { applyFacilitySettings } from '../../constants/facility';

import {
  addDays, plantMidnight, plantDay, startOfPlantWeek, convertESTInputToUTC, formatUTCForESTInput,
  formatUTCForESTDateInput, formatInEST, formatInESTDateOnly, getTimezoneAbbreviation, getTodayInEST,
  getCurrentESTDate, isTodayEST, daysBetweenEST, lastFinishedShift
} from './timezoneUtils';

const inZone = (zone, run) => {
  applyFacilitySettings({ timezone: zone });
  try { run(); } finally { applyFacilitySettings({ timezone: 'America/New_York' }); }
};

afterEach(() => vi.useRealTimers());

describe('a plant day starts at the plant\'s midnight', () => {
  it('in New York, as summer time starts in March and ends in November', () => inZone('America/New_York', () => {
    expect(plantMidnight('2026-03-08').toISOString()).toBe('2026-03-08T05:00:00.000Z');
    expect(plantMidnight(addDays('2026-03-08', 1)).toISOString()).toBe('2026-03-09T04:00:00.000Z');
    expect(plantMidnight('2026-11-01').toISOString()).toBe('2026-11-01T04:00:00.000Z');
    expect(plantMidnight(addDays('2026-11-01', 1)).toISOString()).toBe('2026-11-02T05:00:00.000Z');
  }));

  it('in Berlin, as summer time starts in March and ends in October', () => inZone('Europe/Berlin', () => {
    expect(plantMidnight('2026-03-29').toISOString()).toBe('2026-03-28T23:00:00.000Z');
    expect(plantMidnight(addDays('2026-03-29', 1)).toISOString()).toBe('2026-03-29T22:00:00.000Z');
    expect(plantMidnight('2026-10-25').toISOString()).toBe('2026-10-24T22:00:00.000Z');
    expect(plantMidnight(addDays('2026-10-25', 1)).toISOString()).toBe('2026-10-25T23:00:00.000Z');
  }));

  it('a day on is a calendar day on, over a month and a year', () => {
    expect(addDays('2026-02-28', 1)).toBe('2026-03-01');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
  });
});

describe('a moment\'s day in the plant', () => {
  it('is the plant\'s calendar day, not the browser\'s or UTC\'s', () => {
    inZone('America/New_York', () => {
      expect(plantDay('2026-11-25T03:00:00Z')).toBe('2026-11-24');
      expect(formatUTCForESTDateInput('2026-11-25T03:00:00Z')).toBe('2026-11-24');
      expect(formatInEST('2026-11-25T03:00:00Z', 'YYYY-MM-DD')).toBe('2026-11-24');
      expect(formatInESTDateOnly('2026-11-25T03:00:00Z')).toBe('11/24/2026');
      expect(formatUTCForESTInput('2026-11-25T03:05:00Z')).toBe('2026-11-24T22:05');
      expect(formatInEST('2026-11-25T03:05:00Z')).toBe('11/24/2026 10:05 PM EST');
    });
    inZone('Europe/Berlin', () => expect(plantDay('2026-11-25T03:00:00Z')).toBe('2026-11-25'));
  });

  it('counts whole calendar days, across a change of the clocks', () => inZone('America/New_York', () => {
    expect(daysBetweenEST('2026-03-07T17:00:00Z', '2026-03-09T03:59:00Z')).toBe(1);
    expect(daysBetweenEST('2026-10-31T17:00:00Z', '2026-11-03T04:00:00Z')).toBe(2);
  }));

  it('starts the plant\'s week on its own first day', () => {
    applyFacilitySettings({ timezone: 'America/New_York', weekStartsOn: 1 });
    expect(startOfPlantWeek('2026-11-25T12:00:00Z')).toBe('2026-11-23');
    applyFacilitySettings({ timezone: 'America/New_York', weekStartsOn: 0 });
    expect(startOfPlantWeek('2026-11-25T12:00:00Z')).toBe('2026-11-22');
    applyFacilitySettings({ timezone: 'America/New_York' });
  });
});

describe('a time typed in the plant', () => {
  it('means the plant\'s clock', () => inZone('America/Chicago', () => {
    expect(convertESTInputToUTC('2026-11-25T08:30')).toBe('2026-11-25T14:30:00.000Z');
    expect(convertESTInputToUTC('2026-11-25', true)).toBe('2026-11-25T18:00:00.000Z');
    expect(convertESTInputToUTC('2026-11-25T08:30:00Z')).toBe('2026-11-25T08:30:00.000Z');
    expect(convertESTInputToUTC('not a date')).toBeNull();
  }));

  it('skips forward over the hour the clock skips, and takes the first of an hour it shows twice', () => {
    inZone('America/New_York', () => {
      expect(convertESTInputToUTC('2026-03-08T02:30')).toBe('2026-03-08T07:30:00.000Z');
      expect(convertESTInputToUTC('2026-11-01T01:30')).toBe('2026-11-01T05:30:00.000Z');
    });
    inZone('Europe/Berlin', () => {
      expect(convertESTInputToUTC('2026-03-29T02:30')).toBe('2026-03-29T01:30:00.000Z');
      expect(convertESTInputToUTC('2026-10-25T02:30')).toBe('2026-10-25T00:30:00.000Z');
    });
  });

  it('comes back as it was typed', () => inZone('Europe/Berlin', () => {
    expect(formatUTCForESTInput(convertESTInputToUTC('2026-07-01T23:45'))).toBe('2026-07-01T23:45');
  }));
});

describe('today in the plant', () => {
  it('runs from its midnight to the moment before the next', () => inZone('America/New_York', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-01T15:00:00Z'));
    expect(getCurrentESTDate()).toBe('2026-11-01');
    expect(getTodayInEST().startISO).toBe('2026-11-01T04:00:00.000Z');
    expect(getTodayInEST().endISO).toBe('2026-11-02T04:59:59.999Z');
    expect(isTodayEST('2026-11-02T04:30:00Z')).toBe(true);
    expect(isTodayEST('2026-11-02T05:30:00Z')).toBe(false);
  }));

  it('names the zone as the plant knows it', () => {
    inZone('America/New_York', () => {
      expect(getTimezoneAbbreviation('2026-01-15T12:00:00Z')).toBe('EST');
      expect(getTimezoneAbbreviation('2026-07-15T12:00:00Z')).toBe('EDT');
    });
    inZone('Europe/Berlin', () => {
      expect(getTimezoneAbbreviation('2026-01-15T12:00:00Z')).toBe('CET');
      expect(getTimezoneAbbreviation('2026-07-15T12:00:00Z')).toBe('CEST');
    });
    inZone('Europe/London', () => {
      expect(getTimezoneAbbreviation('2026-01-15T12:00:00Z')).toBe('GMT');
      expect(getTimezoneAbbreviation('2026-07-15T12:00:00Z')).toBe('BST');
    });
  });

  it('finds the shift that ended last', () => {
    applyFacilitySettings({
      timezone: 'America/Chicago',
      shifts: [
        { key: 'first', start: '07:00', end: '15:30', days: [1, 2, 3, 4, 5] },
        { key: 'shift-night1', start: '22:00', end: '06:00', days: [1, 2, 3, 4] }
      ]
    });
    // Monday Nov 30, 2026, 17:00 in Chicago: Monday's day shift ended at 15:30
    expect(lastFinishedShift(new Date('2026-11-30T23:00:00Z'))).toEqual({ shift: 'first', date: '2026-11-30' });
    // Monday 05:00: no shift ran over the weekend, so the last to end was Friday's day shift
    expect(lastFinishedShift(new Date('2026-11-30T11:00:00Z'))).toEqual({ shift: 'first', date: '2026-11-27' });
    applyFacilitySettings({ timezone: 'America/New_York' });
  });
});
