// client/src/components/app/PlantSettings/Look.test.js
// Plant Settings > Look: the accent colour with what a button in it looks like, a refusal
// said on the page, the plant's default for light or dark.

import React from 'react';

import { createScreen, fakeServer, refuse } from '../../../testUtils/screen';
import Look from './Look';

let screen;
beforeEach(() => { screen = createScreen(); });
afterEach(() => screen.close());

describe('the plant\'s look', () => {
  it('shows a button in the colour typed, and saves it', async () => {
    const server = fakeServer({ 'PUT /plant-settings/look': { look: { accent: '#0a7d4f', mode: 'system', logo: '' } } });
    screen.show(<Look />);
    await screen.settle();
    // Nothing to save, and no sample, until what is typed is a colour
    expect(screen.button('Save the colour').disabled).toBe(true);
    screen.type(screen.field('Accent colour'), '#0a7');
    expect(document.querySelector('[data-testid="look-swatch"]')).toBeNull();
    screen.type(screen.field('Accent colour'), '#0A7D4F');
    expect(document.querySelector('[data-testid="look-swatch"]').textContent).toBe('A button in this colour');
    screen.click(screen.button('Save the colour'));
    await screen.settle();
    expect(server.sent('PUT', '/plant-settings/look')[0].body).toEqual({ accent: '#0A7D4F' });
    expect(screen.text()).toContain('Saved');
  });

  it('says why a colour was refused', async () => {
    fakeServer({ 'PUT /plant-settings/look': refuse(400, 'VALIDATION_ERROR', {}, 'That colour could not be read on a light or a dark screen. Pick one that is neither very light nor very dark.') });
    screen.show(<Look />);
    await screen.settle();
    screen.type(screen.field('Accent colour'), '#ffe600');
    screen.click(screen.button('Save the colour'));
    await screen.settle();
    expect(screen.text()).toContain('That colour could not be read on a light or a dark screen.');
  });

  it('sets light or dark for a screen nobody has chosen on, and offers the app\'s own colour back', async () => {
    const server = fakeServer({ 'PUT /plant-settings/look': { look: { accent: '', mode: 'dark', logo: '' } } });
    screen.show(<Look />, { plant: { look: { accent: '#1a73e8', mode: 'system', logo: '' } } });
    await screen.settle();
    expect(screen.field('Accent colour').value).toBe('#1a73e8');
    screen.type(screen.field('Light or dark, for a screen nobody has chosen on'), 'dark');
    await screen.settle();
    expect(server.sent('PUT', '/plant-settings/look')[0].body).toEqual({ mode: 'dark' });
    screen.click(screen.button('Use the app\'s own colour'));
    await screen.settle();
    expect(server.sent('PUT', '/plant-settings/look')[1].body).toEqual({ accent: '' });
  });
});
