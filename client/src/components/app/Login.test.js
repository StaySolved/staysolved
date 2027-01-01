// client/src/components/app/Login.test.js
// Signing in with a badge number and a PIN: a PIN of 4 digits is sent (the page once held it
// to a password's 6 characters, so a short PIN never signed in on the screen); an email
// still has the password rule.

import React from 'react';

import { createScreen, fakeServer } from '../../testUtils/screen';
import Login from './Login';

let screen;
beforeEach(() => { screen = createScreen(); });
afterEach(() => screen.close());

const fill = (who, secret) => {
  screen.type(document.querySelector('[data-testid="email-input"]'), who);
  screen.type(document.querySelector('[data-testid="password-input"]'), secret);
  screen.click(document.querySelector('[data-testid="login-button"]'));
};

describe('signing in', () => {
  it('sends a badge number with a 4-digit PIN', async () => {
    const server = fakeServer({ 'POST /auth/login': { user: { id: 'u7', name: 'Ana Ruiz', permissions: [] } } });
    screen.show(<Login setUser={() => {}} />, { route: '/login' });
    await screen.settle();
    fill('1042', '4321');
    await screen.settle();
    expect(server.sent('POST', '/auth/login')[0].body).toMatchObject({ email: '1042', password: '4321' });
    expect(screen.text()).not.toContain('at least 6');
  });

  it('asks for the PIN where none is typed, and holds a password to its rule', async () => {
    const server = fakeServer({});
    screen.show(<Login setUser={() => {}} />, { route: '/login' });
    await screen.settle();
    screen.type(document.querySelector('[data-testid="email-input"]'), '1042');
    document.querySelector('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await screen.settle();
    expect(screen.text()).toContain('Enter your password or PIN');
    fill('ana@plant.example', '1234');
    await screen.settle();
    expect(server.sent('POST', '/auth/login')).toHaveLength(0);
    expect(screen.text()).toContain('at least 6');
  });
});
