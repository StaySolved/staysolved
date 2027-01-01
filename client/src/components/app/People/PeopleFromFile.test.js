// client/src/components/app/People/PeopleFromFile.test.js
// People from a spreadsheet: the window says the columns, each refused row says why in
// words, and once the rows are in the first PINs and passwords are shown, once.

import React from 'react';

import { createScreen, fakeServer } from '../../../testUtils/screen';
import PeopleFromFile from './PeopleFromFile';

let screen;
let server;

beforeEach(() => {
  screen = createScreen();
});

afterEach(() => screen.close());

const csv = 'Name,Email,Badge number,Role,Reports to\nPam Lopez,pam@plant.test,,,\nJo Carter,,1001,Wizard,Pam Lopez\nAcme Electric,,,,\n';

async function choose(answerChecked, answerSaved) {
  server = fakeServer({ 'POST /users/import': request => (request.body.check ? answerChecked : answerSaved) });
  screen.show(<PeopleFromFile isOpen onClose={() => {}} />);
  const input = document.querySelector('[data-testid="import-file"]');
  Object.defineProperty(input, 'files', { configurable: true, value: [new File([csv], 'people.csv', { type: 'text/csv' })] });
  input.dispatchEvent(new Event('change', { bubbles: true }));
  await screen.settle();
  await screen.settle();
}

describe('people from a file', () => {
  it('says which columns the file holds, the name being the one a row needs', () => {
    server = fakeServer({});
    screen.show(<PeopleFromFile isOpen onClose={() => {}} />);
    const said = screen.text();
    for (const column of ['Name (needed)', 'Email', 'Badge number', 'Role', 'Crew', 'Shift', 'Trades', 'Areas', 'Lines', 'Reports to', 'Language', 'Last day']) expect(said).toContain(column);
    expect(said).toContain('The file holds no passwords');
  });

  it('sends the rows by column to be checked, and says in words why a row cannot come in', async () => {
    await choose({
      rows: [{ line: 2, name: 'Pam Lopez', action: 'add' }, { line: 3, name: 'Jo Carter', action: 'refused', reason: 'ROLE_NOT_FOUND', values: { role: 'Wizard' } }, { line: 4, name: 'Acme Electric', action: 'add' }],
      add: 2, same: 0, refused: 1, added: 0, created: []
    }, {});
    const sent = server.sent('POST', '/users/import')[0].body;
    expect(sent.check).toBe(true);
    expect(sent.rows[1]).toMatchObject({ name: 'Jo Carter', badge: '1001', role: 'Wizard', reportsTo: 'Pam Lopez', email: '' });
    expect(screen.text()).toContain('There is no role called Wizard.');
  });

  it('once the rows are in, shows each new person\'s first PIN or password, and nothing for a person with no sign-in', async () => {
    const rows = [{ line: 2, name: 'Pam Lopez', action: 'add' }, { line: 3, name: 'Jo Carter', action: 'add' }, { line: 4, name: 'Acme Electric', action: 'add' }];
    await choose({ rows, add: 3, same: 0, refused: 0, added: 0, created: [] }, {
      rows, add: 3, same: 0, refused: 0, added: 3,
      created: [
        { _id: 'u1', name: 'Pam Lopez', signIn: 'pam@plant.test', firstPassword: 'Kx7mPq2RtYw4!' },
        { _id: 'u2', name: 'Jo Carter', signIn: '1001', firstPin: '483920' },
        { _id: 'u3', name: 'Acme Electric', signIn: null }
      ]
    });
    expect(document.querySelector('[data-testid="first-sign-ins"]')).toBeNull();
    screen.click([...document.querySelectorAll('button')].find(button => /Bring in/.test(button.textContent)));
    await screen.settle();
    const first = [...document.querySelectorAll('[data-testid="first-sign-ins"] tbody tr')].map(row => [...row.querySelectorAll('td')].map(cell => cell.textContent));
    expect(first).toEqual([
      ['Pam Lopez', 'pam@plant.test', '', 'Kx7mPq2RtYw4!'],
      ['Jo Carter', '1001', '483920', '']
    ]);
    expect(screen.text()).toContain('This list is shown once.');
    expect(screen.button('Save this list')).toBeDefined();
  });
});
