// client/src/components/app/LineDetailsModal/RunStrip.test.js
// What a line is making, in its window: said in one line, started and ended in two taps by
// whoever may, a lot noted, the next one planned and started, a past run corrected with a
// reason; and an issue says what the line was making when it was reported.

import React from 'react';

import { createScreen, fakeServer } from '../../../testUtils/screen';
import { formatUTCForESTInput } from '../../../utils/timezone/timezoneUtils';
import LineDetailsModal from './index';

const line = { _id: 'm1', name: 'Line 1' };
const lead = { id: 'u1', name: 'Dan Brooks', permissions: ['VIEW_LINES', 'MANAGE_RUNS'] };
const tech = { id: 'u2', name: 'Luis Ortega', permissions: ['VIEW_LINES'] };
const cookie = { _id: 'pr1', productName: 'Oat Cookie' };
const wafer = { _id: 'pr2', productName: 'Wafer' };
// Still being introduced: it runs only as a trial run
const mini = { _id: 'pr3', productName: 'Oat Mini', beingIntroduced: true };
const NAMES = { pr1: 'Oat Cookie', pr2: 'Wafer', pr3: 'Oat Mini' };
const open = { _id: 'r1', state: 'open', number: 'WO-881', products: [{ product: 'pr1', name: 'Oat Cookie', revision: 'B' }], startedAt: '2026-11-26T14:05:00.000Z', lots: [], startedBy: { name: 'Dan Brooks' } };
const ended = { _id: 'r0', state: 'ended', number: 'WO-880', products: [{ product: 'pr2', name: 'Wafer', revision: '' }], startedAt: '2026-11-25T14:00:00.000Z', endedAt: '2026-11-26T14:00:00.000Z', corrections: [], startedBy: { name: 'Priya Shah' } };

let screen;

beforeEach(() => {
  screen = createScreen();
});

afterEach(() => screen.close());

/** Open the window; `runs` is what the server says the line is making, and it follows what is done */
async function show(user, runs = {}, issues = []) {
  let now = { run: null, held: null, next: null, past: [], ...runs };
  const server = fakeServer({
    'GET /problems': { problems: [{ _id: 'p1', problemName: 'Product jam', isActive: true }] },
    'GET /lines/:id/issues': { issues, problemCounts: [] },
    'GET /lines/:id/tooling-with-products': { toolings: [], products: [cookie, wafer, mini] },
    'GET /runs/line/:id': () => now,
    'POST /runs': (request) => {
      const made = { _id: 'r9', state: request.body.planned ? 'next' : 'open', number: request.body.number || '', lots: [], trial: Boolean(request.body.trial),
        products: (request.body.productIds || []).map(id => ({ product: id, name: NAMES[id], revision: '' })), startedAt: '2026-11-26T15:00:00.000Z' };
      if (request.body.planned) now = { ...now, next: made };
      // A trial run puts the open run on hold; any other start ends it
      else if (made.trial && now.run && !now.run.trial) now = { ...now, held: { ...now.run, state: 'held' }, run: made };
      else now = { ...now, run: made, past: now.run ? [now.run, ...now.past] : now.past };
      return made;
    },
    // When a trial run ends, the run it held carries on
    'POST /runs/:id/end': () => {
      now = { ...now, past: [{ ...now.run, state: 'ended' }, ...now.past], run: now.held ? { ...now.held, state: 'open' } : null, held: null };
      return {};
    },
    'POST /runs/:id/start': () => { now = { ...now, run: { ...now.next, state: 'open', lots: [] }, next: null }; return {}; },
    'POST /runs/:id/lots': (request) => { now = { ...now, run: { ...now.run, lots: [{ at: '2026-11-26T15:30:00.000Z', note: request.body.note }] } }; return {}; },
    'PUT /runs/:id': () => ({}),
    'DELETE /runs/:id': () => { now = { ...now, next: null }; return {}; }
  });
  screen.show(<LineDetailsModal line={line} onClose={() => {}} user={user} />);
  await screen.settle();
  await screen.settle();
  return server;
}
const strip = () => document.querySelector('[data-testid="run-strip"]');
const tick = name => [...document.querySelectorAll('label')].find(label => label.textContent.trim() === name).querySelector('input');
const inWindow = words => [...document.querySelectorAll('[role=dialog] button')].reverse().find(b => b.textContent.trim() === words);

