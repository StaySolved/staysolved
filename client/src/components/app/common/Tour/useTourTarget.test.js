// client/src/components/app/common/Tour/useTourTarget.test.js
// Where a tour's card goes when what the stop talks about is too big to keep clear of it:
// the corner that covers least of it (the changeover chart's stop had the card over its
// legend, in the bottom corner, while the top corner was empty grid).

import { leastCovered } from './useTourTarget';

describe('a tour card over a target too big to clear', () => {
  beforeEach(() => {
    window.innerWidth = 1440;
    window.innerHeight = 814;
  });

  it('goes to the corner that covers least of it', () => {
    const card = { width: 410, height: 322 };
    // A wide chart from 268 to 655 down the screen: the top corners cover less of it
    const chart = { left: 120, right: 1308, top: 268, bottom: 655 };
    const corner = leastCovered(chart, card, 110);
    expect(corner.raised).toBe(true);
    expect(corner.side).toBe('right');
  });

  it('stays at the bottom where the target is near the top', () => {
    const card = { width: 410, height: 322 };
    const chart = { left: 120, right: 1308, top: 120, bottom: 560 };
    expect(leastCovered(chart, card, 110).raised).toBe(false);
  });
});
