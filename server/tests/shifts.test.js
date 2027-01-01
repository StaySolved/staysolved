// tests/shifts.test.js
// Any shift setup, by key: a shift keeps the key it was
// given when it was added, wherever it is moved, whatever it is renamed or re-timed to. Each
// issue keeps the shift and shift date it was reported in, with the shift's name as it was.
// A shift has a paid length.

const { startTestApp, stopTestApp, createAdminAgent, createAgentWithPermissions } = require('./helpers/testApp');
const { createLine, reportIssue, expectStatus } = require('./helpers/fixtures');
const tz = require('../config/timezone.config');
const Issue = require('../models/Issue');
const User = require('../models/User');

let app;
let agent;
let line;
const save = shifts => agent.put('/api/plant-settings/plant').send({ plantName: 'Shift Plant', timezone: 'America/Chicago', shifts });
const saved = res => (res.body.data.settings || res.body.data).shifts;
const says = shifts => shifts.map(s => `${s.key} ${s.name} ${s.start}-${s.end}`);

beforeAll(async () => {
  app = await startTestApp();
  agent = await createAdminAgent(app);
  line = await createLine(agent, 'Line Shifts');
});
afterAll(async () => {
  tz.applyFacilitySettings({});
  await stopTestApp();
});

test('a new install has three shifts, each with a key of its own and paid for all of its length', async () => {
  const { shifts } = (await agent.get('/api/plant-settings')).body.data.settings;
  // No name of the plant's own yet: each person sees their language's name for it
  expect(says(shifts)).toEqual(['first  08:00-16:00', 'second  16:00-00:00', 'third  00:00-08:00']);
  expect(shifts.map(s => s.paidMinutes)).toEqual([480, 480, 480]);
  expect(tz.SHIFTS.first.name).toBe('First Shift');
});

test('two 12-hour shifts starting at 6:30, weekdays only for one of them', async () => {
  const shifts = saved(await expectStatus(await save([
    { key: 'first', name: 'Days', start: '06:30', end: '18:30', days: [1, 2, 3, 4, 5] },
    { key: 'second', name: 'Nights', start: '18:30', end: '06:30' }
  ]), 200));
  expect(says(shifts)).toEqual(['first Days 06:30-18:30', 'second Nights 18:30-06:30']);
  expect(shifts[0].days).toEqual([1, 2, 3, 4, 5]);
  expect(tz.SHIFT_KEYS).toEqual(['first', 'second']);
  // 03:00 in Chicago belongs to the night that started the evening before
  expect(tz.shiftAt(new Date('2026-11-23T09:00:00Z'))).toEqual({ key: 'second', name: 'Nights', date: '2026-11-22' });
  expect(tz.shiftAt(new Date('2026-11-23T12:31:00Z'))).toEqual({ key: 'first', name: 'Days', date: '2026-11-23' });
  // The last shift that finished (the Shift Report opens on it): a Monday evening, the day's
  // Days; a Saturday afternoon, with no Days on Saturday, the night that started on Friday
  expect(tz.lastFinishedShift(new Date('2026-11-24T02:00:00Z'))).toEqual({ key: 'first', name: 'Days', date: '2026-11-23' });
  expect(tz.lastFinishedShift(new Date('2026-11-28T21:00:00Z'))).toEqual({ key: 'second', name: 'Nights', date: '2026-11-27' });
});

test('a shift the plant adds is given a key, and putting it first moves no other shift\'s key', async () => {
  const shifts = saved(await expectStatus(await save([
    { name: 'Early', start: '04:00', end: '06:30' },
    { key: 'first', name: 'Days', start: '06:30', end: '18:30' },
    { key: 'second', name: 'Nights', start: '18:30', end: '04:00' }
  ]), 200));
  const early = shifts[0].key;
  expect(early).toMatch(/^shift-[a-z0-9]{6}$/);
  expect(shifts.map(s => s.key)).toEqual([early, 'first', 'second']);
  expect(tz.shiftAt(new Date('2026-11-23T12:31:00Z')).key).toBe('first');
  // Saved again in another order, renamed and re-timed: every shift is still itself
  const again = saved(await expectStatus(await save([
    { key: 'second', name: 'Night crew', start: '19:00', end: '04:00' },
    { key: early, name: 'Early', start: '04:00', end: '06:30' },
    { key: 'first', name: 'Days', start: '06:30', end: '19:00' }
  ]), 200));
  expect(says(again)).toEqual(['second Night crew 19:00-04:00', `${early} Early 04:00-06:30`, 'first Days 06:30-19:00']);
  // The name, timezone and language saved without shifts leave them as they are
  await expectStatus(await agent.put('/api/plant-settings/plant').send({ plantName: 'Shift Plant', timezone: 'America/Chicago' }), 200);
  expect(tz.SHIFT_KEYS).toEqual(['second', early, 'first']);
});

