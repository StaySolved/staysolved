// client/src/components/app/AssetManagement/tabs/ProductsTab.test.js
// The setup page for products: a product goes on a line directly, tooling is optional,
// and it can sit in a family and have a revision.

import React from 'react';
import { act } from 'react';

import { createScreen, fakeServer } from '../../../../testUtils/screen';
import ProductsTab from './ProductsTab';

const admin = { id: 'u1', name: 'Ada Admin', permissions: ['VIEW_LINES', 'VIEW_PRODUCTS', 'MANAGE_PRODUCTS', 'VIEW_TOOLING'] };
const kettle = { _id: 'l1', name: 'Kettle 1' };
const press = { _id: 'l2', name: 'Press 1' };
const die = { _id: 't1', name: 'Die P1', associatedLines: [press] };
const soups = { _id: 'f1', name: 'Soups', products: 1 };
const soup = { _id: 'p1', productName: 'Tomato Soup', associatedLines: [kettle], associatedToolings: [], family: soups, revision: 'C' };
const pilot = { _id: 'st1', name: 'Pilot lot', kind: 'introducing', inUse: 1 };
const released = { _id: 'st2', name: 'Released', kind: 'released', inUse: 0 };
const starter = { _id: 'st0', name: 'Being introduced', kind: 'introducing', inUse: 0 };
const loose = { _id: 'p2', productName: 'Not Yet Planned', associatedLines: [], associatedToolings: [], family: null, stage: pilot, revision: '' };
const old = { _id: 'p3', productName: 'Old Recipe', associatedLines: [kettle], associatedToolings: [], family: null, stage: null, revision: '', switchedOffAt: '2026-11-01T00:00:00.000Z' };

let screen;

beforeEach(() => {
  screen = createScreen();
});

afterEach(() => screen.close());

async function show({ toolings = [die], families = [soups], products = [soup, loose, old], forms = [] } = {}) {
  const server = fakeServer({
    'GET /forms': { forms },
    'PUT /products/:id': request => ({ _id: 'p1', ...request.body }),
    'GET /products': { products },
    'GET /tooling': { toolings },
    'GET /lines': { lines: [kettle, press] },
    'GET /products/families': { families },
    'GET /products/stages': { stages: [starter, pilot, released] },
    'POST /products/stages': request => ({ _id: 'st3', ...request.body }),
    'POST /products': request => ({ _id: 'new', ...request.body }),
    'POST /products/families': request => ({ _id: 'f2', ...request.body }),
    // A file's rows: the server answers each one
    'POST /products/import': request => ({
      rows: request.body.rows.map(row => (row.name === 'Brownie'
        ? { line: row.line, name: row.name, action: 'refused', reason: 'FAMILY_NOT_FOUND', values: { family: row.family } }
        : { line: row.line, name: row.name, action: 'add' })),
      add: 1, same: 0, refused: 1, added: request.body.check ? 0 : 1
    })
  });
  screen.show(<ProductsTab user={admin} />);
  await screen.settle();
  return server;
}
const tick = name => [...document.querySelectorAll('label')].find(label => label.textContent.trim() === name).querySelector('input');

