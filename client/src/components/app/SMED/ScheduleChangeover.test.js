// client/src/components/app/SMED/ScheduleChangeover.test.js
// Scheduling a changeover: what the line holds now is said, not picked (the plant's tree
// knows it), and what it goes to is picked from the toolings that fit the line and sent as
// the toolings themselves, never as names.

import React from 'react';

import { createScreen, fakeServer } from '../../../testUtils/screen';
import { applyFacilitySettings, FACILITY_TIMEZONE } from '../../../constants/facility';
import ScheduleChangeover from './ScheduleChangeover';

const planner = { id: 'u1', name: 'Maria Lopez', permissions: ['MANAGE_SMED', 'EXECUTE_SMED'] };
const dieA = { _id: 't1', name: 'Die A' };
const dieB = { _id: 't2', name: 'Die B' };
const kinds = [
  { _id: 'k1', name: 'Changeover', kind: 'between', targetMinutes: null, changeovers: 4 },
  { _id: 'k2', name: 'Coil change', kind: 'inside', targetMinutes: 15, changeovers: 0 }
];

let screen;

beforeEach(() => {
  screen = createScreen();
});

afterEach(() => screen.close());

async function show(inLine = [dieA]) {
  const server = fakeServer({
    'GET /lines': { lines: [{ _id: 'm1', name: 'Line 1' }, { _id: 'm2', name: 'Line 2' }] },
    'GET /tooling/line/:id': { toolings: [dieA, dieB] },
    'GET /changeovers/lines/:id/current-tooling': { currentToolings: inLine },
    'GET /changeovers/kinds': { kinds },
    'GET /lines/:id/tooling-with-products': { toolings: [], products: [{ _id: 'pr1', productName: 'Oat Cookie' }, { _id: 'pr2', productName: 'Oat Mini', beingIntroduced: true }] },
    'POST /changeovers/kinds': {},
    'POST /changeovers': { changeover: { changeoverId: 'CHG-1' } }
  });
  screen.show(<ScheduleChangeover user={planner} />);
  await screen.settle();
  return server;
}
const pickLine = async (id) => {
  // The select that offers the lines
  screen.type([...document.querySelectorAll('select')].find(select => [...select.options].some(option => option.value === 'm1')), id);
  await screen.settle();
};
const inLineNow = () => document.querySelector('[data-testid="in-line-now"]').textContent;

