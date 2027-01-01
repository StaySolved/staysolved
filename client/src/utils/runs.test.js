// client/src/utils/runs.test.js

import { runSays } from './runs';

describe('how a run reads', () => {
  it('names its products and its number', () => {
    expect(runSays({ products: [{ name: 'Oat Cookie' }, { name: 'Wafer' }], number: 'WO-881' })).toBe('Oat Cookie, Wafer · WO-881');
  });

  it('reads with a product alone, or a number alone (a job shop)', () => {
    expect(runSays({ products: [{ name: 'Oat Cookie' }], number: '' })).toBe('Oat Cookie');
    expect(runSays({ products: [], number: 'JOB 17' })).toBe('JOB 17');
  });

  it("names its products in the person's language where the plant has named them", () => {
    const spanish = (item, field) => item.names?.es || item[field];
    const run = { products: [{ name: 'Oat Cookie', names: { es: 'Galleta de avena' } }, { name: 'Wafer' }], number: 'WO-881' };
    expect(runSays(run, spanish)).toBe('Galleta de avena, Wafer · WO-881');
  });

  it('is empty when the line has no run', () => {
    expect(runSays(null)).toBe('');
    expect(runSays(undefined)).toBe('');
  });
});
