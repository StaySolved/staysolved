// client/src/utils/issuePermissions.test.js

import { mayWith, workedOn } from './issuePermissions';

const operator = { id: 'u1', permissions: ['VIEW_LINES', 'CANCEL_OWN_REPORTS'] };
const technician = { id: 'u2', permissions: ['VIEW_LINES', 'WORK_ON_ISSUES', 'RESOLVE_ISSUES', 'DEFER_ISSUES', 'CANCEL_OWN_REPORTS', 'MAKE_FIXES_PERMANENT'] };
const supervisor = { id: 'u3', permissions: [...technician.permissions, 'EDIT_REPORTS', 'CORRECT_FIXES'] };
const admin = { id: 'u9', permissions: ['SUPER_ADMIN'] };
const jam = { _id: 'i1', status: 'in_progress', createdBy: { _id: 'u1' }, workNotes: [{ createdBy: 'u2', text: 'Looked' }, { createdBy: 'u3', text: 'Status changed', isSystemGenerated: true }] };
const fixed = { ...jam, status: 'resolved', resolvedBy: [{ _id: 'u2' }] };

describe('what a person may do with an issue', () => {
  it('an operator reports and changes their own report, and no more', () => {
    // (close: a call of their own that asks for no fix; a problem is closed with its fix)
    expect(mayWith(jam, operator)).toEqual({ take: false, resolve: false, close: true, see: false, leave: false, defer: false, reopen: true, edit: true, correct: false, makePermanent: false });
    expect(mayWith({ ...jam, createdBy: { _id: 'someone-else' } }, operator).close).toBe(false);
    expect(mayWith(fixed, operator).edit).toBe(false);
  });

  it('a technician works on it, resolves it, and sets aside what they worked on', () => {
    expect(mayWith(jam, technician)).toMatchObject({ take: true, resolve: true, defer: true, edit: false, makePermanent: true });
    expect(workedOn(jam, technician)).toBe(true);
    expect(mayWith({ ...jam, workNotes: [] }, technician).defer).toBe(false);
    // Their own fix is theirs to correct; someone else's is not
    expect(mayWith(fixed, technician).correct).toBe(true);
    expect(mayWith({ ...fixed, resolvedBy: [{ _id: 'u8' }] }, technician).correct).toBe(false);
  });

  it('a supervisor acts on other people\'s reports and fixes; a note the app wrote is not work on it', () => {
    expect(workedOn(jam, supervisor)).toBe(false);
    expect(mayWith(jam, supervisor)).toMatchObject({ defer: true, edit: true });
    expect(mayWith({ ...fixed, resolvedBy: [{ _id: 'u8' }] }, supervisor).correct).toBe(true);
  });

  it('an administrator may do all of it; nobody signed in, none', () => {
    // ("seen, coming" is for a call nobody has started; "I'm off it" for one the person is on)
    const { see, leave, ...rest } = mayWith(fixed, admin);
    expect(Object.values(rest).every(Boolean)).toBe(true);
    expect([see, leave]).toEqual([false, false]);
    const waiting = { ...jam, status: 'open' };
    expect(mayWith(waiting, admin).see).toBe(true);
    expect(mayWith({ ...waiting, seen: [{ by: admin.id }] }, admin).see).toBe(false);
    expect(mayWith({ ...jam, inProgressBy: [{ _id: admin.id }] }, admin).leave).toBe(true);
    expect(Object.values(mayWith(jam, null)).some(Boolean)).toBe(false);
  });
});