describe('scheduling a changeover', () => {
  it('says what the line holds now, and sends the toolings it goes to by id', async () => {
    const server = await show();
    // Nothing is said about a line before one is picked
    expect(document.querySelector('[data-testid="in-line-now"]')).toBeNull();
    await pickLine('m1');
    expect(inLineNow()).toBe('Die A');
    // What it comes from is not a field: nothing to pick there
    expect(document.querySelectorAll('[role="combobox"]')).toHaveLength(1);

    screen.click(document.querySelector('[role="combobox"]'));
    screen.click([...document.querySelectorAll('[role="option"]')].find(option => option.textContent.trim() === 'Die B'));
    screen.click(screen.button('Schedule Changeover'));
    await screen.settle();

    const sent = server.sent('POST', '/changeovers')[0].body;
    // Its kind is the plant's changeover to the next run until another is picked; no target said
    expect(Object.keys(sent).sort()).toEqual(['kindId', 'lineId', 'scheduledStart', 'toToolingIds']);
    expect(sent).toMatchObject({ lineId: 'm1', toToolingIds: ['t2'], kindId: 'k1' });
    expect(screen.text()).toContain('Changeover scheduled successfully');
  });

  it('a line that holds nothing is a new setup', async () => {
    await show([]);
    await pickLine('m2');
    expect(inLineNow()).toBe('No current tooling (new setup)');
  });

  it('a kind brings its meaning and its target time; one inside a run names no tooling', async () => {
    const server = await show();
    await pickLine('m1');
    expect(screen.text()).toContain('To the next run: what the line makes changes.');
    screen.type(screen.field('Kind of changeover'), 'k2');
    expect(screen.text()).toContain('Inside a run: the line carries on with what it was making.');
    expect(screen.field('Target time (minutes)').value).toBe('15');
    screen.type(screen.field('Target time (minutes)'), '20');
    screen.click(screen.button('Schedule Changeover'));
    await screen.settle();
    expect(server.sent('POST', '/changeovers')[0].body).toMatchObject({ lineId: 'm1', toToolingIds: [], kindId: 'k2', targetMinutes: 20 });
  });

  it('says what the line makes after it, as a run is said; it starts when the changeover is completed', async () => {
    const server = await show();
    // Nothing to say about a line before one is picked
    expect(document.querySelector('[data-testid="next-run"]')).toBeNull();
    await pickLine('m1');
    const next = document.querySelector('[data-testid="next-run"]');
    expect(next.textContent).toContain('What the line makes after it');
    screen.click([...next.querySelectorAll('label')].find(label => label.textContent.trim() === 'Oat Cookie').querySelector('input'));
    screen.type(next.querySelector('#next-run-number'), 'WO-12');
    screen.click(screen.button('Schedule Changeover'));
    await screen.settle();
    expect(server.sent('POST', '/changeovers')[0].body.next).toEqual({ number: 'WO-12', productIds: ['pr1'] });
  });

  it('what is still being introduced goes on as a trial run', async () => {
    const server = await show();
    await pickLine('m1');
    const next = document.querySelector('[data-testid="next-run"]');
    screen.click([...next.querySelectorAll('label')].find(label => label.textContent.includes('Oat Mini')).querySelector('input'));
    expect(next.textContent).toContain('What you ticked is still being introduced, so this is a trial run.');
    screen.click(screen.button('Schedule Changeover'));
    await screen.settle();
    expect(server.sent('POST', '/changeovers')[0].body.next).toEqual({ number: '', productIds: ['pr2'], trial: true });
  });

  it('a changeover inside a run says nothing about what is next', async () => {
    const server = await show();
    await pickLine('m1');
    screen.type(document.querySelector('#next-run-number'), 'WO-13');
    screen.type(screen.field('Kind of changeover'), 'k2');
    expect(document.querySelector('[data-testid="next-run"]')).toBeNull();
    screen.click(screen.button('Schedule Changeover'));
    await screen.settle();
    expect(server.sent('POST', '/changeovers')[0].body).not.toHaveProperty('next');
  });

  it('reads the start time as the plant\'s clock, on a device set to another timezone', async () => {
    // A plant far from wherever this test runs: the field shows its clock, an hour or so from
    // now, and that moment is what is sent (read as the device's clock it was hours off, and
    // on a device west of the plant the form refused it as already past)
    const was = FACILITY_TIMEZONE;
    applyFacilitySettings({ timezone: 'Pacific/Kiritimati' });
    try {
      const server = await show();
      await pickLine('m1');
      screen.click(screen.button('Schedule Changeover'));
      await screen.settle();
      const ahead = new Date(server.sent('POST', '/changeovers')[0].body.scheduledStart) - Date.now();
      expect(ahead).toBeGreaterThan(0);
      expect(ahead).toBeLessThanOrEqual(60 * 60 * 1000);
    } finally {
      applyFacilitySettings({ timezone: was });
    }
  });

  it('keeps the plant\'s kinds of changeover where one is picked: each with what it is, its target and its use', async () => {
    const server = await show();
    const list = document.querySelector('[data-testid="changeover-kinds"]');
    expect(list.textContent).toContain('Coil change');
    expect(list.textContent).toContain('Inside a run');
    expect(list.textContent).toContain('target 15 min');
    expect(list.textContent).toContain('4 changeovers');
    screen.type(screen.field('Name of a new kind'), 'Wash-down');
    screen.type(list.querySelector('form select'), 'inside');
    screen.type(screen.field('Target, min'), '30');
    screen.click([...list.querySelectorAll('button')].find(button => button.textContent.trim() === 'Add'));
    await screen.settle();
    expect(server.sent('POST', '/changeovers/kinds')[0].body).toEqual({ name: 'Wash-down', kind: 'inside', targetMinutes: 30 });
  });
});
