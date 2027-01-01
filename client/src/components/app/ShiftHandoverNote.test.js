// client/src/components/app/ShiftHandoverNote.test.js
// The handover notes on the Shift Report: the whole plant's and one per area, line or trade;
// a reader says "Got it"; a note shows its earlier versions; a writer adds a note for a line.

import React from 'react';

import { createScreen, fakeServer } from '../../testUtils/screen';
import ShiftHandoverNote from './ShiftHandoverNote';

const plant = { _id: 'h1', about: { kind: 'plant', item: null, name: '' }, note: 'All quiet but Line 2', writtenBy: 'Tom Ward', updatedAt: '2026-11-27T21:50:00.000Z', history: [], readBy: [], readByMe: false };
const line2 = {
  _id: 'h2', about: { kind: 'line', item: 'l2', name: 'Line 2' }, note: 'Burner fixed at 21:40', writtenBy: 'Tom Ward', updatedAt: '2026-11-27T21:45:00.000Z',
  history: [{ note: 'Oven on one burner', by: 'Tom Ward', at: '2026-11-27T20:00:00.000Z' }], readBy: [{ name: 'Ana Ruiz', at: '2026-11-27T22:05:00.000Z' }], readByMe: false, mine: true
};
const show = (props = {}) => screen.show(<ShiftHandoverNote date="2026-11-27" shift="second" shiftName="Second shift" {...props} />);
const card = key => document.querySelector(`[data-handover="${key}"]`);

let screen;
beforeEach(() => { screen = createScreen(); });
afterEach(() => screen.close());

describe('the handover notes', () => {
  it('shows the whole plant\'s note and the others, who read them, and the earlier versions', async () => {
    fakeServer({ 'GET /shift-handover': { handover: plant, notes: [plant, line2] } });
    show();
    await screen.settle();
    expect(card('plant:').textContent).toContain('For the whole plant');
    expect(card('line:l2').textContent).toContain('For Line 2');
    expect(card('line:l2').querySelector('[data-read-by]').textContent).toBe('Read by Ana Ruiz.');
    screen.click(screen.button('Show the 1 earlier version'));
    expect(card('line:l2').querySelector('[data-earlier]').textContent).toContain('Oven on one burner');
    // A reader cannot write
    expect(card('line:l2').querySelector('textarea').readOnly).toBe(true);
  });

  it('a reader says "Got it", and the note says who has read it', async () => {
    const server = fakeServer({
      'GET /shift-handover': { handover: plant, notes: [plant, line2] },
      'POST /shift-handover/:id/read': { handover: { ...line2, readBy: [...line2.readBy, { name: 'Ben Ito', at: '2026-11-27T22:10:00.000Z' }], readByMe: true } }
    });
    show();
    await screen.settle();
    screen.click([...card('line:l2').querySelectorAll('button')].find(button => button.textContent.includes('Got it')));
    await screen.settle();
    expect(server.sent('POST', '/shift-handover/h2/read')).toHaveLength(1);
    expect(card('line:l2').querySelector('[data-read-by]').textContent).toBe('Read by Ana Ruiz, Ben Ito.');
    expect([...card('line:l2').querySelectorAll('button')].some(button => button.textContent.includes('Got it'))).toBe(false);
  });

  it('a writer adds a note for a line, and it is saved for that line', async () => {
    const server = fakeServer({
      'GET /shift-handover': { handover: plant, notes: [plant] },
      'GET /shift-handover/choices': { areas: [], lines: [{ _id: 'l3', name: 'Line 3' }], trades: [{ _id: 't1', name: 'Electrical' }] },
      'PUT /shift-handover': request => ({ handover: { _id: 'h3', about: { kind: 'line', item: 'l3', name: 'Line 3' }, note: request.body.note, writtenBy: 'Tom Ward', updatedAt: '2026-11-27T21:55:00.000Z', history: [], readBy: [], readByMe: false } })
    });
    show({ canWrite: true });
    await screen.settle();
    screen.type(document.querySelector('[data-testid="handover-add"]'), 'line:l3');
    expect(card('line:l3').textContent).toContain('For Line 3');
    screen.type(card('line:l3').querySelector('textarea'), 'Guide rail on order');
    screen.click([...card('line:l3').querySelectorAll('button')].find(button => button.textContent.includes('Save note')));
    await screen.settle();
    expect(server.sent('PUT', '/shift-handover')[0].body).toEqual({ date: '2026-11-27', shift: 'second', note: 'Guide rail on order', about: { kind: 'line', item: 'l3' } });
    expect(card('line:l3').querySelector('textarea').value).toBe('Guide rail on order');
    // A line that has a note is not offered again
    expect([...document.querySelectorAll('[data-testid="handover-add"] option')].map(option => option.textContent)).not.toContain('Line 3');
  });
});
