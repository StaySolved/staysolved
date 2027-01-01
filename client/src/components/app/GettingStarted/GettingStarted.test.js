// client/src/components/app/GettingStarted/GettingStarted.test.js
// The new plant's wizard: its steps in words, and the kind of plant, where a starter set is
// set beside the plant (and nothing else of the configuration file is shown) or skipped.

import React from 'react';

import { createScreen, fakeServer } from '../../../testUtils/screen';
import GettingStarted from './index';

const admin = { id: 'u1', permissions: ['MANAGE_PLANT_SETTINGS', 'MANAGE_CONFIG_FILE', 'MANAGE_LINES'] };

let screen;
beforeEach(() => { screen = createScreen(); });
afterEach(() => screen.close());

describe('the new plant\'s wizard', () => {
  it('names its steps, and offers the starter sets alone for the kind of plant', async () => {
    const server = fakeServer({
      'GET /lines': { lines: [] },
      'GET /config-file/starters': { starters: [{ key: 'filling_packaging', name: 'Filling and packaging', says: 'Fillers, cappers and labellers.' }] },
      'GET /config-file/starters/:key': { kind: 'staysolved-plant-configuration', version: 1, starter: 'filling_packaging' },
      'POST /config-file/compare': { from: { plantName: '' }, parts: [{ key: 'problems', adds: ['Jam at the infeed'], changes: [], same: 0, onlyHere: [] }], notes: [] }
    });
    screen.show(<GettingStarted user={admin} />);
    await screen.settle();
    const tabs = [...document.querySelectorAll('[role="tab"]')].map(tab => tab.textContent.replace(/^\d+\s*/, ''));
    // (the plant's word for a line: the test screen's plant keeps the starting word)
    expect(tabs).toEqual(['Plant', 'Kind of plant', 'Wording', 'Lines', 'Done']);

    screen.click([...document.querySelectorAll('[role="tab"]')][1]);
    await screen.settle();
    expect(screen.text()).toContain('What kind of plant is it?');
    // Only the starter sets: no saving the file, no file box
    expect(document.querySelector('#config-file-in')).toBeNull();
    expect(screen.text()).not.toContain('Save the configuration as a file');
    screen.type(screen.field('Start from a starter set'), 'filling_packaging');
    screen.click(screen.button('Set it beside my plant'));
    await screen.settle();
    expect(server.sent('POST', '/config-file/compare')).toHaveLength(1);
    expect(document.querySelector('[data-part="problems"]').textContent).toContain('Jam at the infeed');

    // Skipped, it goes on to the words
    screen.click(screen.button('Skip for now'));
    await screen.settle();
    expect(document.querySelector('[role="tab"][aria-selected="true"]').textContent).toContain('Wording');
  });
});
