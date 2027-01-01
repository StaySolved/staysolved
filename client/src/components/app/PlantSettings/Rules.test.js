// client/src/components/app/PlantSettings/Rules.test.js
// The Rules section of Plant Settings: the numbers the app follows, each within its limits.

import React from 'react';

import { createScreen, fakeServer, refuse } from '../../../testUtils/screen';
import Rules from './Rules';

const rules = [
  { key: 'cameBackDays', group: 'fixes', type: 'number', value: 7, default: 7, min: 1, max: 90, says: 'A fix did not hold when...' },
  { key: 'holdPlacerMayRelease', group: 'quality', type: 'yes_no', value: true, default: true, says: 'The person who placed a hold may also disposition it' }
];

let screen;
beforeEach(() => { screen = createScreen(); });
afterEach(() => screen.close());

const row = key => document.querySelector(`[data-rule="${key}"]`);

describe('the Rules section of Plant Settings', () => {
  it('shows each rule with its value and limits, and saves only what was changed', async () => {
    const server = fakeServer({
      'GET /plant-settings/rules': { rules },
      'PUT /plant-settings/rules': request => ({ rules: rules.map(rule => ({ ...rule, value: rule.key in request.body.rules ? request.body.rules[rule.key] : rule.value })) })
    });
    screen.show(<Rules />);
    await screen.settle();
    expect(row('cameBackDays').textContent).toContain('A fix did not hold when the same problem is back on the same line within this many days');
    expect(row('cameBackDays').textContent).toContain('From 1 to 90. It was 7 to start with.');
    expect(row('cameBackDays').querySelector('input').value).toBe('7');
    // The rules sit under headings
    expect([...document.querySelectorAll('[data-testid="rules-setup"] h3')].map(heading => heading.textContent)).toEqual(['Fixes', 'Quality holds']);
    expect(screen.button('Save rules').disabled).toBe(true);

    // Out of its limits, it is not saved
    screen.type(row('cameBackDays').querySelector('input'), '0');
    expect(screen.button('Save rules').disabled).toBe(true);
    screen.type(row('cameBackDays').querySelector('input'), '14');
    screen.click(screen.button('Save rules'));
    await screen.settle();
    expect(server.sent('PUT', '/plant-settings/rules')[0].body).toEqual({ rules: { cameBackDays: 14 } });
    expect(screen.text()).toContain('Rules saved');
    expect(row('cameBackDays').querySelector('input').value).toBe('14');
  });

  it('a yes-or-no rule is a switch, and a refusal is said', async () => {
    const server = fakeServer({ 'GET /plant-settings/rules': { rules }, 'PUT /plant-settings/rules': refuse(403, 'FORBIDDEN', {}, 'Your role does not change the plant\'s rules') });
    screen.show(<Rules />);
    await screen.settle();
    screen.click(row('holdPlacerMayRelease').querySelector('[role="switch"], input[type="checkbox"]'));
    screen.click(screen.button('Save rules'));
    await screen.settle();
    expect(server.sent('PUT', '/plant-settings/rules')[0].body).toEqual({ rules: { holdPlacerMayRelease: false } });
    expect(screen.text()).toContain('Your role does not change the plant\'s rules');
  });
});
