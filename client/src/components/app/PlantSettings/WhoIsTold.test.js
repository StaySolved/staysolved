// client/src/components/app/PlantSettings/WhoIsTold.test.js
// Plant Settings > Who is told: the rules listed with who each reaches, a rule written and
// sent, and what was sent lately with what failed.

import React from 'react';

import { createScreen, fakeServer } from '../../../testUtils/screen';
import WhoIsTold from './WhoIsTold';

const dan = { id: 'u3', name: 'Dan Brooks', permissions: ['MANAGE_TELL_RULES'] };
const choices = {
  roles: [{ _id: 'r1', name: 'Technician' }, { _id: 'r2', name: 'Supervisor' }],
  trades: [{ _id: 't1', name: 'Electrical' }],
  people: [{ _id: 'u1', name: 'Jo Carter' }],
  areas: [{ _id: 'a1', name: 'Packing', role: 'area' }],
  shifts: [{ key: 'first', name: 'First' }, { key: 'second', name: 'Second' }]
};
const events = [{ key: 'call.reported', says: 'A call is reported' }, { key: 'hold.placed', says: 'Product is put on hold' }, { key: 'call.waiting', says: 'A call has waited', state: true, usual: 15 }];
const rule = { _id: 'x1', name: 'Technicians hear of calls', event: 'call.reported', area: { item: 'a1', name: 'Packing' }, urgentOnly: true, roles: [{ _id: 'r1', name: 'Technician' }], trades: [], people: [], channels: ['app'], isActive: true, reaches: 4 };
const empty = { _id: 'x2', name: 'Quality hears of holds', event: 'hold.placed', area: { item: null }, roles: [{ _id: 'r2', name: 'Supervisor' }], trades: [], people: [], channels: ['email'], isActive: true, reaches: 0 };

let screen;
beforeEach(() => { screen = createScreen(); });
afterEach(() => screen.close());

async function show(user, routes = {}) {
  const server = fakeServer({
    'GET /tell/rules': { rules: [rule, empty], events, choices, plantChannels: ['slack'], email: false },
    'GET /tell/sent': { notices: [
      { _id: 'n1', at: '2026-11-27T12:00:00.000Z', title: 'Line 3: Wrapper jam', to: { name: 'Sam Patel' }, channel: 'app', state: 'sent' },
      { _id: 'n2', at: '2026-11-27T12:05:00.000Z', title: 'On hold: Nut Bar', to: { name: 'Ana Ruiz' }, channel: 'email', state: 'failed', error: 'Email is not set up' }
    ] },
    ...routes
  });
  screen.show(<WhoIsTold user={user} />);
  await screen.settle();
  return server;
}

describe('who is told', () => {
  it('shows nothing to someone who does not manage the rules, and asks for nothing', async () => {
    const server = await show({ id: 'u1', permissions: ['MANAGE_PLANT_SETTINGS'] });
    expect(document.querySelector('[data-testid="who-is-told"]')).toBeNull();
    expect(server.sent('GET', '/tell/rules')).toHaveLength(0);
  });

  it('lists the rules with what each is for and who it reaches; one that reaches nobody says so', async () => {
    await show(dan);
    const first = document.querySelector('[data-rule="x1"]').textContent;
    expect(first).toContain('Technicians hear of calls');
    expect(first).toContain('A call is reported, Packing, only urgent calls');
    expect(first).toContain('Tells Technician (4 people)');
    expect(first).toContain('In the app');
    expect(document.querySelector('[data-rule="x2"]').textContent).toContain('Reaches nobody');
    // What was sent, and what did not go
    const sent = document.querySelector('[data-testid="tell-sent"]').textContent;
    expect(sent).toContain('Line 3: Wrapper jam · Sam Patel · In the app');
    expect(sent).toContain('Did not go: Email is not set up');
  });

  it('writes a rule: what it is for, where, who and how; and says when a channel is not set up', async () => {
    const server = await show(dan, { 'POST /tell/rules': request => ({ _id: 'x9', ...request.body }) });
    screen.click(screen.button('Add a rule'));
    const form = document.querySelector('[data-testid="tell-rule"]');
    screen.type(screen.field('What the rule is called'), 'Electricians, second shift');
    screen.type(screen.field('When'), 'call.reported');
    screen.type(screen.field('Where'), 'a1');
    screen.type(screen.field('On which shift'), 'second');
    const tick = words => screen.click([...form.querySelectorAll('label')].find(label => label.textContent.trim() === words).querySelector('input'));
    tick('Electrical');
    tick('Jo Carter');
    tick('By email');
    expect(form.textContent).toContain('Email is not set up on this server');
    tick('The plant\'s own channels');
    expect(form.textContent).toContain('Set up on this server: slack.');
    screen.click(screen.button('Save the rule'));
    await screen.settle();
    expect(server.sent('POST', '/tell/rules')[0].body).toEqual({
      name: 'Electricians, second shift', event: 'call.reported', area: 'a1', shift: 'second', urgentOnly: false,
      roles: [], trades: ['t1'], people: ['u1'], onCall: [], channels: ['app', 'email', 'plant']
    });
    expect(screen.text()).toContain('The rule is saved');
  });

  it('changes a rule and switches it off', async () => {
    const server = await show(dan, { 'PUT /tell/rules/:id': request => ({ _id: 'x1', ...request.body }) });
    screen.click(document.querySelector('[data-rule="x1"]').querySelector('button'));
    expect(screen.field('What the rule is called').value).toBe('Technicians hear of calls');
    screen.click(screen.button('Switch it off'));
    await screen.settle();
    expect(server.sent('PUT', '/tell/rules/x1')[0].body).toMatchObject({ name: 'Technicians hear of calls', roles: ['r1'], isActive: false });
  });

  it('for something that has waited, the rule says after how long, starting at the usual wait', async () => {
    const server = await show(dan, { 'POST /tell/rules': request => ({ _id: 'x9', ...request.body }) });
    screen.click(screen.button('Add a rule'));
    const form = document.querySelector('[data-testid="tell-rule"]');
    expect(form.textContent).not.toContain('After how many minutes');
    screen.type(screen.field('What the rule is called'), 'Supervisor after half an hour');
    screen.type(screen.field('When'), 'call.waiting');
    expect(screen.field('After how many minutes').value).toBe('15');
    screen.type(screen.field('After how many minutes'), '30');
    screen.click([...form.querySelectorAll('label')].find(label => label.textContent.trim() === 'Supervisor').querySelector('input'));
    screen.click(screen.button('Save the rule'));
    await screen.settle();
    expect(server.sent('POST', '/tell/rules')[0].body).toMatchObject({ event: 'call.waiting', after: 30, roles: ['r2'] });
  });
});