test('a shift has a paid length: all of it unless the plant says less, never more', async () => {
  const shifts = saved(await expectStatus(await save([
    { key: 'first', name: 'Days', start: '06:00', end: '14:30', paidMinutes: 480 },
    { key: 'second', name: 'Nights', start: '14:30', end: '23:00' }
  ]), 200));
  expect(shifts.map(s => s.paidMinutes)).toEqual([480, 510]);
  expect(tz.SHIFTS.first).toMatchObject({ lengthMinutes: 510, paidMinutes: 480 });
  await expectStatus(await save([{ key: 'first', name: 'Days', start: '06:00', end: '14:30', paidMinutes: 511 }]), 400);
  await expectStatus(await save([{ key: 'first', name: 'Days', start: '06:00', end: '14:30', paidMinutes: 0 }]), 400);
});

test('one shift a day leaves the rest of the day outside any shift', async () => {
  await expectStatus(await save([{ key: 'first', start: '07:00', end: '15:30' }]), 200);
  expect(tz.shiftAt(new Date('2026-11-23T14:00:00Z')).key).toBe('first'); // 08:00
  expect(tz.shiftAt(new Date('2026-11-23T23:00:00Z'))).toMatchObject({ key: null, name: null }); // 17:00
});

// A shift's days were saved and shown, and the stamp went by the time of day alone: a
// Saturday morning was stamped with a day shift that runs Monday to Friday
test('a shift that runs only on some days is running only on those days', async () => {
  await expectStatus(await save([
    { key: 'first', name: 'Day shift', start: '07:00', end: '15:30', days: [1, 2, 3, 4, 5] },
    { name: 'Weekend', start: '08:00', end: '14:00', days: [0, 6] },
    { name: 'Nights', start: '22:00', end: '06:00', days: [1, 2, 3, 4] }
  ]), 200);
  const at = utc => { const { name, date } = tz.shiftAt(new Date(utc)); return [name, date]; };
  // Chicago is six hours behind UTC in November. Nov 28, 2026 is a Saturday.
  expect(at('2026-11-30T15:00:00Z')).toEqual(['Day shift', '2026-11-30']); // Monday 09:00
  expect(at('2026-11-28T15:00:00Z')).toEqual(['Weekend', '2026-11-28']);   // Saturday 09:00
  expect(at('2026-11-28T21:00:00Z')).toEqual([null, '2026-11-28']);        // Saturday 15:00: the day shift's hours, not its day
  // A night that started on Thursday is still running on Friday at 3; nothing started on Friday night
  expect(at('2026-11-27T09:00:00Z')).toEqual(['Nights', '2026-11-26']);    // Friday 03:00
  expect(at('2026-11-28T09:00:00Z')).toEqual([null, '2026-11-28']);        // Saturday 03:00
  expect(tz.currentShift(new Date('2026-11-28T15:00:00Z')).name).toBe('Weekend');
  // Back to one shift, for the tests that follow
  await expectStatus(await save([{ key: 'first', start: '07:00', end: '15:30' }]), 200);
});

