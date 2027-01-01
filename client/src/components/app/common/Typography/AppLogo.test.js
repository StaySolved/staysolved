// client/src/components/app/common/Typography/AppLogo.test.js
// The logo is the app's name and a full stop in the accent colour. The stop is drawn, not
// read: a screen reader hears the name alone. A name with a full stop of its own keeps it.

// render() below is react-dom's own (a root's), not Testing Library's, which this project doesn't use
/* eslint-disable testing-library/no-unnecessary-act */

import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { ThemeProvider } from 'styled-components';

import { theme } from '../../../../styles/app/theme';

// The name an install is built with (REACT_APP_NAME), set per test
const mockApp = { name: 'StaySolved' };
vi.mock('../../../../constants/app', () => ({ get APP_NAME() { return mockApp.name; } }));

const { AppLogo } = await import('./AppLogo');

let container;
let root;

/** What is drawn, and what a screen reader is given (the drawing without its hidden parts) */
function draw(name) {
  mockApp.name = name;
  act(() => root.render(<ThemeProvider theme={theme}><AppLogo /></ThemeProvider>));
  const read = container.cloneNode(true);
  read.querySelectorAll('[aria-hidden="true"]').forEach(el => el.remove());
  return { drawn: container.textContent, read: read.textContent };
}

beforeEach(() => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe('the logo', () => {
  it('draws the name with a full stop after it, and reads as the name alone', () => {
    expect(draw('StaySolved')).toEqual({ drawn: 'StaySolved.', read: 'StaySolved' });
  });

  it('draws an install\'s own name the same way', () => {
    expect(draw('Acme Plant')).toEqual({ drawn: 'Acme Plant.', read: 'Acme Plant' });
  });

  it('adds no second stop to a name that has its own', () => {
    expect(draw('Acme.io')).toEqual({ drawn: 'Acme.io', read: 'Acme.io' });
    expect(draw('Acme.')).toEqual({ drawn: 'Acme.', read: 'Acme.' });
  });
});
