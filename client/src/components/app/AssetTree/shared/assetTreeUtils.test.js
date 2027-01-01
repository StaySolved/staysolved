// client/src/components/app/AssetTree/shared/assetTreeUtils.test.js

import { typeGoesUnder, isRetired } from './assetTreeUtils';

// As the app's own types list what goes under them, with one kind the plant made itself
const types = [
  { key: 'plant', role: 'plant', allowedChildTypes: ['area', 'production_line', 'chiller'] },
  { key: 'area', role: 'area', allowedChildTypes: ['area', 'production_line', 'chiller'] },
  { key: 'production_line', role: 'line', allowedChildTypes: ['production_machine', 'tooling'] },
  { key: 'production_machine', role: 'station', allowedChildTypes: ['sensor'] },
  { key: 'hmi', role: 'station', allowedChildTypes: [] },
  { key: 'chiller', role: 'other', allowedChildTypes: ['sensor'] },
  { key: 'forklift', role: 'other', allowedChildTypes: [] },
  { key: 'press', role: 'line', allowedChildTypes: [] },
  { key: 'gauge_bench', role: 'station', allowedChildTypes: [] }
];

describe('what goes under what in the tree', () => {
  it('takes a type that the parent lists', () => {
    expect(typeGoesUnder('area', 'production_line', types)).toBe(true);
    expect(typeGoesUnder('plant', 'chiller', types)).toBe(true);
    expect(typeGoesUnder('production_line', 'area', types)).toBe(false);
  });

  it('takes anything where the parent lists nothing', () => {
    expect(typeGoesUnder('hmi', 'forklift', types)).toBe(true);
  });

  it('takes a plant\'s own kind wherever a type of the same role is listed', () => {
    expect(typeGoesUnder('area', 'press', types)).toBe(true);
    expect(typeGoesUnder('production_line', 'gauge_bench', types)).toBe(true);
    expect(typeGoesUnder('production_machine', 'press', types)).toBe(false);
  });

  it('keeps a type that is nothing in particular to where it is listed by name', () => {
    expect(typeGoesUnder('area', 'forklift', types)).toBe(false);
  });

  it('refuses a type it does not know', () => {
    expect(typeGoesUnder('area', 'spaceship', types)).toBe(false);
    expect(typeGoesUnder('spaceship', 'area', types)).toBe(false);
  });
});

describe('a retired node', () => {
  it('is one with a time it was switched off', () => {
    expect(isRetired({ switchedOffAt: '2026-11-25T10:00:00.000Z' })).toBe(true);
    expect(isRetired({ switchedOffAt: null })).toBe(false);
    expect(isRetired(undefined)).toBe(false);
  });
});
