// client/src/components/app/AuditLog/utils/changes.test.js

import { changesOf } from './changes';

describe('what a record of the trail changed', () => {
  it('lists only the fields that differ, by their full name', () => {
    expect(changesOf({ options: { activityStats: false, anonymousSafetyReports: false } }, { options: { activityStats: true, anonymousSafetyReports: false } }))
      .toEqual([{ field: 'options.activityStats', before: 'false', after: 'true' }]);
  });

  it('shows a field that was added or taken away with nothing on the other side', () => {
    expect(changesOf(null, { name: 'Line 4' })).toEqual([{ field: 'name', before: '', after: 'Line 4' }]);
    expect(changesOf({ name: 'Line 4' }, null)).toEqual([{ field: 'name', before: 'Line 4', after: '' }]);
  });

  it('reads a list that changed as what was added and what was taken away', () => {
    expect(changesOf({ permissions: ['VIEW_KAIZEN', 'VIEW_PM'] }, { permissions: ['VIEW_KAIZEN', 'CREATE_KAIZEN'] }))
      .toEqual([{ field: 'permissions', added: ['CREATE_KAIZEN'], removed: ['VIEW_PM'] }]);
    expect(changesOf(null, { tags: ['a'] })).toEqual([{ field: 'tags', added: ['a'], removed: [] }]);
  });

  it('keeps a long value short', () => {
    expect(changesOf({}, { note: 'x'.repeat(200) })[0].after).toHaveLength(81);
  });

  it('is empty when nothing differs', () => {
    expect(changesOf({ a: 1 }, { a: 1 })).toEqual([]);
    // No value before and an empty one after is nothing a reader can see
    expect(changesOf({}, { reason: null, tags: [] })).toEqual([]);
    expect(changesOf(null, null)).toEqual([]);
  });
});
