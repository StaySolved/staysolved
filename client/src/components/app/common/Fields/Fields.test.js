// client/src/components/app/common/Fields/Fields.test.js
// Questions the plant writes, on screen: the editor for a list of fields, the inputs for
// their answers and the answers read only.

import React from 'react';
import PropTypes from 'prop-types';

import { createScreen, fakeServer } from '../../../../testUtils/screen';
import FieldsEditor from './FieldsEditor';
import AnswerInputs from './AnswerInputs';
import AnswerList from './AnswerList';

const saved = [
  { key: 'tonnage', name: 'Tonnage', type: 'number', unit: 't', required: true, order: 0, retired: false },
  { key: 'maker', name: 'Maker', type: 'choice', order: 1, retired: false, options: [{ key: 'arburg', name: 'Arburg', retired: true }, { key: 'engel', name: 'Engel', names: { es: 'Engel ES' } }] },
  { key: 'robot', name: 'Has a robot', type: 'yes_no', order: 2, retired: false },
  { key: 'feeds', name: 'Feeds', type: 'thing', order: 3, retired: false },
  { key: 'old', name: 'Old one', type: 'text', order: 4, retired: true }
];

let screen;
let list;

beforeEach(() => { screen = createScreen(); });
afterEach(() => screen.close());

function Editor({ start }) {
  const [fields, setFields] = React.useState(start);
  list = fields;
  return <FieldsEditor fields={fields} onChange={setFields} />;
}

function Inputs({ start = {} }) {
  const [values, setValues] = React.useState(start);
  list = values;
  return <AnswerInputs fields={saved} values={values} onChange={(key, value) => setValues(prev => ({ ...prev, [key]: value }))} />;
}

Editor.propTypes = { start: PropTypes.arrayOf(PropTypes.object) };
Inputs.propTypes = { start: PropTypes.object };

describe('the editor for a list of fields', () => {
  it('adds a field with its kind, and a choice gets its options', () => {
    screen.show(<Editor start={[]} />);
    screen.type(screen.field('Name of a new field'), 'Colour');
    screen.type(screen.field('Kind of answer'), 'choice');
    screen.click(screen.button('Add field'));
    expect(list).toMatchObject([{ name: 'Colour', type: 'choice', required: false, options: [] }]);
    expect(list[0].key).toBeUndefined();

    screen.type(screen.field('Add an option'), 'Red');
    screen.click(screen.button('Add an option'));
    screen.type(screen.field('Add an option'), 'red');
    screen.click(screen.button('Add an option'));
    expect(list[0].options).toEqual([{ name: 'Red' }]);
    // A new option just goes
    screen.click(screen.button('Remove Red'));
    expect(list[0].options).toEqual([]);
  });

  it('changes a saved field: its name, whether it is needed, its unit, its place', () => {
    screen.show(<Editor start={saved} />);
    expect(screen.text()).toContain('A choice from a list');
    screen.type(screen.container.querySelector('[data-field="tonnage"] input[aria-label="Field name"]'), 'Clamp force');
    screen.type(screen.container.querySelector('[data-field="tonnage"] input[type="checkbox"]'), false);
    screen.type(screen.container.querySelector('[data-field="tonnage"] input[aria-label="Unit"]'), 'kN');
    expect(list[0]).toMatchObject({ key: 'tonnage', name: 'Clamp force', required: false, unit: 'kN', type: 'number' });
    screen.click(screen.button('Move Clamp force down'));
    expect(list.map(field => field.key)).toEqual(['maker', 'tonnage', 'robot', 'feeds', 'old']);
    expect(screen.button('Move Maker up').disabled).toBe(true);
  });

  it('retires a saved field in place of losing it, and asks it again', () => {
    screen.show(<Editor start={saved} />);
    screen.click(screen.button('Remove Has a robot'));
    expect(list.find(field => field.key === 'robot')).toMatchObject({ retired: true });
    const retired = screen.container.querySelector('[data-testid="fields-retired"]');
    expect(retired.textContent).toContain('Has a robot');
    expect(retired.textContent).toContain('Old one');
    // The first "Ask again" is the older one's
    screen.click([...retired.querySelectorAll('button')][0]);
    expect(list.filter(field => !field.retired).map(field => field.key)).toEqual(['tonnage', 'maker', 'feeds', 'old']);
  });

  it('retires a saved option and offers it again', () => {
    screen.show(<Editor start={saved} />);
    screen.click(screen.button('Remove Engel'));
    expect(list[1].options.map(option => Boolean(option.retired))).toEqual([true, true]);
    screen.click(screen.button('Offer Arburg again'));
    expect(list[1].options.map(option => Boolean(option.retired))).toEqual([false, true]);
  });
});

describe('the inputs for answers', () => {
  it('shows one box per field asked today, by its kind', async () => {
    fakeServer({ 'GET /forms/things': { things: [{ _id: 'a1', name: 'Line 1' }, { _id: 'a2', name: 'Oven' }] } });
    screen.show(<Inputs />);
    await screen.settle();
    expect(screen.text()).not.toContain('Old one');
    expect(screen.field('Tonnage (t)').type).toBe('number');
    // An option since retired is not offered
    expect([...screen.field('Maker').options].map(option => option.textContent)).toEqual(['Pick one', 'Engel']);
    expect([...screen.field('Feeds').options].map(option => option.textContent)).toEqual(['Pick one', 'Line 1', 'Oven']);

    screen.type(screen.field('Tonnage (t)'), '250');
    screen.type(screen.field('Maker'), 'engel');
    screen.type(screen.field('Has a robot'), 'no');
    screen.type(screen.field('Feeds'), 'a2');
    expect(list).toEqual({ tonnage: '250', maker: 'engel', robot: false, feeds: 'a2' });
    screen.type(screen.field('Has a robot'), '');
    expect(list.robot).toBe('');
  });

  it('keeps a retired option on the thing that already has it', async () => {
    fakeServer({});
    screen.show(<Inputs start={{ maker: 'arburg' }} />);
    await screen.settle();
    expect([...screen.field('Maker').options].map(option => option.textContent)).toEqual(['Pick one', 'Arburg', 'Engel']);
    expect(screen.field('Maker').value).toBe('arburg');
  });
});

describe('the answers, read only', () => {
  it('says each answer in words, a retired field\'s too', () => {
    screen.show(<AnswerList fields={saved} answers={[
      { field: 'old', name: 'Old one', type: 'text', value: 'kept' },
      { field: 'robot', name: 'Has a robot', type: 'yes_no', value: false },
      { field: 'feeds', name: 'Feeds', type: 'thing', value: 'a2', says: 'Oven' },
      { field: 'maker', name: 'Made by', type: 'choice', value: 'arburg', says: 'Arburg' },
      { field: 'tonnage', name: 'Tonnage', type: 'number', value: 250, unit: 't' },
      { field: 'bought', name: 'Bought on', type: 'date', value: '2019-06-01' }
    ]} />);
    expect(screen.text()).toBe('Tonnage250 tMakerArburgHas a robotNoFeedsOvenOld onekeptBought on6/1/2019');
  });

  it('shows nothing where nothing was answered', () => {
    screen.show(<AnswerList answers={[]} />);
    expect(screen.container.querySelector('[data-testid="answer-list"]')).toBeNull();
  });
});