describe('what a line is making, in its window', () => {
  it('says nothing to someone who cannot start a run while there is nothing to say', async () => {
    await show(tech);
    expect(strip()).toBeNull();
  });

  it('says what the line is making to everyone, with buttons only for whoever may start and end runs', async () => {
    await show(tech, { run: open });
    expect(strip().textContent).toContain('Making: Oat Cookie · WO-881');
    expect(strip().querySelector('button')).toBeNull();
    screen.close();
    screen = createScreen();
    await show(lead, { run: open });
    expect([...strip().querySelectorAll('button')].map(b => b.textContent.trim() || b.getAttribute('aria-label'))).toEqual(['Note a lot', 'End', 'Correct Oat Cookie · WO-881', 'Start another']);
  });

  it('starts a run in two taps: what it makes, then Start now', async () => {
    const server = await show(lead);
    expect(strip().textContent).toContain('Nobody has said what this line is making.');
    screen.click(screen.button('Start a run'));
    expect(inWindow('Start now').disabled).toBe(true);
    screen.click(tick('Oat Cookie'));
    screen.type(screen.field('Number (a job, a batch, a work order)'), 'WO-900');
    screen.click(inWindow('Start now'));
    await screen.settle();
    expect(server.sent('POST', '/runs')[0].body).toEqual({ lineId: 'm1', number: 'WO-900', productIds: ['pr1'] });
    expect(strip().textContent).toContain('Making: Oat Cookie · WO-900');
    expect(screen.text()).toContain('Run started');
    // The window closed when it was saved
    expect(inWindow('Start now')).toBeUndefined();
  });

  // The plant's own word for a line is in the sentence (a new plant says "line")
  it('a job shop types a number and ticks nothing', async () => {
    const server = await show(lead);
    screen.click(screen.button('Start a run'));
    // Products are offered here; the hint to tick them shows only while there are some
    expect(screen.text()).toContain('Tick what it makes, type a number, or both.');
    screen.type(screen.field('Number (a job, a batch, a work order)'), 'JOB 17');
    screen.click(inWindow('Start now'));
    await screen.settle();
    expect(server.sent('POST', '/runs')[0].body).toEqual({ lineId: 'm1', number: 'JOB 17', productIds: [] });
    expect(strip().textContent).toContain('Making: JOB 17');
  });

  // Where the plant asks why a run starts before the line's first piece is accepted
  it('asks why a run starts while the first piece waits; planning one is not asked', async () => {
    const planned = { _id: 'r5', state: 'next', number: 'WO-902', products: [], lots: [] };
    const server = await show(lead, { firstPiece: { _id: 'c1', name: 'First piece' }, next: planned });
    screen.click(screen.button('Start a run'));
    expect(screen.text()).toContain('The first piece (First piece) is not accepted yet. Say why the line runs before it is.');
    screen.type(screen.field('Number (a job, a batch, a work order)'), 'WO-901');
    expect(inWindow('Start now').disabled).toBe(true);
    // Planning one is not asked
    expect(inWindow('Plan as next').disabled).toBe(false);
    screen.type(screen.field('Why it runs before the first piece'), 'Order ships at noon');
    screen.click(inWindow('Start now'));
    await screen.settle();
    expect(server.sent('POST', '/runs')[0].body).toEqual({ lineId: 'm1', number: 'WO-901', productIds: [], firstPieceReason: 'Order ships at noon' });
  });

  it('asks the same beside a planned run, and sends it as the run starts', async () => {
    const planned = { _id: 'r5', state: 'next', number: 'WO-902', products: [], lots: [] };
    const server = await show(lead, { firstPiece: { _id: 'c1', name: 'First piece' }, next: planned });
    expect(screen.button('Start it').disabled).toBe(true);
    screen.type(screen.field('Why it runs before the first piece'), 'Sorting at the end');
    screen.click(screen.button('Start it'));
    await screen.settle();
    expect(server.sent('POST', '/runs/r5/start')[0].body).toEqual({ firstPieceReason: 'Sorting at the end' });
  });

  it('notes a lot on the open run, and ends it', async () => {
    const server = await show(lead, { run: open });
    screen.click(screen.button('Note a lot'));
    screen.type(screen.field('The new coil, roll or material lot'), 'Flour lot 4471');
    screen.click(screen.button('Save'));
    await screen.settle();
    expect(server.sent('POST', '/runs/r1/lots')[0].body).toEqual({ note: 'Flour lot 4471' });
    expect(strip().textContent).toContain('Last lot noted: Flour lot 4471');
    screen.click(screen.button('End'));
    await screen.settle();
    expect(server.sent('POST', '/runs/r1/end')).toHaveLength(1);
    expect(strip().textContent).toContain('Nobody has said what this line is making.');
  });

  it('plans what is next, and starts it when its time comes', async () => {
    const server = await show(lead, { run: open });
    screen.click(screen.button('Start another'));
    expect(screen.text()).toContain('Starting now ends the run that is open.');
    screen.click(tick('Wafer'));
    screen.click(inWindow('Plan as next'));
    await screen.settle();
    expect(server.sent('POST', '/runs')[0].body).toEqual({ lineId: 'm1', number: '', productIds: ['pr2'], planned: true });
    expect(strip().textContent).toContain('Next: Wafer');
    screen.click(screen.button('Start it'));
    await screen.settle();
    expect(server.sent('POST', '/runs/r9/start')).toHaveLength(1);
    expect(strip().textContent).toContain('Making: Wafer');
    expect(strip().textContent).not.toContain('Next:');
  });

  it('lists what the line made, and corrects a past run with a reason', async () => {
    const server = await show(lead, { past: [ended] });
    screen.click(screen.button('Past runs'));
    expect(screen.text()).toContain('What Line 1 made');
    expect(screen.text()).toContain('Wafer · WO-880');
    screen.click(screen.button('Correct Wafer · WO-880'));
    expect(tick('Wafer').checked).toBe(true);
    screen.click(tick('Wafer'));
    screen.click(tick('Oat Cookie'));
    expect(inWindow('Save the correction').disabled).toBe(true);
    screen.type(screen.field('Why it is corrected'), 'Wrong product ticked');
    screen.click(inWindow('Save the correction'));
    await screen.settle();
    expect(server.sent('PUT', '/runs/r0')[0].body).toEqual({ number: 'WO-880', productIds: ['pr1'], reason: 'Wrong product ticked' });
  });

  it('moves when a past run started, and sends only the time that was changed', async () => {
    const server = await show(lead, { past: [ended] });
    screen.click(screen.button('Past runs'));
    screen.click(screen.button('Correct Wafer · WO-880'));
    expect(screen.field('Started').value).toBe(formatUTCForESTInput(ended.startedAt));
    expect(screen.field('Ended').value).toBe(formatUTCForESTInput(ended.endedAt));
    screen.type(screen.field('Started'), '2026-11-25T08:30');
    screen.type(screen.field('Why it is corrected'), 'It started before anyone said');
    screen.click(inWindow('Save the correction'));
    await screen.settle();
    const sent = server.sent('PUT', '/runs/r0')[0].body;
    expect(Object.keys(sent).sort()).toEqual(['number', 'productIds', 'reason', 'startedAt']);
    expect(formatUTCForESTInput(sent.startedAt)).toBe('2026-11-25T08:30');
  });

  it('corrects the run that is open: what it makes, and no end to move', async () => {
    const server = await show(lead, { run: open });
    screen.click(screen.button('Correct Oat Cookie · WO-881'));
    expect(screen.text()).toContain('Correct: Oat Cookie · WO-881');
    expect(screen.field('Started').value).toBe(formatUTCForESTInput(open.startedAt));
    expect(document.getElementById('run-ended')).toBeNull();
    screen.type(screen.field('Number (a job, a batch, a work order)'), 'WO-882');
    screen.type(screen.field('Why it is corrected'), 'Typed the wrong order');
    screen.click(inWindow('Save the correction'));
    await screen.settle();
    expect(server.sent('PUT', '/runs/r1')[0].body).toEqual({ number: 'WO-882', productIds: ['pr1'], reason: 'Typed the wrong order' });
  });

  it('a trial run is a tick: the open run goes on hold, and carries on when the trial ends', async () => {
    const server = await show(lead, { run: open });
    screen.click(screen.button('Start another'));
    expect(screen.text()).toContain('Starting now ends the run that is open.');
    screen.click(tick('This is a trial run'));
    expect(screen.text()).toContain('Starting now puts the run that is open on hold. It carries on when the trial run ends.');
    screen.type(screen.field('Number (a job, a batch, a work order)'), 'TRY-1');
    screen.click(inWindow('Start now'));
    await screen.settle();
    expect(server.sent('POST', '/runs')[0].body).toEqual({ lineId: 'm1', number: 'TRY-1', productIds: [], trial: true });
    expect(strip().textContent).toContain('Trial run: TRY-1');
    expect(strip().textContent).toContain('On hold: Oat Cookie · WO-881. It carries on when the trial run ends.');
    screen.click(screen.button('End'));
    await screen.settle();
    expect(strip().textContent).toContain('Making: Oat Cookie · WO-881');
    expect(strip().textContent).not.toContain('On hold');
  });

  it('what is still being introduced runs only as a trial run: ticking it ticks the box, and the box stays', async () => {
    const server = await show(lead);
    screen.click(screen.button('Start a run'));
    expect(screen.text()).toContain('Oat Mini (being introduced)');
    expect(tick('This is a trial run').checked).toBe(false);
    screen.click([...document.querySelectorAll('label')].find(label => label.textContent.includes('Oat Mini')).querySelector('input'));
    expect(tick('This is a trial run').checked).toBe(true);
    expect(tick('This is a trial run').disabled).toBe(true);
    expect(screen.text()).toContain('What you ticked is still being introduced, so this is a trial run.');
    screen.click(inWindow('Start now'));
    await screen.settle();
    expect(server.sent('POST', '/runs')[0].body).toEqual({ lineId: 'm1', number: '', productIds: ['pr3'], trial: true });
    expect(strip().textContent).toContain('Trial run: Oat Mini');
  });

  it('during a changeover the line makes nothing, and the strip says why and what comes after', async () => {
    const changeover = { changeoverId: 'CHG-1', kind: { name: 'Changeover' }, toToolings: [{ tooling: 't2', name: 'Die B' }], nextRun: { number: 'WO-12', products: [{ name: 'Wafer' }], trial: false } };
    await show(tech, { changeover });
    expect(strip().textContent).toContain('Nobody has said what this line is making.');
    expect(document.querySelector('[data-testid="strip-changeover"]').textContent).toBe('Changeover in progress → Die B Then: Wafer · WO-12.');
    screen.close();
    screen = createScreen();
    // One that names no tooling is said by its kind, and says nothing about what is next
    await show(tech, { run: open, changeover: { changeoverId: 'CHG-2', kind: { name: 'Cleaning' }, toToolings: [], nextRun: { number: '', products: [] } } });
    expect(document.querySelector('[data-testid="strip-changeover"]').textContent).toBe('Cleaning in progress');
  });

  it('with a tooling in the line that is still being introduced, a run is a trial run: the box is ticked and stays', async () => {
    const server = await show(lead, { introducing: [{ _id: 't9', name: 'Die New' }] });
    screen.click(screen.button('Start a run'));
    expect(tick('This is a trial run').checked).toBe(true);
    expect(tick('This is a trial run').disabled).toBe(true);
    expect(screen.text()).toContain('Die New in this line is still being introduced, so this is a trial run.');
    screen.type(screen.field('Number (a job, a batch, a work order)'), 'TRY-9');
    screen.click(inWindow('Start now'));
    await screen.settle();
    expect(server.sent('POST', '/runs')[0].body).toEqual({ lineId: 'm1', number: 'TRY-9', productIds: [], trial: true });
  });

  it('a past trial run is tagged, and whether an ended run was a trial can be corrected', async () => {
    const server = await show(lead, { past: [{ ...ended, _id: 'r7', number: 'TRY-0', trial: true }, ended] });
    screen.click(screen.button('Past runs'));
    expect(screen.text()).toContain('Wafer · TRY-0 · Trial run');
    screen.click(screen.button('Correct Wafer · WO-880'));
    screen.click(tick('This is a trial run'));
    screen.type(screen.field('Why it is corrected'), 'It was a trial');
    screen.click(inWindow('Save the correction'));
    await screen.settle();
    expect(server.sent('PUT', '/runs/r0')[0].body).toEqual({ number: 'WO-880', productIds: ['pr2'], trial: true, reason: 'It was a trial' });
  });

  it('the run that is open is not asked whether it is a trial: that is said at the start', async () => {
    await show(lead, { run: open });
    screen.click(screen.button('Correct Oat Cookie · WO-881'));
    expect([...document.querySelectorAll('label')].some(label => label.textContent.trim() === 'This is a trial run')).toBe(false);
  });

  it('an issue reported during a trial run says so', async () => {
    const jam = { _id: 'i2', description: 'Product jam', status: 'open', createdAt: new Date().toISOString(), createdBy: { _id: 'u1', name: 'Ben Ito' },
      line: 'm1', workNotes: [], recurrences: [], toolings: [], trial: true, run: { number: 'TRY-1', products: [], trial: true } };
    await show(tech, {}, [jam]);
    expect(screen.text()).toContain('Reported during a trial run: TRY-1');
  });

  it('an issue says what the line was making when it was reported', async () => {
    const jam = { _id: 'i1', description: 'Product jam', status: 'open', createdAt: new Date().toISOString(), createdBy: { _id: 'u1', name: 'Ben Ito' },
      line: 'm1', workNotes: [], recurrences: [], toolings: [], run: { number: 'WO-881', products: [{ name: 'Oat Cookie' }] } };
    await show(tech, {}, [jam]);
    expect(screen.text()).toContain('Reported while making: Oat Cookie · WO-881');
  });
});