test('what is refused: overlap, bad times, too many, a new shift with no name, a key the plant does not have, a key twice', async () => {
  const day = { key: 'first', start: '06:00', end: '14:00' };
  await expectStatus(await save([day, { name: 'Late', start: '13:00', end: '22:00' }]), 400);
  await expectStatus(await save([{ key: 'first', start: '6am', end: '14:00' }]), 400);
  await expectStatus(await save(Array.from({ length: 13 }, (_, i) => ({ name: `S${i}`, start: `${String(i).padStart(2, '0')}:00`, end: `${String(i + 1).padStart(2, '0')}:00` }))), 400);
  await expectStatus(await save([day, { start: '14:00', end: '22:00' }]), 400);
  // Nobody makes up a key: a shift is added without one and is given its own
  const invented = await expectStatus(await save([day, { key: 'weekend', name: 'Weekend', start: '14:00', end: '22:00' }]), 400);
  expect(invented.body.message).toMatch(/not one of the plant's shifts/);
  await expectStatus(await save([day, { ...day, start: '14:00', end: '22:00' }]), 400);
  expect(tz.SHIFT_KEYS).toEqual(['first']);
});

test('an issue keeps the shift it was reported in, by key and by name, when the plant moves, renames or removes its shifts', async () => {
  const [a, b] = saved(await expectStatus(await save([
    { key: 'first', name: 'A crew', start: '00:00', end: '12:00' },
    { name: 'B crew', start: '12:00', end: '00:00' }
  ]), 200));
  const id = (r => (r.body.data.issue || r.body.data)._id)(await expectStatus(await reportIssue(agent, line._id, { description: 'Belt slip' }), 201));
  const before = await Issue.findById(id).lean();
  const now = tz.shiftAt(new Date());
  expect(before).toMatchObject({ shiftKey: now.key, shiftName: now.name });
  expect(before.shiftDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  const mine = before.shiftKey === a.key ? a : b;
  const other = mine === a ? b : a;
  const byShift = async () => (await expectStatus(await agent.get('/api/analytics/issues').query({ range: '7' }), 200)).body.data.byShift;

  // The two swap places and hours, and the issue's shift is renamed: the issue stays with its shift
  await expectStatus(await save([
    { key: other.key, name: other.name, start: mine.start, end: mine.end },
    { key: mine.key, name: 'Renamed', start: other.start, end: other.end }
  ]), 200);
  expect(await Issue.findById(id).lean()).toMatchObject({ shiftKey: mine.key, shiftName: mine.name });
  expect((await byShift()).find(s => s.key === mine.key)).toMatchObject({ label: 'Renamed', count: 1 });

  // Its shift is removed: the chart still counts it, under the name the shift had when it was reported
  await expectStatus(await save([{ key: other.key, name: other.name, start: '00:00', end: '12:00' }, { name: 'New', start: '12:00', end: '00:00' }]), 200);
  const after = await byShift();
  expect(after.find(s => s.key === mine.key)).toMatchObject({ label: mine.name, count: 1, removed: true });
  expect(after.filter(s => !s.removed).map(s => s.label)).toEqual([other.name, 'New']);
  expect(after.reduce((sum, s) => sum + s.count, 0)).toBe(1);
});

test('a shift people are on is not removed until they are moved, and a person\'s shift is one of the plant\'s', async () => {
  // (whichever shift the test before left first: which one it removed goes by the time of day)
  const [day, late] = saved(await expectStatus(await save([
    { key: tz.SHIFT_KEYS[0], name: 'Day', start: '06:00', end: '14:00' },
    { name: 'Late', start: '14:00', end: '22:00' }
  ]), 200));
  await createAgentWithPermissions(app, ['VIEW_LINES'], { email: 'late@test.local', roleKey: 'late_person' });
  const person = await User.findOne({ email: 'late@test.local' });
  expect((await agent.put(`/api/users/${person._id}`).send({ shift: 'made-up' })).status).toBe(400);
  await expectStatus(await agent.put(`/api/users/${person._id}`).send({ shift: late.key }), 200);

  const refused = await expectStatus(await save([{ key: day.key, name: 'Day', start: '06:00', end: '14:00' }]), 400);
  expect(refused.body.message).toBe('1 person is on Late. Move them to another shift before removing it.');
  expect(tz.SHIFT_KEYS).toEqual([day.key, late.key]);

  await expectStatus(await agent.put(`/api/users/${person._id}`).send({ shift: day.key }), 200);
  await expectStatus(await save([{ key: day.key, name: 'Day', start: '06:00', end: '14:00' }]), 200);
  expect(tz.SHIFT_KEYS).toEqual([day.key]);
});

test('a shift leaves a note for the next one, kept by the shift\'s key with its name as it was', async () => {
  const [day, late] = saved(await expectStatus(await save([
    { key: tz.SHIFT_KEYS[0], name: 'Day', start: '06:00', end: '14:00' },
    { name: 'Late', start: '14:00', end: '22:00' }
  ]), 200));
  const where = { date: '2026-11-22', shift: late.key };
  expect((await expectStatus(await agent.get('/api/shift-handover').query(where), 200)).body.data.handover).toBeNull();
  await expectStatus(await agent.put('/api/shift-handover').send({ ...where, note: 'Line 2 oven running on one burner; parts due at 9.' }), 200);
  await expectStatus(await agent.put('/api/shift-handover').send({ ...where, note: 'Line 2 oven fixed at 21:40.' }), 200);
  const { handover } = (await agent.get('/api/shift-handover').query(where)).body.data;
  expect(handover.note).toBe('Line 2 oven fixed at 21:40.');
  expect(handover.writtenBy).toBeTruthy();
  expect(await require('../models/ShiftHandover').findOne({ shiftKey: late.key }).lean()).toMatchObject({ shiftName: 'Late', shiftDate: '2026-11-22' });
  await expectStatus(await agent.get('/api/shift-handover').query({ date: 'yesterday', shift: late.key }), 400);
  // A note is written for one of the plant's shifts
  await expectStatus(await agent.put('/api/shift-handover').send({ date: '2026-11-22', shift: 'made-up', note: 'x' }), 400);
  // With the shift removed, the note it left can still be read
  await expectStatus(await save([{ key: day.key, name: 'Day', start: '06:00', end: '14:00' }]), 200);
  expect((await expectStatus(await agent.get('/api/shift-handover').query(where), 200)).body.data.handover.note).toBe('Line 2 oven fixed at 21:40.');
});
