// client/src/components/app/PlantSettings/Lists.test.js
// The Lists section of Plant Settings: a declared list in the plant's words, each entry
// with what it counts as, switched off rather than removed while it is used; and a list the
// plant adds for itself.

import React from 'react';

import { createScreen, fakeServer, refuse } from '../../../testUtils/screen';
import Lists from './Lists';

const outcomes = {
  key: 'dispositions', name: 'Dispositions', own: false, canManage: true, meanings: { scrapped: 'scrapped', released: 'released' },
  entries: [
    { _id: 'e1', key: 'scrap', name: 'Scrap', means: 'scrapped', isActive: true },
    { _id: 'e2', key: 'released', name: 'Released', means: 'released', isActive: false }
  ]
};
const suppliers = { key: 'own_1', name: 'Suppliers', own: true, canManage: true, meanings: null, entries: [] };

let screen;
beforeEach(() => { screen = createScreen(); });
afterEach(() => screen.close());

async function show(routes = {}, lists = [outcomes, suppliers]) {
  const server = fakeServer({ 'GET /lists': { lists }, ...routes });
  screen.show(<Lists />);
  await screen.settle();
  return server;
}
const row = key => document.querySelector(`[data-entry="${key}"]`);

describe('the Lists section of Plant Settings', () => {
  it('shows a list\'s entries with what each counts as and whether it is offered', async () => {
    await show();
    expect([...screen.field('List').options].map(option => option.textContent)).toEqual(['Dispositions', 'Suppliers']);
    expect(row('scrap').querySelector('input').value).toBe('Scrap');
    expect(row('scrap').querySelector('select').value).toBe('scrapped');
    expect(row('scrap').querySelector('[role="switch"], input[type="checkbox"]').checked ?? row('scrap').querySelector('[role="switch"]').getAttribute('aria-checked') === 'true').toBe(true);
  });

  it('adds an entry with its meaning, renames one, and switches one off', async () => {
    const server = await show({
      'POST /lists/:key/entries': request => ({ _id: 'e3', key: 'regrind', ...request.body }),
      'PUT /lists/:key/entries/:id': request => ({ _id: 'e1', ...request.body })
    });
    // A list with meanings asks for one
    screen.type(screen.field('Add an entry'), 'Regrind');
    expect(screen.button('Add').disabled).toBe(true);
    screen.type(document.querySelector('[data-testid="new-entry"] select'), 'scrapped');
    screen.click(screen.button('Add'));
    await screen.settle();
    expect(server.sent('POST', '/lists/dispositions/entries')[0].body).toEqual({ name: 'Regrind', means: 'scrapped' });

    screen.type(row('scrap').querySelector('input'), 'Scrapped');
    row('scrap').querySelector('input').dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    await screen.settle();
    screen.click(row('scrap').querySelector('[role="switch"], input[type="checkbox"]'));
    await screen.settle();
    expect(server.sent('PUT', '/lists/dispositions/entries/e1').map(sent => sent.body)).toEqual([{ name: 'Scrapped' }, { isActive: false }]);
  });

  it('says why an entry that is used was not removed', async () => {
    await show({ 'DELETE /lists/:key/entries/:id': refuse(409, 'CONFLICT', {}, '3 records use "Scrap", so it can\'t be removed: switch it off instead') });
    screen.click([...row('scrap').querySelectorAll('button')].find(button => button.textContent.trim() === 'Remove'));
    await screen.settle();
    screen.click([...document.querySelectorAll('[role="dialog"] button, [role="alertdialog"] button')].find(button => button.textContent.trim() === 'Remove'));
    await screen.settle();
    expect(screen.text()).toContain('3 records use "Scrap"');
  });

  it('adds a list of the plant\'s own and opens it', async () => {
    let lists = [outcomes];
    const server = fakeServer({
      'GET /lists': () => ({ lists }),
      'POST /lists': (request) => { const made = { ...suppliers, name: request.body.name }; lists = [outcomes, made]; return made; }
    });
    screen.show(<Lists />);
    await screen.settle();
    screen.type(screen.field('Add a list of your own'), 'Suppliers');
    screen.click(screen.button('Add list'));
    await screen.settle();
    expect(server.sent('POST', '/lists')[0].body).toEqual({ name: 'Suppliers' });
    expect(screen.field('List').value).toBe('own_1');
    expect(screen.text()).toContain('This list has no entries yet.');
    expect(screen.button('Remove this list')).toBeTruthy();
  });
});
