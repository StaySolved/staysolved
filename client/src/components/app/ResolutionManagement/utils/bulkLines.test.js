// client/src/components/app/ResolutionManagement/utils/bulkLines.test.js

import { bulkLines, bulkOptions, keyFor, KEY_MAX_LENGTH } from './bulkLines';

describe('bulk import text', () => {
  it('keeps the non-empty lines, trimmed', () => {
    expect(bulkLines('  Product jam \n\n   \nBelt off track\r\n')).toEqual(['Product jam', 'Belt off track']);
    expect(bulkLines('')).toEqual([]);
  });

  it('reads "key | label" and makes a key for a bare label', () => {
    expect(bulkOptions('worn_part | Worn part\nOperator error')).toEqual([
      { key: 'worn_part', label: 'Worn part' },
      { key: 'operator_error', label: 'Operator error' }
    ]);
  });

  it('makes keys the server accepts: lowercase letters, numbers and underscores, 50 at most', () => {
    expect(keyFor('Oil / grease leak (gearbox)')).toBe('oil_grease_leak_gearbox');
    const long = keyFor('A very long root cause label that goes on well past what a key may hold');
    expect(long.length).toBeLessThanOrEqual(KEY_MAX_LENGTH);
    expect(long).toMatch(/^[a-z0-9_]+$/);
  });
});
