// client/src/components/app/PlantSettings/ApiTokens.test.js
// Read-only tokens: shown only while the plant's choice is on and to whoever manages
// them; a token made and shown once; one taken back.

import React from 'react';

import { createScreen, fakeServer } from '../../../testUtils/screen';
import ApiTokens from './ApiTokens';

const admin = { id: 'u9', name: 'Admin', permissions: ['MANAGE_API_TOKENS'] };
const far = new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString();
const tokens = [
  { _id: 't1', label: 'Monthly report', hint: 'ab12', user: { _id: 'u4', name: 'Tom Ward' }, expiresAt: far, lastUsedAt: null, revokedAt: null },
  { _id: 't2', label: '', hint: 'cd34', user: { _id: 'u5', name: 'Ana Silva' }, expiresAt: '2026-01-01T00:00:00.000Z', lastUsedAt: '2025-12-30T10:00:00.000Z', revokedAt: null },
  { _id: 't3', label: 'Old', hint: 'ef56', user: { _id: 'u4', name: 'Tom Ward' }, expiresAt: far, lastUsedAt: null, revokedAt: '2026-11-01T00:00:00.000Z' }
];
const listed = { tokens, people: [{ _id: 'u4', name: 'Tom Ward' }, { _id: 'u5', name: 'Ana Silva' }], addresses: ['/api/out/data/numbers'], maxDays: 366 };

let screen;
beforeEach(() => { screen = createScreen(); });
afterEach(() => screen.close());
const card = id => document.querySelector(`[data-token="${id}"]`);

describe('read-only tokens', () => {
  it('are not shown while the plant\'s choice is off, or to someone who does not manage them', async () => {
    const server = fakeServer({ 'GET /out/tokens': listed });
    screen.show(<ApiTokens user={admin} />, { plant: { options: { apiTokens: false } } });
    await screen.settle();
    expect(document.querySelector('[data-testid="api-tokens"]')).toBeNull();
    screen.close();
    screen = createScreen();
    screen.show(<ApiTokens user={{ id: 'u3', permissions: ['MANAGE_PLANT_SETTINGS'] }} />, { plant: { options: { apiTokens: true } } });
    await screen.settle();
    expect(document.querySelector('[data-testid="api-tokens"]')).toBeNull();
    expect(server.sent('GET', '/out/tokens')).toHaveLength(0);
  });

  it('lists each token with whose it is and where it stands; only one that works can be taken back', async () => {
    fakeServer({ 'GET /out/tokens': listed });
    screen.show(<ApiTokens user={admin} />, { plant: { options: { apiTokens: true } } });
    await screen.settle();
    expect(card('t1').textContent).toContain('Tom Ward: Monthly report');
    expect(card('t1').textContent).toContain('Works');
    expect(card('t1').textContent).toContain('Not used yet.');
    expect(card('t2').textContent).toContain('Ended');
    expect(card('t3').textContent).toContain('Taken back');
    expect(card('t1').querySelector('button').textContent).toBe('Take it back');
    expect(card('t2').querySelector('button')).toBeNull();
    expect(card('t3').querySelector('button')).toBeNull();
  });

  it('a token is made for a person, for so many days, and shown once', async () => {
    const server = fakeServer({ 'GET /out/tokens': listed, 'POST /out/tokens': { token: 'ssc_' + 'a'.repeat(64), record: { _id: 't9' } } });
    screen.show(<ApiTokens user={admin} />, { plant: { options: { apiTokens: true } } });
    await screen.settle();
    screen.click(screen.button('Make a token'));
    screen.type(screen.field('Who it reads as'), 'u5');
    screen.type(screen.field('What it is for'), 'Power BI');
    screen.type(screen.field('For how many days (up to 366)'), '30');
    screen.click(screen.button('Make the token'));
    await screen.settle();
    expect(server.sent('POST', '/out/tokens')[0].body).toEqual({ userId: 'u5', label: 'Power BI', days: 30 });
    const made = document.querySelector('[data-testid="token-made"]');
    expect(made.textContent).toContain('ssc_' + 'a'.repeat(64));
    expect(made.textContent).toContain('it is not shown again');
    expect(made.textContent).toContain('/api/out/data/numbers');
  });

  it('a token is taken back after the person is asked', async () => {
    const server = fakeServer({ 'GET /out/tokens': listed, 'DELETE /out/tokens/:id': null });
    screen.show(<ApiTokens user={admin} />, { plant: { options: { apiTokens: true } } });
    await screen.settle();
    screen.click(card('t1').querySelector('button'));
    await screen.settle();
    expect(screen.text()).toContain('Take back this token of Tom Ward?');
    screen.click([...document.querySelectorAll('[role="dialog"] button')].find(button => button.textContent.trim() === 'Take it back'));
    await screen.settle();
    expect(server.sent('DELETE', '/out/tokens/t1')).toHaveLength(1);
  });
});
