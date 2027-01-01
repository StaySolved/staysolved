// client/src/components/app/BelongsToField.test.js
// "Belongs to": asked when an issue is resolved or set aside, never when it is reported. A
// problem belongs to its line unless a person says otherwise. Where a line has nothing set
// up, nothing is asked.

import React, { useState } from 'react';
import PropTypes from 'prop-types';

import { createScreen, fakeServer } from '../../testUtils/screen';
import BelongsToField, { belongsToOf, belongsToFields, belongsToChanged } from './BelongsToField';

let screen;
let said;

function Form({ start = { kind: 'line', id: '' } }) {
  const [value, setValue] = useState(start);
  said = value;
  return <BelongsToField lineId="m1" issueId="i1" value={value} onChange={setValue} />;
}

Form.propTypes = { start: PropTypes.shape({ kind: PropTypes.string, id: PropTypes.string }) };

beforeEach(() => {
  screen = createScreen();
});

afterEach(() => screen.close());

const offered = { stations: [{ _id: 's1', name: 'Wrapper' }], toolings: [{ _id: 't1', name: 'Die A' }], products: [{ _id: 'p1', name: 'Oat Cookie' }], others: [{ _id: 'o1', name: 'The material' }] };
async function show(answer = offered, start) {
  const server = fakeServer({
    'GET /belongs-to/line/:id': answer,
    'GET /asset-tree/tree': { tree: [{ _id: 'a1', name: 'Plant', children: [{ _id: 'm1', name: 'Line 1' }, { _id: 'm2', name: 'Line 2' }, { _id: 'c1', name: 'Chiller' }] }] }
  });
  screen.show(<Form start={start} />);
  await screen.settle();
  return server;
}
const select = () => document.getElementById('belongsTo');
const options = () => [...select().querySelectorAll('option')].map(option => option.textContent);

describe('what a problem belongs to', () => {
  it('is the line until someone says otherwise, and offers what the line has', async () => {
    const server = await show();
    expect(server.sent('GET', '/belongs-to/line/m1')[0].params).toEqual({ issueId: 'i1' });
    expect(select().value).toBe('line:');
    expect(options()).toEqual(['This line', 'Wrapper', 'Die A', 'Oat Cookie', 'The material', 'Something else in the plant...']);
    expect([...select().querySelectorAll('optgroup')].map(group => group.label)).toEqual(['Stations', 'Tooling', 'Products', 'Not a thing in the plant']);
    screen.type(select(), 'station:s1');
    expect(said).toEqual({ kind: 'station', id: 's1' });
  });

  it('asks nothing on a line with nothing set up', async () => {
    await show({ stations: [], toolings: [], products: [], others: [] });
    expect(document.querySelector('[data-testid="belongs-to"]')).toBeNull();
  });

  it('"something else in the plant" is picked from the tree, without the line itself', async () => {
    await show();
    screen.type(select(), 'asset:');
    await screen.settle();
    const tree = screen.field('Pick it from the plant');
    expect([...tree.querySelectorAll('option')].map(option => option.textContent.trim())).toEqual(['Pick it from the plant', 'Plant', 'Line 2', 'Chiller']);
    screen.type(tree, 'c1');
    expect(said).toEqual({ kind: 'asset', id: 'c1' });
  });

  it('keeps an answer that is no longer among what is offered', async () => {
    await show(offered, { kind: 'tooling', id: 't9' });
    expect(select().value).toBe('tooling:t9');
    expect(options()).toContain('As it was said');
  });
});

describe('what a form sends for it', () => {
  it('starts from what the issue says, the line by default', () => {
    expect(belongsToOf(null)).toEqual({ kind: 'line', id: '' });
    expect(belongsToOf({ belongsTo: { kind: null } })).toEqual({ kind: 'line', id: '' });
    expect(belongsToOf({ belongsTo: { kind: 'station', item: 's1', name: 'Wrapper' } })).toEqual({ kind: 'station', id: 's1' });
  });

  it('sends the kind, and the thing where it is not the line; and only when it was changed', () => {
    expect(belongsToFields({ kind: 'tooling', id: 't1' })).toEqual({ belongsToKind: 'tooling', belongsToId: 't1' });
    expect(belongsToFields({ kind: 'line', id: '' })).toEqual({ belongsToKind: 'line' });
    expect(belongsToFields(undefined)).toEqual({});
    expect(belongsToChanged(null, { kind: 'line', id: '' })).toBe(false);
    expect(belongsToChanged(null, { kind: 'station', id: 's1' })).toBe(true);
    expect(belongsToChanged({ belongsTo: { kind: 'station', item: 's1' } }, { kind: 'line', id: '' })).toBe(true);
  });
});
