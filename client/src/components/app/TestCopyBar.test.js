// client/src/components/app/TestCopyBar.test.js
// A test copy says so on every page; the plant's own app says nothing.

import React from 'react';

import { createScreen, fakeServer } from '../../testUtils/screen';
import TestCopyBar from './TestCopyBar';

let screen;
beforeEach(() => { screen = createScreen(); fakeServer({}); });
afterEach(() => screen.close());

describe('a test copy', () => {
  it('says TEST COPY where the plant\'s settings say it is one', () => {
    screen.show(<TestCopyBar />, { plant: { testCopy: true } });
    expect(document.querySelector('[data-testid="test-copy"]').textContent).toContain('TEST COPY');
  });

  it('says nothing on the plant\'s own app', () => {
    screen.show(<TestCopyBar />);
    expect(document.querySelector('[data-testid="test-copy"]')).toBeNull();
  });
});
