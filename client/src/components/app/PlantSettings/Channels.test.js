// client/src/components/app/PlantSettings/Channels.test.js
// The plant's own channels: what is set and where from, a channel set in the app, a test sent.

import React from 'react';

import { createScreen, fakeServer } from '../../../testUtils/screen';
import Channels from './Channels';

const admin = { id: 'u9', name: 'Admin', permissions: ['MANAGE_TELL_CHANNELS'] };
const channels = [
  { name: 'slack', set: true, from: 'server', fields: [{ field: 'url', optional: false, shows: 'https:/...x9Kd' }] },
  { name: 'teams', set: false, from: null, fields: [{ field: 'url', optional: false, shows: null }] },
  { name: 'webhook', set: true, from: 'app', fields: [{ field: 'url', optional: false, shows: 'https:/...hook' }, { field: 'secret', optional: true, shows: '***' }] },
  { name: 'telegram', set: false, from: null, fields: [{ field: 'token', optional: false, shows: null }, { field: 'chat', optional: false, shows: null }] }
];

let screen;
beforeEach(() => { screen = createScreen(); });
afterEach(() => screen.close());
const card = name => document.querySelector(`[data-channel="${name}"]`);
const press = (name, words) => screen.click([...card(name).querySelectorAll('button')].find(button => button.textContent.trim() === words));

describe('the plant\'s own channels', () => {
  it('are shown only to whoever may set them', async () => {
    const server = fakeServer({ 'GET /tell/channels': { channels } });
    screen.show(<Channels user={{ id: 'u3', permissions: ['MANAGE_TELL_RULES', 'MANAGE_PLANT_SETTINGS'] }} />);
    await screen.settle();
    expect(document.querySelector('[data-testid="channels"]')).toBeNull();
    expect(server.sent('GET', '/tell/channels')).toHaveLength(0);
  });

  it('say whether each is set and where from, with the address masked', async () => {
    fakeServer({ 'GET /tell/channels': { channels } });
    screen.show(<Channels user={admin} />);
    await screen.settle();
    expect(card('slack').textContent).toContain('Set on the server');
    expect(card('slack').textContent).toContain('Address: https:/...x9Kd');
    expect(card('teams').textContent).toContain('Not set');
    expect(card('webhook').textContent).toContain('Set in the app');
    // Only a channel that is set can be tested; only one set in the app can go back to the server's
    expect([...card('teams').querySelectorAll('button')].map(button => button.textContent.trim())).toEqual(['Set it']);
    expect([...card('webhook').querySelectorAll('button')].map(button => button.textContent.trim())).toEqual(['Set it', 'Send a test', 'Use the server\'s setting']);
  });

  it('a channel is set in the app, and a test says whether it went', async () => {
    const server = fakeServer({
      'GET /tell/channels': { channels },
      'PUT /tell/channels/:name': { channels: channels.map(one => (one.name === 'telegram' ? { ...one, set: true, from: 'app', fields: [{ field: 'token', shows: '123:abc...wxyz' }, { field: 'chat', shows: '***' }] } : one)) },
      'POST /tell/channels/:name/test': { ok: false, why: 'Telegram did not take the message' }
    });
    screen.show(<Channels user={admin} />);
    await screen.settle();
    press('telegram', 'Set it');
    screen.type(screen.field('Bot token'), '123:abcdefghijkl');
    screen.type(screen.field('Group id'), '-100200');
    screen.click(screen.button('Save the channel'));
    await screen.settle();
    expect(server.sent('PUT', '/tell/channels/telegram')[0].body).toEqual({ token: '123:abcdefghijkl', chat: '-100200' });
    expect(card('telegram').textContent).toContain('Set in the app');
    press('telegram', 'Send a test');
    await screen.settle();
    expect(document.querySelector('[data-tested="telegram"]').textContent).toBe('The test did not go: Telegram did not take the message');
  });
});
