// config/rules.js
// The plant's numbers: each a rule the app follows, with the default it had
// when it was written into the code. services/ruleService.js reads this; a rule is added
// here and nowhere else, and read with ruleService.get(key).
//
//   type     'number' (a whole number from min to max) or 'yes_no'
//   default  what a plant gets until it says otherwise
//   module   the module it belongs to: the set-up page shows it while that module is on
//   says     what the rule is, for the API and the logs (the page has its own words per language)
//   group    the heading the set-up page lists it under

const compliance = require('./complianceConfig');
/** A setting from the environment, kept inside a rule's limits */
const within = (value, min, max) => Math.min(max, Math.max(min, Math.round(value)));

module.exports = {
  cameBackDays: {
    group: 'fixes', type: 'number', default: 7, min: 1, max: 90,
    says: 'A fix did not hold when the same problem is back on the same line within this many days, and is fixed with the same root cause again'
  },
  seenBeforeAfter: {
    group: 'fixes', type: 'number', default: 2, min: 1, max: 20,
    says: '"Seen before" is shown once a problem has this many past fixes on the line'
  },
  pmSuggestionTimes: {
    group: 'pm', type: 'number', default: 3, min: 2, max: 20, module: 'pm',
    says: 'A PM task is suggested when a root cause was fixed this many times on one line'
  },
  pmSuggestionDays: {
    group: 'pm', type: 'number', default: 28, min: 7, max: 180, module: 'pm',
    says: '...within this many days'
  },
  // (an install that set SESSION_IDLE_TIMEOUT_MS keeps that as where the rule starts)
  idleMinutes: {
    group: 'signIn', type: 'number', default: within(compliance.SESSION_IDLE_TIMEOUT_MS / 60000, 5, 720), min: 5, max: 720,
    says: 'A person is signed out after this many minutes without touching the app (a wall display never is)'
  },
  // Sign-in. Each starts at what the server's settings said (config/complianceConfig.js), so
  // an install that set one of them in its environment keeps that as where the rule starts.
  passwordExpiryDays: {
    group: 'signIn', type: 'number', default: within(compliance.PASSWORD_EXPIRY_DAYS, 30, 3650), min: 30, max: 3650,
    says: 'A password has to be changed after this many days (a PIN never expires by itself)'
  },
  passwordHistoryCount: {
    group: 'signIn', type: 'number', default: within(compliance.PASSWORD_HISTORY_COUNT, 1, 24), min: 1, max: 24,
    says: 'A new password cannot be one of the last this many'
  },
  loginMaxAttempts: {
    group: 'signIn', type: 'number', default: within(compliance.LOGIN_MAX_ATTEMPTS, 3, 20), min: 3, max: 20,
    says: 'An account is locked after this many wrong passwords or PINs in a row'
  },
  loginLockMinutes: {
    group: 'signIn', type: 'number', default: within(Math.round(compliance.LOGIN_LOCK_DURATION_MS / 60000), 1, 1440), min: 1, max: 1440,
    says: '...for this many minutes'
  },

  // What a person signs with their password (and their two-factor code where they use one).
  // Changes to who may do what, a reset of someone's password and removing a person are
  // always signed: those are not a plant's to switch off.
  signChangeovers: {
    group: 'signed', type: 'yes_no', default: true, module: 'changeovers',
    says: 'Completing or cancelling a changeover is signed'
  },
  signChecklistTemplates: {
    group: 'signed', type: 'yes_no', default: true, module: 'changeovers',
    says: 'A change to a changeover checklist is signed'
  },
  signDispositions: {
    group: 'signed', type: 'yes_no', default: false, module: 'quality',
    says: 'A disposition of held product is signed'
  },
  approveDocuments: {
    group: 'documents', type: 'yes_no', default: false, module: 'documents',
    says: 'A new revision of a document waits for someone else to approve it before it is the one in use'
  },
  // Asking for time off (HR, services/leaveRequestService.js). 0 is "no such rule".
  leaveNoticeDays: {
    group: 'hr', type: 'number', default: 0, min: 0, max: 365, module: 'hr',
    says: 'Time off that needs approving is asked for this many days ahead'
  },
  leaveMaxOff: {
    group: 'hr', type: 'number', default: 0, min: 0, max: 100, module: 'hr',
    says: 'At most this many people of a crew or a trade off on a day (the approver can go over it with a reason)'
  },
  leaveSecondOverDays: {
    group: 'hr', type: 'number', default: 0, min: 0, max: 365, module: 'hr',
    says: 'Time off of more than this many days needs a second approval, by the approver\'s own manager'
  },
  // Attendance points: their own switch inside HR, off by default
  attendancePoints: {
    group: 'hr', type: 'yes_no', default: false, module: 'hr',
    says: 'Unplanned absences score attendance points (each kind scores what the plant says; a protected kind never does)'
  },
  attendancePointsDays: {
    group: 'hr', type: 'number', default: 365, min: 30, max: 1095, module: 'hr',
    says: '...a point drops off after this many days'
  },
  attendancePointsThreshold: {
    group: 'hr', type: 'number', default: 0, min: 0, max: 100, module: 'hr',
    says: '...reaching this many makes an action for whom the person reports to, and decides nothing by itself (0: never)'
  },
  // When a problem-solving record is offered for a problem
  problemSolvingTimes: {
    group: 'problemSolving', type: 'number', default: 3, min: 2, max: 50, module: 'problem_solving',
    says: 'A problem-solving record is offered once a problem has had this many calls on a line'
  },
  problemSolvingDays: {
    group: 'problemSolving', type: 'number', default: 28, min: 7, max: 365, module: 'problem_solving',
    says: '...within this many days (its calls from then are the record\'s from the start)'
  },
  // Who approves a purchase request: off, or by amount, or by kind (a service)
  purchaseApproval: {
    group: 'purchasing', type: 'yes_no', default: false, module: 'purchasing',
    says: 'A purchase request waits for someone to approve it before it is ordered'
  },
  purchaseApproveAbove: {
    group: 'purchasing', type: 'number', default: 0, min: 0, max: 1000000, module: 'purchasing',
    says: '...when its estimate is above this amount (0: every request; one with no estimate waits too)'
  },
  purchaseApproveServices: {
    group: 'purchasing', type: 'yes_no', default: true, module: 'purchasing',
    says: '...and a service always waits, whatever its amount'
  },
  // A line may run before its first piece is accepted; with this on, whoever starts a run
  // while one waits on the line says why
  firstPieceReason: {
    group: 'quality', type: 'yes_no', default: false,
    says: 'Starting a run on a line while its first piece waits to be accepted asks why'
  },
  // How long the audit log keeps an entry (services/auditRetentionService.js). The plant's
  // choice: what its customers, auditors or law ask of it. 0 keeps every entry.
  auditLogYears: {
    group: 'records', type: 'number', default: 0, min: 0, max: 50,
    says: 'The audit log keeps an entry this many years, then removes it (0: kept forever)'
  },
  holdPlacerMayRelease: {
    group: 'quality', type: 'yes_no', default: true, module: 'quality',
    says: 'The person who placed a hold may also disposition it'
  }
};
