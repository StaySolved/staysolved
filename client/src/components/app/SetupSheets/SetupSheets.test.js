// client/src/components/app/SetupSheets/SetupSheets.test.js
// A line's settings on screen: the window from the board (the standard and what is set
// now; change at the line, set back, make it the standard, change the standard, history,
// another sheet, copy), and the set-up page for a kind of line.

import React from 'react';

import { createScreen, fakeServer, refuse } from '../../../testUtils/screen';
import SettingsWindow from './SettingsWindow';
import SettingsSetup from './SettingsSetup';

const line = { _id: 'l1', name: 'Oven 1' };
const temp = { key: 'oven_temperature', name: 'Oven temperature', type: 'reading', unit: '°F', min: 300, max: 450, group: 'Baking', order: 0 };
const guard = { key: 'guard', name: 'Guard', type: 'choice', order: 1, options: [{ key: 'wide', name: 'Wide' }, { key: 'narrow', name: 'Narrow' }] };
const answer = (field, value, more = {}) => ({ field: field.key, name: field.name, type: field.type, value, unit: field.unit, ...more });
const sheet = (settings, more = {}) => ({
  line, kind: { name: 'Oven', sheetBy: { tooling: true, product: false } },
  for: { tooling: { _id: 't1', name: 'Die A' }, product: null, isNow: true },
  sheetId: 's1', settings, others: [], ...more
});
const atStandard = sheet([
  { ...temp, standard: answer(temp, 375), deviation: null, now: '375 °F' },
  { ...guard, standard: answer(guard, 'wide', { says: 'Wide' }), deviation: null, now: 'Wide' }
]);
const changed = sheet([
  { ...temp, standard: answer(temp, 375), deviation: { ...answer(temp, 390), standard: 375, reason: 'Pale cookies', by: { name: 'Sam Patel' }, at: '2026-11-27T10:00:00.000Z' }, now: '390 °F' },
  { ...guard, standard: null, deviation: null, now: null }
]);

const keeper = { id: 'u1', permissions: ['VIEW_PARAMETERS', 'EDIT_PARAMETERS', 'MANAGE_PARAMETERS'] };
const technician = { id: 'u2', permissions: ['VIEW_PARAMETERS', 'EDIT_PARAMETERS'] };
const operator = { id: 'u3', permissions: ['VIEW_PARAMETERS'] };

let screen;
beforeEach(() => { screen = createScreen(); });
afterEach(() => screen.close());

async function open(first, user, routes = {}) {
  const server = fakeServer({ 'GET /lines/:id/setup-sheet': first, ...routes });
  screen.show(<SettingsWindow line={line} user={user} onClose={() => {}} />);
  await screen.settle();
  return server;
}
const row = key => document.querySelector(`[data-setting="${key}"]`);
const inRow = (key, name) => [...row(key).querySelectorAll('button')].find(button => button.textContent.trim() === name);

