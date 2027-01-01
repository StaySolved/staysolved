// client/src/components/app/SMED/AbandonWindow.test.js
// Giving up a changeover asks why, and says before it is done that the line stays as it is.

import React, { useState } from 'react';

import { createScreen } from '../../../testUtils/screen';
import AbandonWindow from './AbandonWindow';
import { kindSays, namesToolings, nextSays } from './utils/changeoverUtils';

let screen;
let asked;
let saves;

// The page closes the window when it asks (GOLDEN_RULES 16)
function Page() {
  const [open, setOpen] = useState(true);
  return open ? <AbandonWindow changeoverId="CHG-1" onAbandon={async (reason) => { asked.push(reason); return saves; }} onClose={() => setOpen(false)} /> : <p>closed</p>;
}

beforeEach(() => {
  screen = createScreen();
  asked = [];
  saves = true;
});

afterEach(() => screen.close());

describe('abandoning a changeover', () => {
  it('needs a reason, sends it, and closes when it was saved', async () => {
    screen.show(<Page />);
    // In the plant's own word for a line (a new plant says "line")
    expect(screen.text()).toContain('Nothing changes on the line');
    expect(screen.button('Abandon').disabled).toBe(true);
    screen.type(screen.field('Why it is abandoned'), 'Wrong die brought');
    screen.click(screen.button('Abandon'));
    await screen.settle();
    expect(asked).toEqual(['Wrong die brought']);
    expect(screen.text()).toContain('closed');
  });

  it('stays open for another try when it could not be saved, and a click inside does not close it', async () => {
    saves = false;
    screen.show(<Page />);
    screen.click(screen.field('Why it is abandoned'));
    screen.type(screen.field('Why it is abandoned'), 'Line needed back');
    screen.click(screen.button('Abandon'));
    await screen.settle();
    expect(screen.text()).not.toContain('closed');
    expect(screen.button('Abandon').disabled).toBe(false);
    screen.click(screen.button('Keep going'));
    expect(screen.text()).toContain('closed');
  });
});

describe('how a changeover says its kind', () => {
  it('names its kind and its target, either alone, or nothing', () => {
    expect(kindSays({ kind: { name: 'Coil change' }, targetMinutes: 15 })).toBe('Coil change · target 15 min');
    expect(kindSays({ kind: { name: 'Changeover' }, targetMinutes: null })).toBe('Changeover');
    expect(kindSays({ targetMinutes: 20 })).toBe('target 20 min');
    expect(kindSays({})).toBe('');
  });

  it('says what the line makes after it, where that was said', () => {
    expect(nextSays({ nextRun: { number: 'WO-12', products: [{ name: 'Oat Cookie' }] } })).toBe('Oat Cookie · WO-12');
    expect(nextSays({ nextRun: { number: '', products: [] } })).toBe('');
    expect(nextSays({})).toBe('');
  });

  it('knows a changeover that names no tooling', () => {
    expect(namesToolings({ toToolings: [] })).toBe(false);
    expect(namesToolings({})).toBe(false);
    expect(namesToolings({ toToolings: [{ tooling: 't1', name: 'Die A' }] })).toBe(true);
  });
});
