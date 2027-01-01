// client/src/components/app/AboutInstall/AboutInstall.test.js
// About this install: what it uses, where data leaves it, what can no longer be read, every
// token, the last backup; and the TEST strip a test copy shows.

import React from 'react';

import { createScreen, fakeServer, refuse } from '../../../testUtils/screen';
import AboutInstall from './index';

const quiet = {
  version: '1.0.0', testCopy: false, demo: false, database: 'plant', storage: 'disk', ai: { on: false, own: false }, email: false,
  channels: [{ name: 'slack', set: false }, { name: 'teams', set: false }], leaves: [], unreadable: [], tokens: [], backup: { known: false }, administrators: 1
};
const busy = {
  ...quiet, testCopy: true, storage: 's3', ai: { on: true, own: false }, email: true, administrators: 2,
  channels: [{ name: 'slack', set: true }, { name: 'teams', set: false }],
  leaves: ['ai_provider', 'storage_s3', 'channels', 'email', 'connector'],
  unreadable: [{ what: 'channel', name: 'teams' }],
  tokens: [
    { _id: 'k1', kind: 'api', person: 'Dan Brooks', label: 'Monthly report', lastUsedAt: null, expiresAt: '2099-01-01T00:00:00.000Z', revokedAt: null },
    { _id: 'k2', kind: 'connector', person: 'Jo Carter', label: '', lastUsedAt: '2026-11-20T10:00:00.000Z', expiresAt: null, revokedAt: '2026-11-21T10:00:00.000Z' },
    { _id: 'k3', kind: 'api', person: 'Sam Patel', label: 'Old', lastUsedAt: null, expiresAt: '2020-01-01T00:00:00.000Z', revokedAt: null }
  ],
  backup: { known: true, at: null }
};

let screen;
beforeEach(() => { screen = createScreen(); });
afterEach(() => screen.close());
const cell = row => document.querySelector(`[data-row="${row}"] td`).textContent;

describe('about this install', () => {
  it('says what a quiet install uses, that nothing leaves it, and to add a second administrator', async () => {
    fakeServer({ 'GET /install/about': quiet });
    screen.show(<AboutInstall />);
    await screen.settle();
    expect(document.querySelector('h1').textContent).toBe('About this install');
    expect(cell('storage')).toBe('On this server\'s disk');
    expect(cell('ai')).toBe('Off: no AI is set up');
    expect(cell('channels')).toBe('Not set up');
    expect(document.querySelector('[data-testid="install-leaves"]').textContent).toContain('Nowhere');
    expect(document.querySelector('[data-one-administrator]')).not.toBeNull();
    expect(document.querySelector('[data-testid="install-backup"]').textContent).toContain('The app does not know');
    expect(document.querySelector('[data-testid="install-tokens"]').textContent).toContain('There are no tokens.');
  });

  it('names each place data leaves, a secret that can no longer be read, and where each token stands', async () => {
    fakeServer({ 'GET /install/about': busy });
    screen.show(<AboutInstall />);
    await screen.settle();
    expect(screen.text()).toContain('This is a test copy.');
    expect(document.querySelector('[data-unreadable="teams"]').textContent).toContain('can no longer be read');
    expect(cell('channels')).toBe('Slack');
    expect(cell('ai')).toBe('An AI provider outside the plant');
    expect([...document.querySelectorAll('[data-leaves]')].map(line => line.dataset.leaves)).toEqual(busy.leaves);
    expect(document.querySelector('[data-one-administrator]')).toBeNull();
    expect(document.querySelector('[data-testid="install-backup"]').textContent).toContain('there is none yet');
    const row = id => [...document.querySelector(`[data-token="${id}"]`).querySelectorAll('td')].map(td => td.textContent);
    expect(row('k1')).toEqual(['Reading the numbers', 'Dan Brooks', 'Monthly report', 'Works', 'Never']);
    expect(row('k2').slice(0, 4)).toEqual(['The Claude connector', 'Jo Carter', '', 'Taken back']);
    expect(row('k3')[3]).toBe('Ended');
  });

  it('says so when it cannot be loaded', async () => {
    fakeServer({ 'GET /install/about': refuse(500, 'SERVER_ERROR') });
    screen.show(<AboutInstall />);
    await screen.settle();
    expect(screen.text()).toContain('This page could not be loaded.');
  });
});