describe('a line\'s settings window', () => {
  it('says what the sheet is for, and each setting with its limits and what is set', async () => {
    await open(atStandard, operator);
    expect(screen.text()).toContain('Settings: Oven 1');
    expect(screen.text()).toContain('Setup sheet for: Die A · what the line is on now');
    expect(screen.text()).toContain('Baking');
    expect(row('oven_temperature').textContent).toBe('Oven temperature (300 to 450 °F)375 °F');
    expect(row('guard').textContent).toBe('GuardWide');
    // Someone who only sees settings is offered nothing to change
    expect(screen.button('Change the standard')).toBeUndefined();
    expect(inRow('guard', 'Change at the line')).toBeUndefined();
  });

  it('a technician changes a value at the line with a reason, and sets it back', async () => {
    const server = await open(atStandard, technician, {
      'POST /lines/:id/setup-sheet/deviations': changed,
      'DELETE /lines/:id/setup-sheet/deviations/:field': atStandard
    });
    screen.click(inRow('oven_temperature', 'Change at the line'));
    expect(screen.button('Save the change').disabled).toBe(true);
    screen.type(screen.field('Oven temperature (°F)'), '390');
    screen.type(screen.field('Why'), 'Pale cookies');
    screen.click(screen.button('Save the change'));
    await screen.settle();
    expect(server.sent('POST', '/lines/l1/setup-sheet/deviations')[0].body).toEqual({ field: 'oven_temperature', value: '390', reason: 'Pale cookies' });
    expect(row('oven_temperature').textContent).toContain('390 °F');
    expect(row('oven_temperature').textContent).toContain('Standard: 375 °F');
    expect(row('oven_temperature').textContent).toContain('Changed by Sam Patel');
    expect(row('oven_temperature').textContent).toContain('Pale cookies');
    expect(row('guard').textContent).toContain('Not set');
    // A technician does not make it the standard
    expect(inRow('oven_temperature', 'Make it the standard')).toBeUndefined();
    screen.click(inRow('oven_temperature', 'Set back to the standard'));
    await screen.settle();
    expect(server.sent('DELETE', '/lines/l1/setup-sheet/deviations/oven_temperature')).toHaveLength(1);
    expect(row('oven_temperature').textContent).not.toContain('Standard:');
  });

  it('whoever keeps the standard makes a change the standard, or changes the standard with a reason', async () => {
    const server = await open(changed, keeper, {
      'POST /lines/:id/setup-sheet/deviations/:field/make-standard': atStandard,
      'PUT /lines/:id/setup-sheet/standard': atStandard
    });
    screen.click(inRow('oven_temperature', 'Make it the standard'));
    await screen.settle();
    expect(server.sent('POST', '/lines/l1/setup-sheet/deviations/oven_temperature/make-standard')).toHaveLength(1);

    screen.click(screen.button('Change the standard'));
    const form = document.querySelector('[data-testid="standard-form"]');
    // It opens on the standard as it is
    expect(form.querySelector('[data-field="oven_temperature"]').value).toBe('375');
    expect(form.querySelector('[data-field="guard"]').value).toBe('wide');
    screen.type(form.querySelector('[data-field="guard"]'), 'narrow');
    screen.type(screen.field('Why the standard changes'), 'Smaller pieces');
    screen.click(screen.button('Save the standard'));
    await screen.settle();
    expect(server.sent('PUT', '/lines/l1/setup-sheet/standard')[0].body).toEqual({
      tooling: 't1', product: '', answers: { oven_temperature: 375, guard: 'narrow' }, reason: 'Smaller pieces'
    });
  });

  it('shows why a change was refused', async () => {
    await open(atStandard, technician, { 'POST /lines/:id/setup-sheet/deviations': refuse(400, 'VALIDATION_ERROR', {}, 'Oven temperature: 600 °F is outside its limits (at least 300 and at most 450)') });
    screen.click(inRow('oven_temperature', 'Change at the line'));
    screen.type(screen.field('Oven temperature (°F)'), '600');
    screen.type(screen.field('Why'), 'Faster');
    screen.click(screen.button('Save the change'));
    await screen.settle();
    expect(screen.text()).toContain('600 °F is outside its limits');
  });

  it('shows the history, opens another of the line\'s sheets and copies one in', async () => {
    const other = { _id: 's2', line, ownLine: true, tooling: { _id: 't2', name: 'Die B' }, product: null, values: 2 };
    const elsewhere = { _id: 's3', line: { _id: 'l2', name: 'Oven 2' }, ownLine: false, tooling: null, product: null, values: 1 };
    const server = await open({ ...atStandard, others: [other, elsewhere] }, keeper, {
      'GET /setup-sheets/:id/history': { changes: [{ _id: 'c1', what: 'deviation', name: 'Oven temperature', from: '375 °F', to: '390 °F', reason: 'Pale cookies', by: { name: 'Sam Patel' }, at: '2026-11-27T10:00:00.000Z' }] },
      'POST /lines/:id/setup-sheet/copy': { ...atStandard, others: [other, elsewhere] }
    });
    screen.click(screen.button('History'));
    await screen.settle();
    const history = document.querySelector('[data-testid="sheet-history"]').textContent;
    expect(history).toContain('Oven temperature: 375 °F → 390 °F');
    expect(history).toContain('Changed at the line · Sam Patel');
    expect(history).toContain('Pale cookies');
    screen.click(screen.button('Back to the settings'));

    // Only this line's sheets are opened; any sheet of this kind of line can be copied from
    expect([...screen.field('Other sheets of this line').options].map(option => option.textContent)).toEqual(['Pick a sheet', 'Die B']);
    expect([...screen.field('Copy values from another sheet').options].map(option => option.textContent)).toEqual(['Pick a sheet', 'Oven 1: Die B', 'Oven 2: the line alone']);
    screen.type(screen.field('Copy values from another sheet'), 's3');
    screen.click(screen.button('Copy the values'));
    await screen.settle();
    expect(server.sent('POST', '/lines/l1/setup-sheet/copy')[0].body).toEqual({ tooling: 't1', product: '', from: 's3' });

    screen.type(screen.field('Other sheets of this line'), 's2');
    await screen.settle();
    expect(server.sent('GET', '/lines/l1/setup-sheet').pop().params).toEqual({ tooling: 't2', product: '' });
  });

  it('says so where the kind of line has no settings', async () => {
    await open(sheet([]), keeper);
    expect(screen.text()).toContain('This kind of line has no settings yet');
    expect(screen.text()).toContain('Add them in Setup > Settings.');
  });
});

describe('the set-up page for settings', () => {
  it('shows a kind of line with what its sheets are for and its settings, and saves both', async () => {
    const kind = { _id: 'k1', name: 'Oven', lines: 2, sheetBy: { tooling: true, product: false }, settings: [temp] };
    const server = fakeServer({
      'GET /setup-sheets/kinds': { kinds: [kind, { _id: 'k2', name: 'Packer', lines: 1, sheetBy: { tooling: false, product: false }, settings: [] }], types: ['number', 'reading', 'choice', 'yes_no', 'text'] },
      'PUT /setup-sheets/kinds/:id': request => ({ kind: { ...kind, ...request.body } })
    });
    screen.show(<SettingsSetup />);
    await screen.settle();
    expect([...screen.field('Kind of line').options].map(option => option.textContent)).toEqual(['Oven (2 of this kind)', 'Packer (1 of this kind)']);
    const ticks = [...document.querySelectorAll('[data-testid="settings-setup"] > label input[type="checkbox"]')];
    expect(ticks.map(tick => tick.checked)).toEqual([true, true, false]);
    expect(document.querySelector('[data-field="oven_temperature"] input[aria-label="Heading"]').value).toBe('Baking');
    expect(document.querySelector('[data-field="oven_temperature"] input[aria-label="Lowest allowed"]').value).toBe('300');
    // The kinds of answer a setting can be
    expect([...screen.field('Kind of answer').options].map(option => option.value)).toEqual(['number', 'reading', 'choice', 'yes_no', 'text']);

    screen.type(ticks[2], true);
    screen.type(document.querySelector('[data-field="oven_temperature"] input[aria-label="Highest allowed"]'), '460');
    screen.click(screen.button('Save settings'));
    await screen.settle();
    const sent = server.sent('PUT', '/setup-sheets/kinds/k1')[0].body;
    expect(sent.sheetBy).toEqual({ tooling: true, product: true });
    expect(sent.settings[0]).toMatchObject({ key: 'oven_temperature', max: '460', group: 'Baking' });
    expect(screen.text()).toContain('Settings saved');
  });
});
