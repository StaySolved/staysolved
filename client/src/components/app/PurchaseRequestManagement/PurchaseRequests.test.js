// client/src/components/app/PurchaseRequestManagement/PurchaseRequests.test.js
// Asking for things or a service, what a request's card lets each person do, and a wait for
// parts that shows what was asked for on it.

import React from 'react';

import { createScreen, fakeServer } from '../../../testUtils/screen';
import RequestForm from './components/RequestForm';
import RequestCard from './components/RequestCard';
import WaitRequests from './components/WaitRequests';

const lists = { 'GET /lists': { lists: [
  { key: 'units', name: 'Units', entries: [{ key: 'each', name: 'each', isActive: true }, { key: 'kg', name: 'kg', isActive: true }] },
  { key: 'purchase_urgency', name: 'Urgency', entries: [{ key: 'urgent', name: 'Urgent', isActive: true }] }
] } };
const request = {
  _id: 'r1', number: 'PR202611-0003', kind: 'items', state: 'asked', toApprove: true, estimate: 900, says: 'Motor',
  items: [{ _id: 'i1', what: 'Motor', quantity: 1, unit: 'each', price: 900 }], approval: { needed: true, why: 'amount' },
  createdBy: { _id: 'u1', name: 'Sam Patel' }, createdAt: '2026-11-28T10:00:00.000Z', for: { _id: 'l3', name: 'Line 3' }
};
const asker = { id: 'u1', permissions: ['CREATE_PURCHASE_REQUEST'] };
const approver = { id: 'u2', permissions: ['APPROVE_PURCHASE_REQUESTS'] };

let screen;
beforeEach(() => { screen = createScreen(); });
afterEach(() => screen.close());

describe('asking for something', () => {
  it('sends several items with their units and prices, and says the estimate', async () => {
    const server = fakeServer({ ...lists, 'POST /purchase-requests': { ...request, state: 'approved' } });
    const sent = [];
    screen.show(<RequestForm onSent={one => sent.push(one)} onCancel={() => {}} />);
    await screen.settle();
    screen.type(screen.field('What'), 'Seal kit');
    screen.type(screen.field('How many'), '2');
    screen.type(screen.field('Price each (optional)'), '85.5');
    screen.click(screen.button('Add another'));
    screen.type(document.querySelector('#request-what-new-1'), 'O-ring');
    screen.type(document.querySelector('#request-quantity-new-1'), '10');
    screen.type(document.querySelector('#request-unit-new-1'), 'each');
    screen.type(document.querySelector('#request-price-new-1'), '0.4');
    expect(screen.text()).toContain('Estimate: 175');
    screen.type(screen.field('How soon'), 'urgent');
    screen.click(screen.button('Ask for it'));
    await screen.settle();
    expect(server.sent('POST', '/purchase-requests')[0].body).toEqual({
      kind: 'items', why: '', urgency: 'urgent',
      items: [{ what: 'Seal kit', quantity: 2, unit: '', price: 85.5, partNumber: '' }, { what: 'O-ring', quantity: 10, unit: 'each', price: 0.4, partNumber: '' }]
    });
    expect(sent).toHaveLength(1);
  });

  it('sends a service with the day it is due back, on a wait, bought already for a stopped line', async () => {
    const server = fakeServer({ ...lists, 'POST /purchase-requests': request });
    screen.show(<RequestForm issue="is1" mayBuyFirst onSent={() => {}} onCancel={() => {}} />);
    await screen.settle();
    screen.type(screen.field('What is it?'), 'service');
    expect(screen.button('Ask for it').disabled).toBe(true);
    screen.type(screen.field('What is done'), 'Rewind the infeed motor');
    screen.type(screen.field('Back by (optional)'), '2026-12-10');
    screen.click(document.querySelector('[data-testid="request-form"] input[type="checkbox"]'));
    screen.click(screen.button('Ask for it'));
    await screen.settle();
    expect(server.sent('POST', '/purchase-requests')[0].body).toEqual({ kind: 'service', service: { what: 'Rewind the infeed motor', backBy: '2026-12-10' }, why: '', issue: 'is1', bought: true });
  });
});

describe('a request\'s card', () => {
  it('lets someone else approve or refuse it, with why it was refused', async () => {
    const server = fakeServer({ ...lists, 'PUT /purchase-requests/:id/refuse': { ...request, state: 'refused', toApprove: false, approval: { refused: 'Use the spare' } } });
    const changed = [];
    screen.show(<RequestCard request={request} user={approver} onChanged={one => changed.push(one)} />);
    await screen.settle();
    expect(screen.text()).toContain('Over the plant\'s amount');
    screen.click(screen.button('Refuse'));
    expect(screen.button('Save').disabled).toBe(true);
    screen.type(screen.field('Why it is refused'), 'Use the spare');
    screen.click(screen.button('Save'));
    await screen.settle();
    expect(server.sent('PUT', '/purchase-requests/r1/refuse')[0].body).toEqual({ why: 'Use the spare' });
    expect(changed[0].state).toBe('refused');
  });

  it('does not let the person who asked approve their own, but lets them call it off', async () => {
    fakeServer(lists);
    screen.show(<RequestCard request={request} user={{ ...asker, permissions: [...asker.permissions, 'APPROVE_PURCHASE_REQUESTS'] }} onChanged={() => {}} />);
    await screen.settle();
    expect(screen.button('Approve')).toBeUndefined();
    expect(screen.button('Call it off')).toBeDefined();
  });
});

describe('a wait for parts', () => {
  const issue = { _id: 'is1', status: 'in_progress', partsWait: { isWaiting: true, waits: [{ kind: 'parts', note: 'Seal kit', startedAt: '2026-11-28T09:00:00.000Z' }] } };

  it('says what was asked for on it and where it stands, and offers to ask, with the wait\'s words as the first item', async () => {
    fakeServer({ ...lists, 'GET /purchase-requests': { requests: [{ ...request, state: 'refused', toApprove: false, approval: { refused: 'Use the spare' } }] } });
    screen.show(<WaitRequests issue={issue} user={asker} />, { plant: { modules: { purchasing: true } } });
    await screen.settle();
    expect(screen.text()).toContain('PR202611-0003: Refused: Use the spare');
    screen.click(screen.button('Ask for it'));
    await screen.settle();
    expect(screen.field('What').value).toBe('Seal kit');
  });

  it('says nothing while purchase requests are off', async () => {
    const server = fakeServer(lists);
    screen.show(<WaitRequests issue={issue} user={asker} />, { plant: { modules: { purchasing: false } } });
    await screen.settle();
    expect(document.querySelector('[data-testid="wait-requests"]')).toBeNull();
    expect(server.calls.filter(call => call.url === '/purchase-requests')).toEqual([]);
  });
});
