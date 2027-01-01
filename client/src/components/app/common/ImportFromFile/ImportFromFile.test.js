// client/src/components/app/common/ImportFromFile/ImportFromFile.test.js
// A list brought in from a file: the window says what the file needs, checks it before
// anything is saved and says which rows cannot come in and why.

import React, { act, useState } from 'react';

import { createScreen } from '../../../../testUtils/screen';
import ImportFromFile from './ImportFromFile';

const columns = [
  { key: 'name', label: 'Name', required: true, help: 'What it is called' },
  { key: 'type', label: 'Type', required: true, help: 'What kind of thing it is' },
  { key: 'under', label: 'Under', help: 'The place it sits in' }
];
const example = [['Name', 'Type', 'Under'], ['Bakery', 'Area', '']];

let screen;
let asked;

/** What the page's two calls answer: "Oven 3" cannot come in, "Bakery" is there already */
const answer = saved => (rows) => {
  asked.push({ saved, rows });
  const result = rows.map(row => ({
    line: row.line,
    name: row.name,
    action: row.name === 'Oven 3' ? 'refused' : row.name === 'Bakery' ? 'same' : 'add',
    message: row.name === 'Oven 3' ? 'There is no type called "Ovn"' : ''
  }));
  const count = action => result.filter(row => row.action === action).length;
  return Promise.resolve({ rows: result, add: count('add'), same: count('same'), refused: count('refused'), added: saved ? count('add') : 0 });
};

/** A page that holds the window, and closes it when the window asks, as a real page does */
function Page(props) {
  const [open, setOpen] = useState(true);
  return (
    <ImportFromFile
      isOpen={open}
      onClose={() => setOpen(false)}
      title="Bring the tree in from a file"
      intro="One row for each place."
      columns={columns}
      exampleRows={example}
      exampleName="tree-example"
      check={answer(false)}
      bringIn={answer(true)}
      {...props}
    />
  );
}
const show = (props = {}) => screen.show(<Page {...props} />);

/** Choose a file, as the file window would */
const choose = async (text) => {
  const input = document.querySelector('[data-testid="import-file"]');
  Object.defineProperty(input, 'files', { configurable: true, value: [{ name: 'tree.csv', text: () => Promise.resolve(text) }] });
  act(() => { input.dispatchEvent(new Event('change', { bubbles: true })); });
  await screen.settle();
};

beforeEach(() => {
  asked = [];
  screen = createScreen();
});
afterEach(() => screen.close());

describe('a list brought in from a file', () => {
  it('says which columns the file needs', () => {
    show();
    expect(screen.text()).toContain('Name (needed)What it is called');
    expect(screen.text()).toContain('UnderThe place it sits in');
    expect(screen.button('Download an example file')).toBeTruthy();
    expect(screen.button('Choose a file')).toBeTruthy();
  });

  it('checks the file first, lists what cannot come in and why, and saves only on "Bring in"', async () => {
    const done = [];
    show({ onDone: result => done.push(result) });
    await choose('Name,Type,Under,Colour\nBakery,Area,\nOven 1,Line,Bakery\nOven 2,Line,Bakery\nOven 3,Ovn,Bakery\n');

    expect(asked).toHaveLength(1);
    expect(asked[0].saved).toBe(false);
    expect(asked[0].rows[1]).toEqual({ line: 3, name: 'Oven 1', type: 'Line', under: 'Bakery' });
    expect(screen.text()).toContain('2 to add, 1 already there, 1 that cannot come in');
    expect(screen.text()).toContain('5Oven 3There is no type called "Ovn"');
    expect(screen.text()).toContain('These columns are not read: colour');

    screen.click(screen.button('Bring in 2 rows'));
    await screen.settle();
    expect(asked[1].saved).toBe(true);
    expect(screen.text()).toContain('2 rows were brought in');
    expect(done[0].added).toBe(2);
    expect(screen.button('Close')).toBeTruthy();
    // The window closes when the person closes it, not before
    screen.click(screen.button('Close'));
    expect(screen.text()).not.toContain('Bring the tree in from a file');
  });

  it('stays open while its own buttons are used', () => {
    show();
    // Choosing a file opens the browser's file window; the app's window must still be there for the answer
    screen.click(screen.button('Choose a file'));
    expect(screen.button('Choose a file')).toBeTruthy();
    expect(screen.text()).toContain('Bring the tree in from a file');
  });

  it('refuses a file without a needed column, or with no rows, before asking the server', async () => {
    show();
    await choose('Name,Under\nBakery,\n');
    expect(screen.text()).toContain('The file has no column called: Type');
    await choose('Name,Type\n');
    expect(screen.text()).toContain('The file has headings and no rows under them');
    expect(asked).toHaveLength(0);
  });

  it('offers nothing to bring in when every row is there already', async () => {
    show();
    await choose('Name,Type\nBakery,Area\n');
    expect(screen.text()).toContain('0 to add, 1 already there, 0 that cannot come in');
    expect(screen.button('Bring in 0 rows').disabled).toBe(true);
  });
});
