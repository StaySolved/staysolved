// server/simulator/random.js
// Seeded random numbers for the simulator, so the same pack gives the same plant
// every time (only the dates move to "now").

/** mulberry32: small, fast, seedable */
function createRandom(seed) {
  let state = seed >>> 0;
  const next = () => {
    state = (state + 0x6D2B79F5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  const random = {
    next,
    /** Integer in [min, max] */
    int: (min, max) => min + Math.floor(next() * (max - min + 1)),
    /** true with probability p */
    chance: p => next() < p,
    pick: list => list[Math.floor(next() * list.length)],
    /** Pick from [[item, weight], ...] */
    weighted: (pairs) => {
      const total = pairs.reduce((sum, [, w]) => sum + w, 0);
      let r = next() * total;
      for (const [item, w] of pairs) {
        r -= w;
        if (r < 0) return item;
      }
      return pairs[pairs.length - 1][0];
    },
    /** Poisson count with mean lambda (Knuth) */
    poisson: (lambda) => {
      if (lambda <= 0) return 0;
      const limit = Math.exp(-lambda);
      let k = 0;
      let p = 1;
      do { k += 1; p *= next(); } while (p > limit);
      return k - 1;
    },
    /** Log-normal around a median; sigma 0.5 gives a realistic long tail */
    lognormal: (median, sigma = 0.5) => {
      const u1 = Math.max(next(), 1e-12);
      const u2 = next();
      const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
      return median * Math.exp(sigma * z);
    }
  };
  return random;
}

module.exports = { createRandom };
