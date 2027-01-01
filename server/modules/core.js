// modules/core.js
// The core: the board and its issues, lines, tooling, products, the plant's tree, people and roles,
// analytics, Help and the plant's settings. Always on; it has no switch.
// How a declaration is read: modules/index.js.

module.exports = {
  key: 'core',
  name: 'Core',

  api: [
    '/health',
    '/auth',
    '/setup',
    '/demo',
    '/users',
    '/lines',
    '/runs',
    '/belongs-to',
    '/crews',
    '/calendar',
    '/forms',
    '/call-kinds',
    '/actions',
    '/lists',
    '/checks',
    '/tell',
    '/waiting',
    '/views',
    '/numbers',
    '/out',
    '/config-file',
    '/install',
    '/display-links',
    '/tablets',
    '/thing-notes',
    '/trades',
    '/absences',
    '/tooling',
    '/products',
    '/analytics',
    '/problems',
    '/plant-settings',
    '/rbac',
    '/audit-log',
    '/dashboard',
    '/timeline',
    '/resolution',
    '/long-term-reasons',
    '/help',
    '/user-stats',
    '/shift-handover',
    '/activity',
    '/asset-types',
    '/asset-tree',
    '/asset-documents',
    // Merlin's AI settings stay reachable while Merlin is off, so an administrator can add a key
    '/ai/llm-config'
  ],

  // The role form shows a row per area with a level; a level holds its own permissions and
  // those of the levels before it (index.js)
  areas: [
    { key: 'lines', levels: ['report', 'run', 'fix', 'lead'] },
    { key: 'shift', levels: ['see', 'run'] },
    { key: 'actions', levels: ['see', 'manage'] },
    { key: 'checks', levels: ['do', 'plan'] },
    { key: 'setup', levels: ['see', 'lists', 'manage'] },
    { key: 'numbers', levels: ['see'] },
    { key: 'people', levels: ['see', 'manage', 'roles'] },
    { key: 'settings', levels: ['settings', 'install'] },
    { key: 'audit', levels: ['read', 'export'] }
  ],
  permissions: {
    VIEW_DASHBOARD: {
      name: 'View Dashboard',
      description: 'Access main dashboard and overview screens',
      group: 'dashboard',
      level: 'lines.report'
    },

    VIEW_LINES: {
      name: 'View Lines',
      description: 'Access line listings, details, and status information',
      group: 'lines',
      level: 'lines.report'
    },
    MANAGE_LINES: {
      name: 'Manage Lines',
      description: 'Create, edit, and delete line records',
      group: 'lines',
      level: 'setup.manage'
    },
    MANAGE_RUNS: {
      name: 'Start and End Runs',
      description: 'Say what a line is making: start a run, end it, note a lot, plan the next, correct one afterwards',
      group: 'lines',
      level: 'lines.run'
    },
    // What a person does with an issue, each its own permission (seeing the lines used to
    // cover all of it). Reporting a problem and adding a note stay with seeing the lines.
    WORK_ON_ISSUES: {
      name: 'Work on Issues',
      description: 'Take an issue ("I\'m on it"), say it waits for parts, pick it up again',
      group: 'issues',
      level: 'lines.fix'
    },
    RESOLVE_ISSUES: {
      name: 'Resolve Issues',
      description: 'Close an issue with its root cause and what fixed it, monitor a fix, and merge two reports of one problem',
      group: 'issues',
      level: 'lines.fix'
    },
    DEFER_ISSUES: {
      name: 'Defer Issues',
      description: 'Set an issue aside for a long-term fix, and bring one back',
      group: 'issues',
      level: 'lines.fix'
    },
    CANCEL_OWN_REPORTS: {
      name: 'Change or Cancel Own Reports',
      description: 'Change or remove a report of one\'s own while it is not resolved',
      group: 'issues',
      level: 'lines.run'
    },
    EDIT_REPORTS: {
      name: 'Edit Other People\'s Reports',
      description: 'Change or remove a report someone else made, and defer an issue one has not worked on',
      group: 'issues',
      level: 'lines.lead'
    },
    CORRECT_FIXES: {
      name: 'Correct Other People\'s Fixes',
      description: 'Correct the recorded fix of an issue someone else resolved (the people who fixed it can correct their own)',
      group: 'issues',
      level: 'lines.lead'
    },
    MAKE_FIXES_PERMANENT: {
      name: 'Mark Fixes Permanent',
      description: 'Say that a temporary fix was made permanent',
      group: 'issues',
      level: 'lines.fix'
    },
    WRITE_HANDOVER: {
      name: 'Write the Handover Note',
      description: 'Write or change a shift\'s handover note',
      group: 'issues',
      level: 'shift.run'
    },
    VIEW_TOOLING: {
      name: 'View Tooling',
      description: 'Access tooling listings, specifications, and status',
      group: 'lines',
      level: 'setup.see'
    },
    MANAGE_TOOLING: {
      name: 'Manage Tooling',
      description: 'Create, edit, and delete tooling records',
      group: 'lines',
      level: 'setup.manage'
    },
    VIEW_PRODUCTS: {
      name: 'View Products',
      description: 'Access product listings, specifications, and inventory',
      group: 'lines',
      level: 'setup.see'
    },
    MANAGE_PRODUCTS: {
      name: 'Manage Products',
      description: 'Create, edit, and delete product records',
      group: 'lines',
      level: 'setup.manage'
    },

    VIEW_ASSET_TREE: {
      name: 'View Asset Tree',
      description: 'Access the hierarchical asset tree and view asset details',
      group: 'assets',
      level: 'setup.see'
    },
    MANAGE_ASSET_TREE: {
      name: 'Manage Asset Tree',
      description: 'Create, edit, move, and delete assets in the asset tree',
      group: 'assets',
      level: 'setup.manage'
    },
    MANAGE_ASSET_TYPES: {
      name: 'Manage Asset Types',
      description: 'Create, edit, and delete asset type definitions and their own fields',
      group: 'assets',
      level: 'setup.manage'
    },

    VIEW_SHIFT_REPORTS: {
      name: 'View Shift Reports',
      description: 'Access shift-based production and performance reports',
      group: 'reports',
      level: 'shift.see'
    },
    MARK_ABSENT: {
      name: 'Mark People Absent',
      description: 'Tick a person absent for a shift, or from a time in it, on that shift\'s report',
      group: 'reports',
      level: 'shift.run'
    },
    // Anyone signed in works the actions that are theirs; these two are about other people's
    VIEW_ACTIONS: {
      name: 'View the Plant\'s Actions',
      description: 'See every open action in the plant, whoever owns it, and what is overdue',
      group: 'issues',
      level: 'actions.see'
    },
    MANAGE_ACTIONS: {
      name: 'Manage Actions',
      description: 'Add an action for another person, give an action to someone else, and change, park or close anyone\'s',
      group: 'issues',
      level: 'actions.manage'
    },
    // Checks: a set of the plant's questions done at a place (PM, audits, changeover
    // checklists and inspection checks are kinds of check)
    VIEW_CHECKS: {
      name: 'View Checks',
      description: 'See the checks the plant has planned, which are open and what was answered',
      group: 'issues',
      level: 'checks.do'
    },
    DO_CHECKS: {
      name: 'Do Checks',
      description: 'Start a check, answer its questions, confirm one as the second person and finish it',
      group: 'issues',
      level: 'checks.do'
    },
    ACCEPT_FIRST_PIECE: {
      name: 'Accept a First Piece',
      description: 'Finish a first-piece check: the line runs on what it says',
      group: 'issues',
      alone: true
    },
    MANAGE_TELL_RULES: {
      name: 'Manage Who Is Told',
      description: 'Write the rules for who is told about what, and see what was sent',
      group: 'system',
      level: 'settings.settings'
    },
    MANAGE_TELL_CHANNELS: {
      name: 'Set Up The Plant\'s Channels',
      description: 'Say where the plant\'s own channels send to (Slack, Teams, Telegram, another system) and send a test',
      group: 'system',
      level: 'settings.install'
    },
    VIEW_INSTALL: {
      name: 'View About This Install',
      description: 'See what this install is using, where data leaves the building, every token and what is known of the last backup',
      group: 'system',
      level: 'settings.install'
    },
    MANAGE_CONFIG_FILE: {
      name: 'Take The Configuration Out Or Bring One In',
      description: 'Save the plant\'s whole set-up as one file, and bring a set-up in from such a file',
      group: 'system',
      level: 'settings.install'
    },
    MANAGE_TABLETS: {
      name: 'Manage Shared Tablets',
      description: 'Register a shared tablet, where people tap their name and type their PIN, and take a registration back',
      group: 'system',
      level: 'settings.install'
    },
    MANAGE_DISPLAY_LINKS: {
      name: 'Manage Wall Display Links',
      description: 'Make and take back the links that sign a wall display in with no keyboard',
      group: 'system',
      level: 'settings.install'
    },
    MANAGE_API_TOKENS: {
      name: 'Manage Read-Only Tokens',
      description: 'Make and take back the read-only tokens that let a spreadsheet or a reporting tool fetch the plant\'s numbers',
      group: 'system',
      level: 'settings.install'
    },
    MANAGE_ON_CALL: {
      name: 'Say Who Is On Call',
      description: 'Say who is on call for each trade this week and next',
      group: 'system',
      level: 'shift.run'
    },
    MANAGE_CHECKS: {
      name: 'Manage Checks',
      description: 'Write the checks: what each asks, where it is done and whether a second person confirms it',
      group: 'issues',
      level: 'checks.plan'
    },
    MANAGE_PROBLEMS: {
      name: 'Manage Problems',
      description: 'Create, edit, and resolve problem reports',
      group: 'reports',
      level: 'setup.lists'
    },
    MANAGE_RESOLUTION_OPTIONS: {
      name: 'Manage Resolution Options',
      description: 'Create, edit, and delete root causes and actions taken options',
      group: 'reports',
      level: 'setup.lists'
    },
    MANAGE_LONG_TERM_REASONS: {
      name: 'Manage Long-Term Reasons',
      description: 'Create, edit, and delete long-term action deferral reasons',
      group: 'reports',
      level: 'setup.lists'
    },

    VIEW_ANALYTICS: {
      name: 'View Analytics',
      description: 'Access analytics dashboards and performance metrics',
      group: 'analytics',
      level: 'numbers.see'
    },
    VIEW_KNOWLEDGE_REPORT: {
      name: 'View Who Can Fix What',
      description: 'See, in Issue Analytics, which problems on which lines only one person has been fixing',
      group: 'analytics',
      alone: true
    },
    VIEW_USER_STATS: {
      name: 'View User Stats',
      description: 'Access personal performance statistics and team member stats on the My Stats page',
      group: 'analytics',
      alone: true
    },

    VIEW_USERS: {
      name: 'View Users',
      description: 'View user lists for assignments and dropdowns across modules',
      group: 'users',
      level: 'people.see'
    },
    MANAGE_USERS: {
      name: 'Manage Users',
      description: 'Create, edit, delete, and view user accounts',
      group: 'users',
      level: 'people.manage'
    },
    MANAGE_PERMISSIONS: {
      name: 'Manage Permissions',
      description: 'Create, edit, and delete system permissions',
      group: 'users',
      level: 'people.roles'
    },
    MANAGE_ROLES: {
      name: 'Manage Roles',
      description: 'Create, edit, delete, and configure user roles',
      group: 'users',
      level: 'people.roles'
    },
    ASSIGN_ROLES: {
      name: 'Assign Roles',
      description: 'Assign and remove roles from user accounts',
      group: 'users',
      level: 'people.manage'
    },
    ACCESS_ADMIN_PANEL: {
      name: 'Access Admin Panel',
      description: 'Access administrative functions and system management',
      group: 'users',
      level: 'people.roles'
    },
    MANAGE_PLANT_SETTINGS: {
      name: 'Manage Plant Settings',
      description: 'Change plant-wide settings, such as the words used for machines, tooling, products and setup sheets',
      group: 'users',
      level: 'settings.settings'
    },
    MANAGE_HELP_ARTICLES: {
      name: 'Manage Help Articles',
      description: 'Create, edit, delete, and manage help/how-to documentation articles',
      group: 'users',
      level: 'settings.settings'
    },
    // The trail names people and what they did, so no starter role gets it
    VIEW_AUDIT_LOG: {
      name: 'View Audit Log',
      description: 'Read the trail of who changed what, when and why',
      group: 'users',
      level: 'audit.read'
    },
    EXPORT_AUDIT_LOG: {
      name: 'Export Audit Log',
      description: 'Take a date range of the audit log out of the app as a spreadsheet',
      group: 'users',
      level: 'audit.export'
    },
    SUPER_ADMIN: {
      name: 'Super Admin',
      description: 'Full administrative override - can delete any content regardless of ownership across all modules',
      group: 'users',
      administratorOnly: true
    }
  },

  pages: [
    // The board. The wall display is the same page for a big screen: only the lines with a problem
    { path: '/dashboard', page: 'Dashboard', any: ['VIEW_DASHBOARD'], menu: [{ in: 'operations', section: 'dashboard', label: 'mainDashboard' }, { in: 'operations', section: 'dashboard', label: 'wallDisplay', to: '/dashboard?display=wall' }] },
    { path: '/shift-report', page: 'ShiftReport', any: ['VIEW_SHIFT_REPORTS'], menu: [{ in: 'operations', section: 'dashboard', label: 'shiftReport' }] },
    { path: '/timeline', page: 'Timeline', any: ['VIEW_LINES'], menu: [{ in: 'operations', section: 'dashboard', label: 'lineTimeline' }] },
    { path: '/issue-analytics', page: 'IssueAnalytics', any: ['VIEW_ANALYTICS'], menu: [{ in: 'operations', section: 'dashboard', label: 'issueAnalytics' }] },
    // One page of the plant's numbers, each with its target (services/numberService.js)
    { path: '/numbers', page: 'Numbers', any: ['VIEW_ANALYTICS'], menu: [{ in: 'operations', section: 'dashboard', label: 'plantNumbers' }] },
    // Twelve months of one line on one page (services/lineYearService.js)
    { path: '/line-year', page: 'LineYear', any: ['VIEW_ANALYTICS'], menu: [{ in: 'operations', section: 'dashboard', label: 'lineYear' }] },
    // What is to be done, by whom and by when
    // (offered with the board: a person with no part in the floor's work does not start here)
    // The checks to do and the ones done; whoever manages them writes the plans here too
    { path: '/checks', page: 'Checks', any: ['VIEW_CHECKS'], menu: [{ in: 'operations', section: 'dashboard', label: 'checks' }] },
    { path: '/actions', page: 'Actions', any: ['VIEW_DASHBOARD'], menu: [{ in: 'operations', section: 'dashboard', label: 'actions' }] },
    // What happened to the problems this person reported
    { path: '/my-reports', page: 'MyReports', any: ['VIEW_LINES'], menu: [{ in: 'user', label: 'myReports' }] },
    // What is this person's to do, from whatever is switched on (services/waitingService.js)
    { path: '/waiting', page: 'Waiting', menu: [{ in: 'user', label: 'waitingForMe' }] },
    // What the plant's rules told this person (services/tellService.js)
    { path: '/notices', page: 'Notices', menu: [{ in: 'user', label: 'notices' }] },
    // Who is on call for each trade this week (anyone who sees the board reads it)
    { path: '/on-call', page: 'OnCall', any: ['VIEW_DASHBOARD'], menu: [{ in: 'operations', section: 'dashboard', label: 'onCall' }] },
    { path: '/my-stats', page: 'UserStats', any: ['VIEW_USER_STATS'], menu: [{ in: 'user', label: 'myStats' }] },
    { path: '/profile', page: 'Profile' },
    { path: '/assets', page: 'AssetManagement', any: ['VIEW_LINES', 'VIEW_TOOLING', 'VIEW_PRODUCTS', 'MANAGE_LINES', 'MANAGE_TOOLING'], menu: [{ in: 'setup', section: 'assets', label: 'assetsList', any: ['MANAGE_LINES', 'MANAGE_TOOLING', 'MANAGE_PRODUCTS'] }] },
    { path: '/assets/:tab', page: 'AssetManagement', any: ['VIEW_LINES', 'VIEW_TOOLING', 'VIEW_PRODUCTS', 'MANAGE_LINES', 'MANAGE_TOOLING'] },
    { path: '/asset-tree', page: 'AssetTree', any: ['VIEW_ASSET_TREE'], menu: [{ in: 'setup', section: 'assets', label: 'assetTree' }] },
    { path: '/plant-settings', page: 'PlantSettings', any: ['MANAGE_PLANT_SETTINGS'], menu: [{ in: 'setup', section: 'systemConfiguration', label: 'plantSettings' }] },
    // What this install is using and where data leaves it (services/installService.js)
    { path: '/about-install', page: 'AboutInstall', any: ['VIEW_INSTALL'], menu: [{ in: 'setup', section: 'systemConfiguration', label: 'aboutInstall' }] },
    { path: '/getting-started', page: 'GettingStarted', any: ['MANAGE_PLANT_SETTINGS'] },
    { path: '/issue-configuration/*', page: 'ResolutionManagement', any: ['MANAGE_PROBLEMS', 'MANAGE_RESOLUTION_OPTIONS'], menu: [{ in: 'setup', section: 'systemConfiguration', label: 'issueConfiguration', to: '/issue-configuration' }] },
    { path: '/users/*', page: 'UserManagement', any: ['MANAGE_USERS'], menu: [{ in: 'setup', section: 'usersAccess', label: 'userAccounts', to: '/users' }] },
    { path: '/rbac/*', page: 'RBACManagement', any: ['MANAGE_ROLES', 'MANAGE_PERMISSIONS'], menu: [{ in: 'setup', section: 'usersAccess', label: 'accessControl', to: '/rbac' }] },
    // Who changed what, when and why
    { path: '/audit-log', page: 'AuditLog', any: ['VIEW_AUDIT_LOG'], menu: [{ in: 'setup', section: 'usersAccess', label: 'auditLog' }] },
    { path: '/help', page: 'HelpCenter', menu: [{ in: 'bar', label: 'help', order: 90 }] },
    { path: '/help/:slug', page: 'HelpArticle' },
    { path: '/admin/help', page: 'HelpManagement', any: ['MANAGE_HELP_ARTICLES'], menu: [{ in: 'setup', section: 'helpContent', label: 'manageArticles' }] },
    // Where a page of a module that is switched off leads
    { path: '/module-off/:moduleKey', page: 'ModuleOff' }
  ]
};