describe('the setup page for products', () => {
  it('lists each product with its revision, its family and its lines, and counts the ones on no line', async () => {
    await show();
    expect(screen.text()).toContain('Tomato Soup Revision CSoups');
    expect(screen.text()).toContain('Kettle 1');
    expect(screen.text()).toContain('On no Line1Offered nowhere yet');
  });

  it('adds a product with a name and a line, and no tooling', async () => {
    const server = await show();
    expect(screen.button('Add Product').disabled).toBe(true);
    screen.type(screen.field('Product Name'), 'Chicken Broth');
    expect(screen.button('Add Product').disabled).toBe(false);
    screen.click(tick('Kettle 1'));
    screen.type(screen.field('Family'), 'f1');
    screen.type(screen.field('Stage (optional)'), 'st1');
    screen.type(screen.field('Revision (optional)'), ' B ');
    screen.click(screen.button('Add Product'));
    await screen.settle();
    expect(server.sent('POST', '/products')[0].body).toEqual({
      productName: 'Chicken Broth', names: {}, associatedToolings: [], associatedLines: ['l1'], family: 'f1', stage: 'st1', revision: 'B', answers: {}, fillSeconds: expect.any(Number)
    });
  });

  it('ticking a tooling also ticks the lines it fits, which can be unticked', async () => {
    const server = await show();
    screen.type(screen.field('Product Name'), 'Bracket');
    screen.click(tick('Die P1'));
    expect(tick('Press 1').checked).toBe(true);
    screen.click(tick('Press 1'));
    screen.click(tick('Kettle 1'));
    screen.click(screen.button('Add Product'));
    await screen.settle();
    expect(server.sent('POST', '/products')[0].body).toMatchObject({ associatedToolings: ['t1'], associatedLines: ['l1'] });
  });

  it('asks for no tooling where the plant has none, and for no family where it has none', async () => {
    await show({ toolings: [], families: [] });
    expect(screen.text()).not.toContain('Made with');
    expect(screen.field('Family')).toBeUndefined();
    expect(tick('Kettle 1')).toBeTruthy();
  });

  it('follows the plant\'s set-up of the form: a hidden field is not asked, a needed one is marked, its own fields are asked', async () => {
    const server = await show({
      forms: [{
        key: 'product',
        builtIn: [{ key: 'family', hidden: true, required: false }, { key: 'revision', hidden: false, required: true }, { key: 'stage', hidden: false, required: false }, { key: 'toolings', hidden: true, required: false }],
        fields: [{ key: 'pack_size', name: 'Pack size', type: 'number', unit: 'pcs', required: true, order: 0 }, { key: 'gone', name: 'Gone', type: 'text', order: 1, retired: true }]
      }]
    });
    expect(screen.field('Family')).toBeUndefined();
    expect(screen.text()).not.toContain('Made with these');
    expect(screen.text()).toContain('Revision *');
    expect(screen.text()).not.toContain('Gone');
    screen.type(screen.field('Product Name'), 'Brownie');
    screen.type(screen.field('Pack size (pcs)'), '12');
    screen.click(screen.button('Add Product'));
    await screen.settle();
    expect(server.sent('POST', '/products')[0].body).toMatchObject({ productName: 'Brownie', answers: { pack_size: '12' } });
  });

  it('opens a product with what it answered, and sends only what the form asks today', async () => {
    const server = await show({
      products: [{ ...soup, answers: [{ field: 'pack_size', name: 'Pack size', type: 'number', value: 6 }, { field: 'gone', name: 'Gone', type: 'text', value: 'x' }] }],
      forms: [{ key: 'product', builtIn: [], fields: [{ key: 'pack_size', name: 'Pack size', type: 'number', order: 0 }, { key: 'gone', name: 'Gone', type: 'text', order: 1, retired: true }] }]
    });
    screen.click(screen.button('Edit Tomato Soup') || [...document.querySelectorAll('button')].find(button => /edit/i.test(button.getAttribute('aria-label') || button.title || '')));
    await screen.settle();
    expect(screen.field('Pack size').value).toBe('6');
    screen.click(screen.button('Update Product'));
    await screen.settle();
    expect(server.calls.find(call => call.method === 'PUT').body.answers).toEqual({ pack_size: 6 });
  });

  it('adds a family', async () => {
    const server = await show();
    screen.type(screen.field('Name of a new family'), 'Sauces');
    screen.click(screen.button('Add'));
    await screen.settle();
    expect(server.sent('POST', '/products/families')[0].body).toEqual({ name: 'Sauces' });
    expect(screen.text()).toContain('Family "Sauces" added');
  });

  it('marks a product that is still being introduced, and says so beside that stage on the form', async () => {
    await show();
    const row = [...document.querySelectorAll('tbody tr')].find(tr => tr.textContent.includes('Not Yet Planned'));
    expect(row.textContent).toContain('Pilot lot');
    expect([...screen.field('Stage (optional)').options].map(o => o.text)).toEqual(['Released (no stage said)', 'Being introduced', 'Pilot lot (being introduced)', 'Released']);
  });

  it('retires a product after asking, and brings a retired one back', async () => {
    const server = await show();
    const inRow = (name, label) => [...[...document.querySelectorAll('tbody tr')].find(tr => tr.textContent.includes(name)).querySelectorAll('button')].find(b => b.getAttribute('aria-label') === label);
    expect([...document.querySelectorAll('tbody tr')].find(tr => tr.textContent.includes('Old Recipe')).textContent).toContain('Retired');
    screen.click(inRow('Tomato Soup', 'Retire Tomato Soup'));
    expect(screen.text()).toContain('It leaves every list people pick from.');
    screen.click(screen.button('Retire'));
    await screen.settle();
    expect(server.sent('POST', '/products/p1/retire')).toHaveLength(1);
    screen.click(inRow('Old Recipe', 'Bring back Old Recipe'));
    await screen.settle();
    expect(server.sent('POST', '/products/p3/bring-back')).toHaveLength(1);
  });

  it('adds a stage of a kind', async () => {
    const server = await show();
    const list = document.querySelector('[data-testid="stages"]');
    expect(list.textContent).toContain('Pilot lotBeing introduced1 at it');
    screen.type(screen.field('Name of a new stage'), 'Approved');
    screen.type(screen.field('Kind of stage'), 'released');
    screen.click([...list.querySelectorAll('button')].find(b => b.textContent.trim() === 'Add'));
    await screen.settle();
    expect(server.sent('POST', '/products/stages')[0].body).toEqual({ name: 'Approved', kind: 'released' });
  });

  it('brings products in from a file: checked first, each refusal said in words, saved on "Bring in"', async () => {
    const server = await show();
    screen.click(screen.button('Bring in from a file'));
    expect(screen.text()).toContain('Bring products in from a file');
    // The columns are the products' own
    expect(screen.text()).toContain('it runs on, by name. Several in one cell, separated by ;');
    const input = document.querySelector('[data-testid="import-file"]');
    Object.defineProperty(input, 'files', { configurable: true, value: [{ name: 'products.csv', text: () => Promise.resolve('Name,Revision,Family,Lines\nWafer,B,,Kettle 1; Press 1\nBrownie,,Cakes,\n') }] });
    act(() => { input.dispatchEvent(new Event('change', { bubbles: true })); });
    await screen.settle();
    const checked = server.sent('POST', '/products/import')[0].body;
    expect(checked.check).toBe(true);
    // Each row goes as the file has it, a cell left empty as an empty text
    expect(checked.rows).toEqual([
      { line: 2, name: 'Wafer', revision: 'B', family: '', lines: 'Kettle 1; Press 1' },
      { line: 3, name: 'Brownie', revision: '', family: 'Cakes', lines: '' }
    ]);
    await screen.settle();
    expect(screen.text()).toContain('There is no family called "Cakes"');
    screen.click(screen.button('Bring in 1 row'));
    await screen.settle();
    expect(server.sent('POST', '/products/import')[1].body.check).toBe(false);
    // The window says what came in, and stays until the person closes it
    await screen.settle();
    expect(screen.text()).toContain('1 row was brought in');
    // The list is read again when the window is closed
    const reads = server.sent('GET', '/products').length;
    screen.click(screen.button('Close'));
    await screen.settle();
    expect(server.sent('GET', '/products').length).toBeGreaterThan(reads);
  });
});

