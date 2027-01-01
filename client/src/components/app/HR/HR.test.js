// client/src/components/app/HR/HR.test.js
// HR's screens: asking for time off after seeing what it costs and who is off, answering one
// waiting, correcting a balance with a reason, adding how leave is earned, and closing a pay
// period.

import React from 'react';

import { createScreen, fakeServer } from '../../../testUtils/screen';
import { clearListsCache } from '../../../hooks/useList';
import MyLeave from './MyLeave';
import LeavePeople from './LeavePeople';
import LeaveSetup from './LeaveSetup';
import Payroll from './Payroll';

const lists = { 'GET /lists': { lists: [
  { key: 'leave_types', name: 'Leave types', entries: [{ key: 'vacation', name: 'Vacation', isActive: true, extra: { balance: true } }] },
  { key: 'hr_groups', name: 'Groups', entries: [{ key: 'hourly', name: 'Hourly', isActive: true }] },
  { key: 'hr_correction_reasons', name: 'Reasons', entries: [{ key: 'overtime', name: 'Time owed for overtime', isActive: true }] },
  { key: 'absence_kinds', name: 'Kinds', entries: [] }
] } };
const me = { id: 'u1', name: 'Ana', permissions: [] };

let screen;
beforeEach(() => { clearListsCache(); screen = createScreen(); });
afterEach(() => screen.close());

describe('HR', () => {
  it('asks for time off after seeing what it costs, what is left then and who is off', async () => {
    const server = fakeServer({
      ...lists, 'GET /hr/me': { balances: [{ type: 'vacation', minutes: 4800 }], ledger: [] }, 'GET /hr/leave': { own: [], toAnswer: [] },
      'POST /hr/leave/preview': { minutes: 480, balanceNow: 4800, balanceThen: 4320, others: { most: 1, people: ['Ben'] } }, 'POST /hr/leave': { _id: 'r1' }
    });
    screen.show(<MyLeave user={me} />);
    await screen.settle();
    expect(screen.text()).toContain('Vacation: 80 h');
    screen.type(screen.field('Leave type'), 'vacation');
    screen.type(screen.field('From'), '2026-12-10');
    await screen.settle();
    expect(document.querySelector('[data-testid="ask-seen"]').textContent).toBe('It costs 8 h · you will have 72 h then · Off then from your crew or trade: Ben');
    screen.click(screen.button('Ask for it'));
    await screen.settle();
    expect(server.sent('POST', '/hr/leave')[0].body).toEqual({ type: 'vacation', from: '2026-12-10', to: '2026-12-10', note: '' });
  });

  it('answers time off waiting, refusing only with why', async () => {
    const server = fakeServer({
      ...lists, 'GET /hr/me': { balances: [], ledger: [] },
      'GET /hr/leave': { own: [], toAnswer: [{ _id: 'r9', person: { name: 'Ben' }, type: 'vacation', from: '2026-12-10', to: '2026-12-10', minutes: 480, state: 'asked' }] },
      'POST /hr/leave/:id/answer': { _id: 'r9', state: 'approved' }
    });
    screen.show(<MyLeave user={me} />);
    await screen.settle();
    expect(screen.button('Refuse').disabled).toBe(true);
    screen.type(screen.field('Why it goes over how many may be off (where it does)'), 'Covered by nights');
    screen.click(screen.button('Approve'));
    await screen.settle();
    expect(server.sent('POST', '/hr/leave/r9/answer')[0].body).toEqual({ said: 'approved', over: 'Covered by nights' });
  });

  it('corrects a person\'s balance with one of the plant\'s reasons', async () => {
    const server = fakeServer({
      ...lists, 'GET /forms/people': { people: [{ _id: 'p1', name: 'Ben' }] },
      'GET /hr/people/:id': { person: { _id: 'p1', name: 'Ben', hrGroup: '' }, balances: [{ type: 'vacation', minutes: 600 }], ledger: [] },
      'POST /hr/people/:id/corrections': { _id: 'l1' }
    });
    screen.show(<LeavePeople user={{ id: 'u1', permissions: ['MANAGE_LEAVE', 'VIEW_LEAVE_BALANCES'] }} />);
    await screen.settle();
    screen.type(screen.field('Person'), 'p1');
    await screen.settle();
    screen.type(screen.field('Leave type'), 'vacation');
    screen.type(screen.field('Hours (more, or fewer with a minus)'), '4');
    expect(screen.button('Correct it').disabled).toBe(true);
    screen.type(screen.field('Reason'), 'overtime');
    screen.click(screen.button('Correct it'));
    await screen.settle();
    expect(server.sent('POST', '/hr/people/p1/corrections')[0].body).toEqual({ type: 'vacation', hours: 4, reason: 'overtime', note: '' });
  });

  it('adds how a leave type is earned by a group', async () => {
    const server = fakeServer({ ...lists, 'GET /hr/settings': { leaveYear: { starts: 'calendar' }, payPeriod: { length: 'two_weeks' } }, 'GET /hr/earning-rules': { rules: [] }, 'GET /hr/record-fields': { fields: [] }, 'GET /calendar': { entries: [] }, 'POST /hr/earning-rules': { _id: 'e1' } });
    screen.show(<LeaveSetup user={{ id: 'u1', permissions: ['MANAGE_LEAVE'] }} />);
    await screen.settle();
    expect(screen.text()).toContain('The app knows no country\'s leave law.');
    screen.type(document.querySelector('#rule-type'), 'vacation');
    screen.type(document.querySelector('#rule-group'), 'hourly');
    screen.type(screen.field('Hours a year'), '80');
    screen.click(screen.button('Add the rule'));
    await screen.settle();
    expect(server.sent('POST', '/hr/earning-rules')[0].body).toMatchObject({ type: 'vacation', group: 'hourly', hoursPerYear: 80, mode: 'year_start' });
  });

  it('closes a pay period once it is sent', async () => {
    const server = fakeServer({
      'GET /hr/payroll': { period: { start: '2026-01-19', end: '2026-02-01' }, closed: false, rows: [{ name: 'Ben', badge: '4411', payCode: 'VAC', hours: 16, change: false }] },
      'POST /hr/payroll/close': { lines: 2 }
    });
    screen.show(<Payroll />);
    await screen.settle();
    expect(screen.text()).toContain('VAC');
    screen.click(screen.button('Close the period: it is sent'));
    await screen.settle();
    expect(server.sent('POST', '/hr/payroll/close')).toHaveLength(1);
  });
});
