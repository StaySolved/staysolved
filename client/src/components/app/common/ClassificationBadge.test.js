// client/src/components/app/common/ClassificationBadge.test.js
// A record's label shows only while security and records is switched on: it marks the record
// and blocks nothing, and a plant that does not use labels never sees them.

import React from 'react';

import { createScreen, fakeServer } from '../../../testUtils/screen';
import ClassificationBadge from './ClassificationBadge';

let screen;
beforeEach(() => { screen = createScreen(); fakeServer({}); });
afterEach(() => screen.close());

describe('a record\'s label', () => {
  it('shows while security and records is on', () => {
    screen.show(<ClassificationBadge classification="confidential" />, { plant: { modules: { compliance: true } } });
    expect(screen.text()).toContain('Confidential');
  });

  it('shows nothing while it is off', () => {
    screen.show(<ClassificationBadge classification="confidential" />, { plant: { modules: { compliance: false } } });
    expect(screen.text()).toBe('');
  });
});
