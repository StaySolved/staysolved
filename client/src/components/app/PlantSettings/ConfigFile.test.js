// client/src/components/app/PlantSettings/ConfigFile.test.js
// The configuration as a file: offered to whoever may take it out, and saved as a file.

import React, { act } from 'react';

import { createScreen, fakeServer } from '../../../testUtils/screen';
import ConfigFile from './ConfigFile';

let screen;
let saved;
beforeEach(() => {
  screen = createScreen();
  saved = [];
  // What the browser is handed to save, in place of a real download
  window.URL.createObjectURL = (blob) => { saved.push(blob); return 'blob:test'; };
  window.URL.revokeObjectURL = () => {};
});
afterEach(() => screen.close());

describe('the configuration as a file', () => {
  it('is not offered to someone who may not take it out', async () => {
    const server = fakeServer({});
    screen.show(<ConfigFile user={{ id: 'u3', permissions: ['MANAGE_PLANT_SETTINGS'] }} />);
    await screen.settle();
    expect(document.querySelector('[data-testid="config-file"]')).toBeNull();
    expect(server.sent('GET', '/config-file')).toHaveLength(0);
  });

  it('asks the server for the file and hands it to the browser to save', async () => {
    const server = fakeServer({ 'GET /config-file': null });
    screen.show(<ConfigFile user={{ id: 'u9', permissions: ['MANAGE_CONFIG_FILE'] }} />);
    await screen.settle();
    expect(screen.text()).toContain('People, passwords, tokens, channel addresses and everything that happened are never in it.');
    screen.click(screen.button('Save the configuration as a file'));
    await screen.settle();
    expect(server.sent('GET', '/config-file')).toHaveLength(1);
    expect(saved).toHaveLength(1);
    expect(saved[0].type).toBe('application/json');
    expect(screen.text()).toContain('The file is saved');
  });

  describe('bringing one in', () => {
    const admin = { id: 'u9', permissions: ['MANAGE_CONFIG_FILE'] };
    const theirs = { kind: 'staysolved-plant-configuration', version: 1, plantName: 'The other plant', roles: [] };
    const compared = {
      from: { plantName: 'The other plant', madeAt: '2026-11-20T10:00:00.000Z', app: '1.0.0' },
      parts: [
        { key: 'settings', adds: [], changes: ['look', 'rules'], same: 4, onlyHere: [] },
        { key: 'roles', adds: ['Packer'], changes: ['Maintenance Technician'], same: 4, onlyHere: ['Cleaner'] },
        { key: 'checks', adds: ['Dock check'], changes: [], same: 9, onlyHere: [] }
      ],
      notes: ['These rules named people where the file came from, and come in naming nobody: Calls to Sam']
    };
    // A file handed to the page's file box
    const pick = async (text) => {
      const input = document.querySelector('#config-file-in');
      Object.defineProperty(input, 'files', { configurable: true, value: [{ name: 'other.json', text: () => Promise.resolve(text) }] });
      act(() => { input.dispatchEvent(new Event('change', { bubbles: true })); });
      await screen.settle();
    };

    it('says so when what was picked is not a file of the app', async () => {
      const server = fakeServer({});
      screen.show(<ConfigFile user={admin} />);
      await screen.settle();
      await pick('this is not JSON');
      expect(screen.text()).toContain('That is not a plant configuration file of this app');
      expect(server.sent('POST', '/config-file/compare')).toHaveLength(0);
    });

    it('offers the starter sets, says what the one picked is for, and sets it beside the plant like any file', async () => {
      const set = { kind: 'staysolved-plant-configuration', version: 1, plantName: '', starter: 'machine_shops', problems: [{ name: 'Machine alarm' }] };
      const server = fakeServer({
        'GET /config-file/starters': { starters: [{ key: 'tooling_lines', name: 'Lines with swapped tooling', says: 'Presses and moulding.' }, { key: 'machine_shops', name: 'Machine and fabrication shops', says: 'CNC machines, saws and welders.' }] },
        'GET /config-file/starters/:key': set,
        'POST /config-file/compare': compared
      });
      screen.show(<ConfigFile user={admin} />);
      await screen.settle();
      expect(screen.button('Set it beside my plant').disabled).toBe(true);
      screen.type(screen.field('Or start from a starter set'), 'machine_shops');
      expect(document.querySelector('[data-testid="config-starters"]').textContent).toContain('CNC machines, saws and welders.');
      // How to bring it in stays in sight once one is picked: adding leaves the set's words out
      expect(document.querySelector('[data-testid="config-starters"]').textContent).toContain('On a new install, bring it in by replacing, so its words come in too.');
      screen.click(screen.button('Set it beside my plant'));
      await screen.settle();
      expect(server.sent('GET', '/config-file/starters/machine_shops')).toHaveLength(1);
      expect(server.sent('POST', '/config-file/compare')[0].body).toEqual({ file: set });
      // It says which starter set it is (made by no plant, at no time)
      expect(document.querySelector('[data-testid="config-compared"]').textContent).toContain('The starter set "Machine and fabrication shops".');
      expect(server.sent('POST', '/config-file/apply')).toHaveLength(0);
    });

    it('sets the file beside what the plant has before anything changes', async () => {
      const server = fakeServer({ 'POST /config-file/compare': compared });
      screen.show(<ConfigFile user={admin} />);
      await screen.settle();
      await pick(JSON.stringify(theirs));
      expect(server.sent('POST', '/config-file/compare')[0].body).toEqual({ file: theirs });
      const row = key => [...document.querySelector(`[data-part="${key}"]`).querySelectorAll('td')].map(cell => cell.textContent);
      expect(document.querySelector('[data-testid="config-compared"]').textContent).toContain('From The other plant');
      expect(row('settings')).toEqual(['', 'the look, the rules', '4', '']);
      expect(row('roles')).toEqual(['Packer', 'Maintenance Technician', '4', 'Cleaner']);
      expect(document.querySelector('[data-note]').textContent).toContain('come in naming nobody: Calls to Sam');
      // Nothing is brought in by looking
      expect(server.sent('POST', '/config-file/apply')).toHaveLength(0);
    });

    it('is brought in by adding what is missing, signed, and says what was done and what was skipped', async () => {
      const server = fakeServer({
        'POST /config-file/compare': compared,
        'POST /config-file/apply': { mode: 'add', done: [{ part: 'roles', added: 1, changed: 0 }, { part: 'checks', added: 1, changed: 0 }, { part: 'lists', added: 0, changed: 0 }], skipped: ['Role Boss: a role that holds every permission is not brought in'] }
      });
      screen.show(<ConfigFile user={admin} />);
      await screen.settle();
      await pick(JSON.stringify(theirs));
      screen.click(screen.button('Add what is missing'));
      await screen.settle();
      // Signed first
      expect(server.sent('POST', '/config-file/apply')).toHaveLength(0);
      screen.type(document.querySelector('input[type="password"]'), 'Secret-1234');
      screen.click([...document.querySelectorAll('[role="dialog"] button')].pop());
      await screen.settle();
      expect(server.sent('POST', '/config-file/apply')[0].body).toMatchObject({ file: theirs, mode: 'add', signature_password: 'Secret-1234' });
      const result = document.querySelector('[data-testid="config-result"]');
      expect(result.textContent).toContain('Brought in. Roles: 1 added, 0 changed; Checks: 1 added, 0 changed');
      expect(result.querySelector('[data-skipped]').textContent).toBe('Skipped. Role Boss: a role that holds every permission is not brought in');
      expect(document.querySelector('[data-testid="config-compared"]')).toBeNull();
    });

    it('offers nothing to bring in where the file would change nothing', async () => {
      fakeServer({ 'POST /config-file/compare': { ...compared, parts: compared.parts.map(part => ({ ...part, adds: [], changes: [] })), notes: [] } });
      screen.show(<ConfigFile user={admin} />);
      await screen.settle();
      await pick(JSON.stringify(theirs));
      expect(screen.text()).toContain('The file would add nothing and change nothing.');
      expect(screen.button('Add what is missing')).toBeFalsy();
    });
  });
});
