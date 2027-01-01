// client/src/components/app/Actions/Actions.test.js
// The Actions page: a person's own actions, what is overdue and what was passed up; adding
// one; and what can be done with one (a note, done, a new date, park, pass up).

import React from 'react';

import { createScreen, fakeServer, refuse } from '../../../testUtils/screen';
import Actions from './index';

const sam = { id: 'u2', name: 'Sam Patel', permissions: ['VIEW_LINES'] };
const dan = { id: 'u3', name: 'Dan Brooks', permissions: ['VIEW_LINES', 'VIEW_ACTIONS', 'MANAGE_ACTIONS'] };
const guide = {
  _id: 'a1', what: 'Order a spare guide', state: 'open', moves: 2, overdue: true,
  owner: { person: 'u2', name: 'Sam Patel' }, createdBy: { person: 'u3', name: 'Dan Brooks' },
  due: { date: '2026-11-20', occasion: null }, firstDue: { date: '2026-11-10', occasion: null },
  about: { kind: 'issue', name: 'Guide worn, Line 1' },
  notes: [{ text: 'Supplier quoted two weeks', name: 'Sam Patel', at: '2026-11-12T10:00:00.000Z' }]
};
const wrench = {
  _id: 'a2', what: 'A second torque wrench', state: 'open', moves: 0, owner: { person: 'u2', name: 'Sam Patel' }, createdBy: { person: 'u2', name: 'Sam Patel' },
  due: { date: null, occasion: 'the next shutdown' }, firstDue: { date: null, occasion: 'the next shutdown' }, notes: [],
  passedUp: { to: { person: 'u3', name: 'Dan Brooks' }, by: { person: 'u2', name: 'Sam Patel' }, at: '2026-11-25T10:00:00.000Z' }
};

let screen;
beforeEach(() => { screen = createScreen(); });
afterEach(() => screen.close());

async function show(user, routes = {}) {
  const server = fakeServer({
    'GET /actions': request => ({ list: request.params.list, actions: request.params.list === 'mine' ? [guide, wrench] : [] }),
    'GET /actions/counts': { mine: 2, overdue: 1, passedUp: 1 },
    'GET /forms/people': { people: [{ _id: 'u2', name: 'Sam Patel' }, { _id: 'u3', name: 'Dan Brooks' }] },
    'GET /actions/:id': request => (request.url.endsWith('a2') ? wrench : guide),
    ...routes
  });
  screen.show(<Actions user={user} />);
  await screen.settle();
  return server;
}
const card = id => document.querySelector(`[data-action="${id}"]`);
const inCard = (id, words) => [...card(id).querySelectorAll('button')].find(button => button.textContent.trim() === words);
const tabs = () => [...document.querySelectorAll('[role="tab"]')].map(tab => tab.textContent.trim());

