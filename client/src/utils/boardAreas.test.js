// client/src/utils/boardAreas.test.js

import { linesByArea, foldsQuietAreas, FOLD_QUIET_ABOVE } from './boardAreas';

const bakery = { _id: 'a1', name: 'Bakery', order: 2 };
const packing = { _id: 'a2', name: 'Packing', order: 1 };
const line = (name, area, open = 0) => ({ _id: name, name, area, openIssuesCount: open });

describe('the board\'s lines by area', () => {
  it('is one group with no name when the plant has no areas', () => {
    const groups = linesByArea([line('Line 1', null), line('Line 2', null, 1)]);
    expect(groups).toHaveLength(1);
    expect(groups[0]).toMatchObject({ area: null, open: 1, quiet: false });
    expect(groups[0].lines.map(l => l.name)).toEqual(['Line 1', 'Line 2']);
  });

  it('puts the areas in the plant\'s order, the lines of no area last, and keeps the lines as they came', () => {
    const groups = linesByArea([line('Oven 2', bakery), line('Wrapper', packing), line('Compressor', null), line('Oven 1', bakery)]);
    expect(groups.map(g => g.area?.name || '')).toEqual(['Packing', 'Bakery', '']);
    expect(groups[1].lines.map(l => l.name)).toEqual(['Oven 2', 'Oven 1']);
  });

  it('calls an area quiet when nothing is open in it', () => {
    const lines = [line('Oven 1', bakery), line('Oven 2', bakery), line('Wrapper', packing, 2), line('Sealer', packing)];
    const [pack, bake] = linesByArea(lines);
    expect([pack.open, pack.quiet, bake.open, bake.quiet]).toEqual([1, false, 0, true]);
    // So is a fix that waits on a long-term action
    expect(linesByArea([{ ...line('Oven 1', bakery), longTermIssuesCount: 1 }])[0].quiet).toBe(false);
  });

  it('folds quiet areas only on a board too big to see at once', () => {
    const board = count => Array.from({ length: count }, (_, i) => line(`Line ${i}`, bakery));
    expect(foldsQuietAreas(board(4))).toBe(false);
    expect(foldsQuietAreas(board(FOLD_QUIET_ABOVE))).toBe(false);
    expect(foldsQuietAreas(board(FOLD_QUIET_ABOVE + 1))).toBe(true);
  });

  it('puts the person\'s own areas first, and never calls them quiet', () => {
    const mixing = { _id: 'a1', name: 'Mixing', order: 1 };
    const packing = { _id: 'a2', name: 'Packing', order: 2 };
    const lines = [{ _id: 'l1', name: 'Line 1', area: mixing, openIssuesCount: 1 }, { _id: 'l2', name: 'Line 2', area: packing }];
    expect(linesByArea(lines).map(group => group.area.name)).toEqual(['Mixing', 'Packing']);
    const mine = linesByArea(lines, ['a2']);
    expect(mine.map(group => [group.area.name, group.mine, group.quiet])).toEqual([['Packing', true, false], ['Mixing', false, false]]);
  });
});
