// client/src/components/app/common/Issues/SeenBefore.test.js
// "Seen before" suggests the fix that held, says when the most frequent fix kept coming
// back, and offers nothing to copy until a fix has held more than once. The cause a fix was
// for is said first: it is often not the cause of most of the past reports.

import React, { act } from 'react';

import { applyLanguage } from '../../../../i18n';
import { createScreen } from '../../../../testUtils/screen';
import { LanguageProvider } from '../../context/LanguageContext';
import { SeenBefore } from './SeenBefore';

let screen;
let used;
beforeEach(() => { screen = createScreen(); used = 0; });
afterEach(() => screen.close());

const fix = (labels, more) => ({
  rootCause: 'cause', rootCauseLabel: 'A cause', actions: ['a'], actionLabels: labels, times: 2, held: 2, proven: true, lastFixed: '2026-11-30T10:00:00.000Z', ...more
});
const data = more => ({
  total: 15,
  lineName: 'Line 3',
  topCause: { key: 'bad_roll', label: 'Film roll defect', times: 14 },
  bestFix: fix(['Realigned the splice table']),
  didNotHold: { ...fix(['Changed the film roll'], { times: 14, held: 1 }), cameBack: 13 },
  ...more
});

describe('seen before', () => {
  it('suggests the fix that held and names the one that kept coming back', () => {
    screen.show(<SeenBefore data={data()} onUseFix={() => { used += 1; }} />);
    expect(screen.text()).toContain('When the cause was A cause, this fix held: Realigned the splice table. Last done');
    expect(screen.text()).toContain('Changed the film roll: done 14 times, and it came back 13 times.');
    screen.click(screen.button('Use this fix'));
    expect(used).toBe(1);
  });

  it('says the cause first in the person\'s language too, by the plant\'s name for it there', async () => {
    await act(() => applyLanguage('es'));
    const named = { ...data().bestFix, rootCauseNames: { es: 'Empalme desalineado' }, actionNames: [{ es: 'Se realineó la mesa de empalme' }] };
    screen.show(<LanguageProvider user={{ id: 'u1', language: 'es' }}><SeenBefore data={data({ bestFix: named })} /></LanguageProvider>);
    await screen.settle();
    expect(screen.text()).toContain('Cuando la causa fue Empalme desalineado, funcionó esta solución: Se realineó la mesa de empalme.');
    await act(() => applyLanguage('en'));
  });

  it('offers nothing to copy when no fix has held yet', () => {
    screen.show(<SeenBefore data={data({ bestFix: fix(['Changed the film roll'], { times: 3, held: 0, proven: false }), didNotHold: null })} onUseFix={() => {}} />);
    expect(screen.text()).toContain('Nothing has held yet. Tried most: Changed the film roll.');
    expect(screen.text()).not.toContain('Use this fix');
  });

  it('says a fix held the one time it was tried, without calling it the fix or offering it', () => {
    screen.show(<SeenBefore data={data({ bestFix: fix(['Realigned the splice table'], { times: 1, held: 1, proven: false }), didNotHold: null })} onUseFix={() => {}} />);
    expect(screen.text()).toContain('When the cause was A cause, this held the one time it was tried, Nov 30: Realigned the splice table.');
    expect(screen.text()).toContain('Too soon to call it the fix.');
    expect(screen.text()).not.toContain('this fix held');
    expect(screen.text()).not.toContain('Use this fix');
  });
});
