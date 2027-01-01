// client/src/utils/tourState.test.js
import { createTourState } from './tourState';

describe('createTourState', () => {
  beforeEach(() => sessionStorage.clear());

  test('a tour starts at its first stop, moves and ends, and tells whoever listens', () => {
    const tour = createTourState('test-tour');
    const seen = [];
    const stop = tour.onChange(() => seen.push(tour.get()));
    expect(tour.get()).toBeNull();
    tour.start();
    tour.setStop(3);
    tour.end();
    expect(seen).toEqual([{ stop: 0 }, { stop: 3 }, null]);
    stop();
    tour.start();
    expect(seen).toHaveLength(3);
  });

  test('it is kept for the browser session, and two tours do not share a place', () => {
    createTourState('test-tour').setStop(2);
    expect(createTourState('test-tour').get()).toEqual({ stop: 2 });
    expect(createTourState('another-tour').get()).toBeNull();
  });
});
