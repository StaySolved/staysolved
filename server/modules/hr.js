// modules/hr.js
// HR and leave, rebuilt: leave types as the plant's
// list, every change to a balance a line in the person's ledger, earning by the plant's rule,
// asking and approving up the line a person reports to, unplanned absence, employee records,
// hours for payroll. services/leaveService.js. The app knows no country's leave law.
// How a declaration is read: modules/index.js.

module.exports = {
  key: 'hr',
  name: 'HR and leave',
  description: 'Leave types, balances in a ledger, asking and approving time off, and hours for payroll',
  defaultOn: false,

  api: [
    '/hr'
  ],

  // The role form shows a row per area with a level; a level holds its own permissions and
  // those of the levels before it (index.js)
  areas: [
    { key: 'hr', levels: ['supervisor', 'office'] }
  ],
  permissions: {
    VIEW_LEAVE_BALANCES: {
      name: 'View Leave Balances',
      description: 'See the leave balances and ledgers of other people (a person always sees their own)',
      group: 'hr',
      level: 'hr.office'
    },
    SEE_ABSENCES: {
      name: 'See Absences',
      description: 'See what kind each unplanned absence was (the tick itself is the shift report\'s)',
      group: 'hr',
      level: 'hr.supervisor'
    },
    VIEW_CONTACT_DETAILS: {
      name: 'View Contact Details',
      description: 'See the contact details on the records of the people who report to them (an emergency contact)',
      group: 'hr',
      level: 'hr.supervisor'
    },
    VIEW_HR_RECORDS: {
      name: 'View HR Records',
      description: 'See everyone\'s employee record, office-only fields too; each record opened is logged',
      group: 'hr',
      level: 'hr.office'
    },
    EDIT_HR_RECORDS: {
      name: 'Edit HR Records',
      description: 'Change the employee records and the fields they hold',
      group: 'hr',
      level: 'hr.office'
    },
    EXPORT_PAYROLL: {
      name: 'Export Payroll',
      description: 'Download the hours taken in a pay period by pay code, and close the period once it is sent',
      group: 'hr',
      level: 'hr.office'
    },
    VIEW_ATTENDANCE_POINTS: {
      name: 'View Attendance Points',
      description: 'See the attendance points of other people and where each came from (a person always sees their own)',
      group: 'hr',
      level: 'hr.office'
    },
    MANAGE_LEAVE: {
      name: 'Manage Leave',
      description: 'Set the leave types and groups, bring in opening balances, and correct a balance with a reason',
      group: 'hr',
      level: 'hr.office'
    }
  },

  pages: [
    // Everyone's own: balances, asking for time off, their requests and points, and what waits for them to answer
    { path: '/hr', page: 'MyLeave', menu: [{ in: 'user', label: 'myLeave' }] },
    { path: '/hr/people', page: 'LeavePeople', any: ['VIEW_LEAVE_BALANCES', 'MANAGE_LEAVE', 'VIEW_HR_RECORDS', 'EDIT_HR_RECORDS', 'VIEW_ATTENDANCE_POINTS'], menu: [{ in: 'manage', section: 'hr', label: 'leavePeople' }] },
    { path: '/hr/off', page: 'WhoIsOff', any: ['VIEW_SHIFT_REPORTS', 'VIEW_LEAVE_BALANCES'], menu: [{ in: 'manage', section: 'hr', label: 'whoIsOff' }] },
    { path: '/hr/payroll', page: 'Payroll', any: ['EXPORT_PAYROLL'], menu: [{ in: 'manage', section: 'hr', label: 'payroll' }] },
    { path: '/hr/setup', page: 'LeaveSetup', any: ['MANAGE_LEAVE', 'EDIT_HR_RECORDS'], menu: [{ in: 'manage', section: 'hr', label: 'leaveSetup' }] }
  ]
};
