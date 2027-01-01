// client/src/components/app/PLCMonitoring/components/SignalModal.test.js
// A signal's limits, and the call it opens once it has been outside them a while.

import React from 'react';

import { createScreen, fakeServer } from '../../../../testUtils/screen';
import SignalModal from './SignalModal';

const signal = { _id: 'sg1', name: 'Seal jaw temp', nodeId: 'ns=4;s=GVL.Seal', dataType: 'REAL', unit: 'C', gateway: { _id: 'g1' }, monitoring: { isEnabled: true, recordHistory: false } };

let screen;
beforeEach(() => { screen = createScreen(); });
afterEach(() => screen.close());

describe('a signal\'s limits', () => {
  it('are kept with the minutes after which it opens a call, and for which problem', async () => {
    const server = fakeServer({ 'GET /problems': { problems: [{ _id: 'p1', problemName: 'Seal too hot', isActive: true }] }, 'PUT /plc/signals/:id': { ...signal } });
    screen.show(<SignalModal isOpen onClose={() => {}} onSuccess={() => {}} signal={signal} gateways={[{ _id: 'g1', name: 'Seal gateway' }]} />);
    await screen.settle();
    expect(document.querySelector('[data-testid="signal-limits"]')).toBeNull();
    screen.click(document.querySelector('input[aria-label="It has limits"]'));
    screen.type(document.querySelector('#signal-low'), '150');
    screen.type(document.querySelector('#signal-high'), '200');
    screen.type(document.querySelector('#signal-call-after'), '2');
    await screen.settle();
    screen.type(document.querySelector('#signal-problem'), 'p1');
    screen.click([...document.querySelectorAll('button')].find(button => /Update|Save/.test(button.textContent)));
    await screen.settle();
    expect(server.sent('PUT', '/plc/signals/sg1')[0].body.alerts).toEqual({ enabled: true, lowLimit: 150, highLimit: 200, triggerOnValue: null, callAfterSeconds: 120, problem: 'p1' });
  });
});
