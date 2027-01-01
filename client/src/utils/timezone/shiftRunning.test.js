// client/src/utils/timezone/shiftRunning.test.js
// Which shift a moment falls in goes by the days each shift runs, as the server's stamp
// does: a day shift that runs Monday to Friday is not running on Saturday at 9, and a night
// shift that started on Thursday is still running on Friday at 3.

import { applyFacilitySettings } from '../../constants/facility';

import { getShiftForTime } from './timezoneUtils';

const shifts = [
  { key: 'first', name: 'Day shift', start: '07:00', end: '15:30', days: [1, 2, 3, 4, 5] },
  { key: 'shift-wkend1', name: 'Weekend', start: '08:00', end: '14:00', days: [0, 6] },
  { key: 'shift-night1', name: 'Nights', start: '22:00', end: '06:00', days: [1, 2, 3, 4] }
];

beforeAll(() => applyFacilitySettings({ timezone: 'America/Chicago', shifts }));
afterAll(() => applyFacilitySettings({ timezone: 'America/New_York' }));

describe('the shift a moment falls in', () => {
  // Chicago is six hours behind UTC in November; Nov 28, 2026 is a Saturday
  it('goes by the day as well as the hour', () => {
    expect(getShiftForTime('2026-11-30T15:00:00Z')).toBe('first');        // Monday 09:00
    expect(getShiftForTime('2026-11-28T15:00:00Z')).toBe('shift-wkend1'); // Saturday 09:00
    expect(getShiftForTime('2026-11-28T21:00:00Z')).toBe('unknown');      // Saturday 15:00
  });

  it('counts a night shift by the day it started', () => {
    expect(getShiftForTime('2026-11-27T09:00:00Z')).toBe('shift-night1'); // Friday 03:00, started Thursday
    expect(getShiftForTime('2026-11-28T09:00:00Z')).toBe('unknown');      // Saturday 03:00: none started Friday
  });
});
