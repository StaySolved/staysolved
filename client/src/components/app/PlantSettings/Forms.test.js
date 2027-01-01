// client/src/components/app/PlantSettings/Forms.test.js
// The Forms section of Plant Settings: which of a form's own fields are shown and needed,
// and the plant's own fields on it.

import React from 'react';

import { createScreen, fakeServer, refuse } from '../../../testUtils/screen';
import Forms from './Forms';

const product = {
  key: 'product',
  builtIn: [
    { key: 'family', name: 'Family', canHide: true, canRequire: true, hidden: false, required: false },
    { key: 'revision', name: 'Revision', canHide: true, canRequire: true, hidden: false, required: true },
    { key: 'toolings', name: 'Tooling', canHide: true, canRequire: false, hidden: false, required: false }
  ],
  fields: [{ key: 'pack_size', name: 'Pack size', type: 'number', unit: 'pcs', required: false, order: 0, retired: false }]
};

let screen;

beforeEach(() => { screen = createScreen(); });
afterEach(() => screen.close());

async function show(routes = {}) {
  const server = fakeServer({
    'GET /forms': { forms: [product] },
    'GET /forms/usage': { forms: [{ key: 'product', asks: { always: 2, own: 3, yours: 1, needed: 1 }, fills: { days: 30, count: 12, seconds: 150 } }] }, 'PUT /forms/product': request => ({ form: { ...product, ...request.body } }), ...routes });
  screen.show(<Forms />);
  await screen.settle();
  return server;
}
const box = (field, which) => screen.container.querySelectorAll(`[data-own-field="${field}"] input[type="checkbox"]`)[which];

describe('the Forms section of Plant Settings', () => {
  it('lists the form\'s own fields in the plant\'s words, with what can be changed on each', async () => {
    await show();
    expect(screen.text()).toContain('Fields of the Product form');
    expect(screen.container.querySelector('[data-own-field="toolings"]').textContent).toContain('Tooling');
    expect(box('revision', 0).checked).toBe(true);
    expect(box('revision', 1).checked).toBe(true);
    // Tooling can be hidden and cannot be made needed
    expect(box('toolings', 0).disabled).toBe(false);
    expect(box('toolings', 1).disabled).toBe(true);
    expect(screen.container.querySelector('[data-testid="fields-editor"] input[aria-label="Field name"]').value).toBe('Pack size');
  });

  it('a hidden field is no longer needed, and the save sends the whole form', async () => {
    const server = await show();
    screen.type(box('revision', 0), false);
    expect(box('revision', 1).checked).toBe(false);
    expect(box('revision', 1).disabled).toBe(true);
    screen.type(box('family', 1), true);
    screen.type(screen.field('Name of a new field'), 'Allergen');
    screen.click(screen.button('Add field'));
    screen.click(screen.button('Save form'));
    await screen.settle();
    const sent = server.sent('PUT', '/forms/product')[0].body;
    expect(sent.builtIn).toEqual([
      { key: 'family', hidden: false, required: true },
      { key: 'revision', hidden: true, required: false },
      { key: 'toolings', hidden: false, required: false }
    ]);
    expect(sent.fields.map(field => [field.name, field.type])).toEqual([['Pack size', 'number'], ['Allergen', 'text']]);
    expect(screen.text()).toContain('Form saved');
    // The forms read the new set-up
    expect(server.sent('GET', '/forms').length).toBeGreaterThan(1);
  });

  it('says why a save was refused', async () => {
    await show({ 'PUT /forms/product': refuse(400, 'VALIDATION_ERROR', {}, 'Allergen: a choice needs at least one option') });
    screen.click(screen.button('Save form'));
    await screen.settle();
    expect(screen.text()).toContain('Allergen: a choice needs at least one option');
  });

  it('says how many fields the form asks and how long people take to fill it', async () => {
    await show();
    expect(document.querySelector('[data-testid="form-usage"]').textContent).toBe(
      'Asks 2 always, 3 more of its own and 1 of yours. 1 must be filled beside the ones it always asks.Filled 12 times in the last 30 days, typically in about 3 minutes.'
    );
  });

  it('says so where no filling was timed', async () => {
    await show({ 'GET /forms/usage': { forms: [{ key: 'product', asks: { always: 2, own: 3, yours: 0, needed: 0 }, fills: { days: 30, count: 0, seconds: null } }] } });
    expect(document.querySelector('[data-testid="form-usage"]').textContent).toContain('No filling of it has been timed in the last 30 days.');
  });
});