describe('the Actions page', () => {
  it('lists a person\'s own with the owner, the day, how often it moved and what it is about', async () => {
    await show(sam);
    expect(tabs()).toEqual(['Mine (2)', 'Overdue (1)', 'Passed up (1)', 'Parked', 'Closed']);
    const text = card('a1').textContent;
    expect(text).toContain('Order a spare guide');
    expect(text).toContain('Sam Patel');
    expect(text).toContain('by Nov 20, 2026');
    expect(text).toContain('Overdue');
    expect(text).toContain('moved 2 times (first said Nov 10, 2026)');
    expect(text).toContain('About: Guide worn, Line 1');
    expect(card('a2').textContent).toContain('by the next shutdown');
    expect(card('a2').textContent).toContain('Passed up to Dan Brooks by Sam Patel. Not opened yet.');
  });

  it('someone who sees the plant\'s actions has the list of all open ones, and adds an action for another person', async () => {
    const server = await show(dan, { 'POST /actions': request => ({ _id: 'a9', ...request.body }) });
    expect(tabs()).toContain('All open');
    screen.type(screen.field('What is to be done'), 'Check the guard interlock');
    screen.type(screen.field('...or an occasion, in words (the next shutdown)'), 'the next shutdown');
    screen.type(screen.field('Whose it is'), 'u2');
    screen.click(screen.button('Add action'));
    await screen.settle();
    expect(server.sent('POST', '/actions')[0].body).toEqual({ what: 'Check the guard interlock', due: { date: null, occasion: 'the next shutdown' }, owner: 'u2' });
    expect(screen.text()).toContain('Action added');
    screen.click([...document.querySelectorAll('[role="tab"]')].find(tab => tab.textContent.startsWith('All open')));
    await screen.settle();
    expect(server.sent('GET', '/actions').pop().params.list).toBe('all');
    expect(screen.text()).toContain('The plant has no open actions');
  });

  it('a person without that right adds actions for themselves only', async () => {
    await show(sam);
    expect(screen.field('Whose it is')).toBeUndefined();
    expect(tabs()).not.toContain('All open');
  });

  it('opened, an action shows its notes and takes a note, a new date with why, and done', async () => {
    const server = await show(sam, {
      'POST /actions/:id/notes': guide, 'PUT /actions/:id': guide, 'POST /actions/:id/done': { ...guide, state: 'done' }
    });
    screen.click(card('a1').querySelector('button'));
    await screen.settle();
    expect(card('a1').textContent).toContain('Supplier quoted two weeks');
    // It is Sam's own: no "Give it to someone"
    expect(inCard('a1', 'Give it to someone')).toBeUndefined();

    screen.click(inCard('a1', 'Add a note'));
    screen.type(screen.field('Note'), 'Chased the supplier');
    screen.click(inCard('a1', 'Save the note'));
    await screen.settle();
    expect(server.sent('POST', '/actions/a1/notes')[0].body).toEqual({ text: 'Chased the supplier' });

    screen.click(inCard('a1', 'Change the date'));
    // (the form that adds an action has a day box of its own, above)
    screen.type(card('a1').querySelector('input[type="date"]'), '2026-12-05');
    screen.type(screen.field('Why it moves (optional)'), 'Supplier is late');
    screen.click(inCard('a1', 'Save the date'));
    await screen.settle();
    expect(server.sent('PUT', '/actions/a1')[0].body).toEqual({ due: { date: '2026-12-05', occasion: null }, reason: 'Supplier is late' });

    screen.click(inCard('a1', 'Done'));
    await screen.settle();
    expect(server.sent('POST', '/actions/a1/done')).toHaveLength(1);
  });

  it('parks an action with why and a day to look again, and passes one up to a person', async () => {
    const server = await show(sam, { 'POST /actions/:id/park': guide, 'POST /actions/:id/pass-up': guide });
    screen.click(card('a1').querySelector('button'));
    await screen.settle();
    screen.click(inCard('a1', 'Park it'));
    expect(inCard('a1', 'Park it').disabled).toBe(true);
    screen.type(screen.field('Why it is parked'), 'Waiting for the budget');
    screen.type(screen.field('Look at it again on'), '2026-12-15');
    screen.click(inCard('a1', 'Park it'));
    await screen.settle();
    expect(server.sent('POST', '/actions/a1/park')[0].body).toEqual({ reason: 'Waiting for the budget', lookAgainOn: '2026-12-15' });

    screen.click(inCard('a1', 'Pass it up'));
    // Not to oneself
    expect([...screen.field('Pass it up to').options].map(option => option.textContent)).toEqual(['Pick a person', 'Dan Brooks']);
    screen.type(screen.field('Pass it up to'), 'u3');
    screen.click(inCard('a1', 'Pass it up'));
    await screen.settle();
    expect(server.sent('POST', '/actions/a1/pass-up')[0].body).toEqual({ to: 'u3', note: '' });
  });

  it('opening an action that was passed up to the person shows the sender it was opened; a refusal is said', async () => {
    const server = await show(dan, {
      'GET /actions/:id': { ...wrench, passedUp: { ...wrench.passedUp, openedAt: '2026-11-27T12:00:00.000Z' } },
      'POST /actions/:id/drop': refuse(403, 'FORBIDDEN', {}, 'Only its owner, or someone who manages actions, changes an action')
    });
    screen.click(card('a2').querySelector('button'));
    await screen.settle();
    expect(server.sent('GET', '/actions/a2')).toHaveLength(1);
    expect(card('a2').textContent).toContain('Opened Nov 27');
    screen.click(inCard('a2', 'Drop it'));
    screen.type(screen.field('Why it is dropped'), 'Not needed');
    screen.click(inCard('a2', 'Drop it'));
    await screen.settle();
    expect(screen.text()).toContain('Only its owner, or someone who manages actions, changes an action');
  });
});
