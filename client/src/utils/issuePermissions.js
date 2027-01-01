// client/src/utils/issuePermissions.js
// What a person may do with an issue: each thing is its own permission, and some have a
// rule about whose the issue is on top. The server asks the same (routes/lineManagement.js,
// models/Issue.js); this is for showing a person only the buttons that will work for them.

import { hasPermission } from './permissions';

const idOf = thing => String(thing?._id || thing || '');

/** Whether the person has worked on the issue: a note of their own is on it */
export const workedOn = (issue, user) => (issue.workNotes || [])
  .some(note => idOf(note.createdBy) === String(user.id) && !note.isSystemGenerated);

/**
 * @param {object} issue
 * @param {object|null} user - with id and permissions
 * @returns {{ take, resolve, defer, reopen, edit, correct, makePermanent }} each true or false
 */
export function mayWith(issue, user) {
  if (!user || !issue) return { take: false, resolve: false, close: false, see: false, leave: false, defer: false, reopen: false, edit: false, correct: false, makePermanent: false };
  const can = key => hasPermission(user, key);
  const mine = idOf(issue.createdBy) === String(user.id);
  return {
    // "I'm on it", waiting for parts, picking a deferred issue up again
    take: can('WORK_ON_ISSUES'),
    // Resolve, monitor a fix, merge two reports of one problem
    resolve: can('RESOLVE_ISSUES'),
    // Close a call that asks for no fix (waiting for material, need help): whoever works on
    // issues, or the person who sent it
    close: can('WORK_ON_ISSUES') || mine,
    // "Seen, coming" before anyone starts: whoever works on issues and has not said so yet
    see: can('WORK_ON_ISSUES') && issue.status === 'open' && !(issue.seen || []).some(one => idOf(one.by) === String(user.id)),
    // "I'm off it": someone who is on it
    leave: can('WORK_ON_ISSUES') && issue.status === 'in_progress' && (issue.inProgressBy || []).some(person => idOf(person) === String(user.id)),
    // Set it aside: by someone who worked on it, or who may act on other people's reports
    defer: can('DEFER_ISSUES') && (workedOn(issue, user) || can('EDIT_REPORTS')),
    // Bring a deferred issue back to open: the person who reported it, or anyone who may defer
    reopen: mine || can('DEFER_ISSUES'),
    // Change or remove the report: one's own while it is not resolved, or anyone's
    edit: can('EDIT_REPORTS') || (mine && issue.status !== 'resolved' && can('CANCEL_OWN_REPORTS')),
    // Correct the recorded fix: the people who fixed it, or someone who may correct others'
    correct: issue.status === 'resolved' && ((issue.resolvedBy || []).some(person => idOf(person) === String(user.id)) || can('CORRECT_FIXES')),
    makePermanent: can('MAKE_FIXES_PERMANENT')
  };
}
