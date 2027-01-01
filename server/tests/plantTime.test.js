// tests/plantTime.test.js
// Server code reads the plant's clock, not the container's (UTC in Docker): the shift Merlin
// is told about, today for target dates, and calendar days.

const tz = require('../config/timezone.config');

beforeAll(() => tz.applyFacilitySettings({ timezone: 'America/Chicago', shifts: [{ key: 'first', start: '06:00', end: '14:00' }, { key: 'second', start: '14:00', end: '22:00' }, { key: 'third', start: '22:00', end: '06:00' }] }));
afterAll(() => tz.applyFacilitySettings({ timezone: tz.DEFAULT_TIMEZONE }));

test('the current shift follows the plant\'s own hours and timezone', () => {
  // 03:30 UTC is 21:30 in Chicago (winter): second shift, 7.5 hours in
  const late = tz.currentShift(new Date('2026-11-23T03:30:00Z'));
  expect(late.key).toBe('second');
  expect(late.minutesIn).toBe(450);
  // 05:10 UTC is 23:10: third shift, which runs over midnight
  expect(tz.currentShift(new Date('2026-11-23T05:10:00Z')).key).toBe('third');
});

test('today is the plant\'s date, and a target date is the day it names', () => {
  // 03:30 UTC on the 23rd is still the 22nd in Chicago
  expect(tz.plantToday(new Date('2026-11-23T03:30:00Z'))).toBe('2026-11-22');
  expect(tz.calendarDay('2026-11-22T00:00:00.000Z')).toBe('2026-11-22');
  expect(tz.daysBetween('2026-11-22', '2026-12-06')).toBe(14);
});
