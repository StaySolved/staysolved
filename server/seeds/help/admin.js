// server/seeds/help/admin.js
// Built-in Help: setting the plant up and keeping it in order. People, roles, the plant's
// lists and settings. Format and rules: seeds/help/index.js.

module.exports = [
  {
    slug: 'set-up-your-plant',
    // (the tour's one stop for the set-up pages: they are listed there)
    tour: 50,
    title: 'Set up your plant',
    category: 'Admin',
    order: 1,
    permissions: ['MANAGE_PLANT_SETTINGS'],
    pageRoute: '/getting-started',
    tags: ['setup', 'admin', 'first steps', 'install', 'start'],
    overview: 'A plant is ready for its first report when it has its {{lines}}, a short list of problems, and people with roles. Do the steps in this order; each has its own article with the detail.',
    steps: [
      { title: 'The plant itself', description: '<p>In <strong>Setup &gt; Plant Settings</strong>, set the plant\'s name, timezone and shifts, and choose the words your plant uses: line or machine, die or mold. Switch on only the modules you will use in the first weeks.</p>' },
      { title: 'The kind of plant', description: '<p>In the set-up wizard, or under <strong>The configuration as a file</strong> in <strong>Setup &gt; Plant Settings</strong>, pick the starter set nearest your plant: lines with swapped tooling, assembly lines and cells, filling and packaging, batch kitchens and mix rooms, or machine and fabrication shops. It brings its words, a first list of problems, root causes and actions taken, its kinds of changeover, a changeover checklist and a start-of-shift check. Bring it in by replacing, then change anything in it to suit you.</p>' },
      { title: 'The {{lines}}', description: '<p>Add your {{lines}} under <strong>Setup &gt; Assets</strong>. If people should say where on a {{line}} a problem is, add its {{stations}} in <strong>Setup &gt; Asset Tree</strong>. Add {{products}} if you will track quality holds, and {{toolings}} if your {{lines}} swap them at a changeover.</p>' },
      { title: 'Problems, root causes and actions', description: '<p>In <strong>Setup &gt; Issue Configuration</strong>, list the problems people can report and the root causes and actions they pick when they fix one. Start with the handful your people name every week, in their words. A long list is slow to pick from.</p>' },
      { title: 'Roles, then people', description: '<p>Look at the roles the app starts with in <strong>Setup &gt; Access Control</strong>, change them to fit your jobs or add your own, then add people in <strong>Setup &gt; User Accounts</strong> and give each one a role.</p>' },
      { title: 'Try it', description: '<p>Report a test problem on a {{line}}, pick it up and resolve it. Look at it in the Shift Report and in Issue Analytics. Then show the first shift.</p>' }
    ]
  },
  {
    slug: 'people-and-sign-in',
    title: 'Add people and look after their sign-in',
    category: 'Admin',
    order: 2,
    permissions: ['MANAGE_USERS'],
    pageRoute: '/users',
    tags: ['users', 'people', 'password', 'pin', 'badge', 'reset', 'unlock', 'kiosk', 'erase'],
    overview: 'Each person has their own account, so every report and every fix carries the right name. People with a work email sign in with it; people without one use a badge number and a PIN.',
    steps: [
      { title: 'Add a person', description: '<p>Open <strong>Setup &gt; User Accounts</strong>. Under <strong>Create New User</strong>, type the name and pick how they sign in: an email and a password, or a badge or employee number and a PIN. Pick their role, their crew or the shift they usually work, and their language, then tap <strong>Create User</strong>. A person in a crew works what the crew\'s pattern says, so they are given a crew or a shift, not both.</p>' },
      { title: 'Add many people from a file', description: '<p>Tap <strong>Add people from a file</strong> to bring people in from a spreadsheet saved as CSV, one row for each person. The window lists the columns and offers an example file. Only the name is needed; give an email, or a badge number for a person with no email, or neither for a person on record with no sign-in. The other columns name the plant\'s own roles, crews, shifts, trades, areas and {{lines}}, and who the person reports to.</p><p>The file is checked first and nothing is saved: each row that cannot come in says why. The file holds no passwords. Once the rows are in, the window shows each new person\'s first PIN or first password, once: tap <strong>Save this list</strong> and hand them out. A first password must be changed at the first sign-in. Bringing the same file in again adds nobody twice.</p>' },
      { title: 'A temp, a contractor, an account that ends', description: '<p>Someone who never uses the app can still be on record: under <strong>Signs in with</strong>, pick <strong>No sign-in (a temp, a contractor, an outside firm)</strong> and give only a name. They can be named on a fix and be someone\'s stand-in; they hold no role and nothing lets them in.</p><p><strong>Last day (optional)</strong> ends an account by itself: it works through that day, and from the day after sign-in is refused and an open session stops. The person\'s reports and fixes stay. Change the day, or clear it, to let them back in.</p>' },
      { title: 'Trades, areas and who they report to', description: '<p>The same forms take more about a person, all of it optional. <strong>Trades</strong>: what they can be asked for on the floor; keep the plant\'s list under <strong>Trades</strong> at the foot of the page. <strong>Areas</strong> and the {{lines}} they work in. None of these is a permission: the role says what a person may do in the app.</p><p><strong>Reports to</strong> is a person. With nobody set, a person reports to the people in the role above theirs who share their crew or an area; set the role above on the role itself, in <strong>Setup &gt; Access Control</strong>. <strong>Stand-in</strong> is who takes their place while they are away. The page lists the people who report to nobody: the plant\'s top person belongs there, the others are worth a look.</p>' },
      { title: 'Reset a password or a PIN', description: '<p>Find the person in the <strong>User Directory</strong> and open them for editing. Tap <strong>Reset Password</strong> (or <strong>Reset PIN</strong>) and tell them the new one in person. There is no reset by email.</p>' },
      { title: 'Unlock an account', description: '<p>An account locked after wrong tries shows how many minutes remain. <strong>Unlock</strong> opens it at once.</p>' },
      { title: 'Two-factor sign-in', description: '<p>If someone lost their phone, <strong>Reset Two-Factor Authentication</strong> lets them set it up again. You can also require two-factor sign-in for one person, whatever their role asks.</p>' },
      { title: 'A screen on the wall', description: '<p>Mark an account as <strong>Display / Kiosk Account</strong> for a wall display. It is not signed out when idle. Give it a role that can only view.</p>' },
      { title: 'Someone leaves', description: '<p>Delete the account to stop it signing in. When the person still holds something (people who report to them, people they stand in for, issues in progress), the window says so and asks who to <strong>Hand it to</strong>: that person takes it all in the same step, and each issue gets a note. With nobody picked, the people who reported to them have nobody set and the issues are left with whoever else is on them.</p><p><strong>Erase</strong> is for a person who asks to be forgotten: their reports and fixes stay, under a placeholder name, and their personal details are removed. It cannot be undone.</p>' }
    ]
  },
  {
    slug: 'roles-and-permissions',
    title: 'Decide what each role can do',
    category: 'Admin',
    order: 3,
    permissions: ['MANAGE_ROLES', 'MANAGE_PERMISSIONS'],
    pageRoute: '/rbac',
    tags: ['roles', 'permissions', 'access', 'rbac', 'two-factor'],
    overview: 'A role is a named set of permissions, and a permission is one thing a person may see or do. A new install has an Administrator, which can do everything, and five starting roles: Plant Manager, Shift Supervisor, Maintenance Technician, Quality Technician and Operator, each holding what that kind of person usually does. They are yours: rename them, change what they hold, copy one, remove one, or make your own.',
    steps: [
      { title: 'Create a role', description: '<p>Open <strong>Setup &gt; Access Control</strong>, go to <strong>Roles</strong> and tap <strong>Add Role</strong>. To start from a role you have, tap the copy button on its row: the form opens with what that role holds, for you to rename and change. Give it the name your plant uses for the job.</p>' },
      { title: 'The role above', description: '<p><strong>The role above</strong> says where a role\'s people report when nobody is set for them: to the people in that role who share their crew or an area. Operators under supervisors, supervisors under the plant manager. A role alone decides nothing: two supervisors who share a role each have their own crew\'s people.</p>' },
      { title: 'Pick a level for each area', description: '<p>The form has a row for each area of the app, such as <strong>{{Lines}} and calls</strong>, <strong>Documents</strong> or <strong>Quality holds</strong>. Pick a level in each: <strong>None</strong>, or one of the area\'s levels. A level includes the ones before it: on <strong>{{Lines}} and calls</strong>, <strong>Report</strong> lets a person report a problem and add a note, <strong>Run the {{line}}</strong> adds changing their own reports and saying what the {{line}} is making, <strong>Fix</strong> adds working on, resolving and setting aside an issue, and <strong>Lead</strong> adds changing someone else\'s report and correcting someone else\'s fix. So an operator can report without being able to close an issue. Give what the job needs and no more: a menu item or a button a role may not use is not shown to it.</p><p>Under <strong>Also</strong> are the ticks that stand alone: signatures and approvals (accepting a first piece, approving a document revision, signing people off, signing a launch stage, approving purchases) and the pages that name people (who can fix what, people\'s stats, the leaderboard, injured people\'s names). Each is given on its own.</p><p>A role whose permissions in an area are not exactly one level shows <strong>Custom</strong> there, and keeps what it holds until you pick a level. <strong>Show every permission</strong> lists each permission with a tick, for the detail.</p><p>Only the areas of the modules that are switched on are listed. What a role holds of a module that is off stays with the role, and counts again when the module is switched back on. When a newer version of the app brings a permission, no role holds it: this page names it until one does.</p>' },
      { title: 'Require two-factor sign-in', description: '<p>Tick <strong>Require Two-Factor Authentication</strong> for roles that can change settings or see personal details. People with that role set it up the next time they sign in.</p>' },
      { title: 'Give people their roles', description: '<p>Under <strong>User Assignments</strong>, pick a person and a role. A person has one primary role and can hold additional ones; they can do what any of their roles allows.</p>' },
      { title: 'Say where a role starts', description: '<p>On a role\'s form, <strong>Opens on</strong> is the page its people land on when they sign in: the checks for a technician, quality for a quality technician. Left as it is, they land on the board, or on the first page they may open. On the board, a person\'s own areas come first.</p>' }
    ],
    additionalContent: '<p>A common start: operators view the board and the {{lines}}, which lets them report problems and add notes; technicians also work on and resolve issues, and do preventive maintenance and changeover tasks; supervisors add the shift report and analytics; one or two administrators hold everything.</p><p>A role that people still hold cannot be deleted. Move them to another role first.</p>'
  },
  {
    slug: 'machines-tooling-products',
    title: 'Add {{lines}}, {{stations}}, {{toolings}} and {{products}}',
    category: 'Admin',
    order: 4,
    permissions: ['MANAGE_LINES', 'MANAGE_TOOLING', 'MANAGE_PRODUCTS', 'MANAGE_ASSET_TREE'],
    pageRoute: '/assets',
    tags: ['machines', 'lines', 'stations', 'tooling', 'products', 'assets', 'priority'],
    overview: 'Problems are reported on a {{line}}. {{Products}} are what it makes. Where a {{line}} swaps {{toolings}}, each {{tooling}} is what gets changed on it at a changeover; a plant that swaps none leaves them out. {{Stations}} are the places along a {{line}} where a problem can be.',
    steps: [
      { title: 'Add a {{line}}', description: '<p>Open <strong>Setup &gt; Assets</strong>. Under <strong>Add New {{Line}}</strong>, type its name and save. It appears on the board at once. Once the tree has a plant or areas, <strong>Where it is</strong> says which one it belongs to; once your plant has more than one kind of {{line}}, you pick its kind too.</p>' },
      { title: 'Set the order on the board', description: '<p>Under <strong>Priority Order</strong>, drag the {{lines}} into the order that matters to your plant and tap <strong>Save Order</strong>. The board can sort by this priority.</p>' },
      { title: 'Add {{products}}, and {{toolings}} if you swap them', description: '<p>On its own tab, add each of the {{products}} and tick the {{lines}} it runs on, or bring many in at once from a spreadsheet with <strong>Bring in from a file</strong>: the window says which columns it reads, checks every row first and says why any row cannot come in. A name is all it needs; its revision is optional, and under <strong>Families</strong> you can group {{products}} that are run the same way. Under <strong>Stages</strong> you name where a thing is in its life (being introduced, released) and pick one on its form. <strong>Retire</strong> on a row takes it out of every list people pick from and keeps it in the reports that name it. Where your plant swaps {{toolings}}, add each {{tooling}} on its tab with the {{lines}} it fits, and tick it on the {{products}} it makes. Its row says where it is: in a {{line}}, or out of any, with where your plant says it is, a note and the date it is due back. <strong>Take out</strong> and <strong>Put in a {{line}}</strong> change that, and a changeover does it for you. The words for where a {{tooling}} can be while it is out are your own, in the list under the table. A plant that swaps none skips that: a quality report then offers every one of the {{products}} that run on the {{line}}.</p>' },
      { title: 'Add {{stations}}', description: '<p>In <strong>Setup &gt; Asset Tree</strong>, find the {{line}} and add each {{station}} as a child beneath it. The report form then asks for the {{station}}.</p>' },
      { title: 'Group {{lines}} into areas', description: '<p>A bigger plant has areas: a department, a hall, a value stream. In <strong>Setup &gt; Asset Tree</strong>, add an asset of the type Area, then move each {{line}} under it, or pick the area as <strong>Where it is</strong> on the {{line}}\'s form. The board then lists the {{lines}} under their area\'s name, says how many of them have something open and, on a board of more than twelve {{lines}}, folds an area where nothing is open until you tap it.</p>' },
      { title: 'Your own kinds of {{line}}', description: '<p>A press, a filler and a kettle are different kinds of {{line}}. In <strong>Setup &gt; Asset Tree</strong>, on <strong>Asset Types</strong>, add a type and set <strong>What it is</strong> to {{line}}. It can then be picked as a kind on the {{line}}\'s form, and goes wherever a {{line}} goes. The same works for your own kinds of {{station}}.</p>' },
      { title: 'Your own fields on a type', description: '<p>A press has a tonnage, a robot has a reach, an oven has zones. In <strong>Setup &gt; Asset Tree</strong>, on <strong>Asset Types</strong>, open a type and look under <strong>Your own fields</strong>. Type a name, pick the kind of answer (text, a number with its unit, a choice from a list, yes or no, a date, a person, or something in the tree) and tap <strong>Add field</strong>. Tick <strong>Needed</strong> where the form must not be saved without it. Every asset of that type then asks for it on its form, and what is typed is checked against the kind. The kind stays once a field is saved. A field you remove is no longer asked, and assets that answered it keep their answers; it can be asked again.</p>' },
      { title: 'Retire a {{line}} you no longer run', description: '<p>In the list on <strong>Setup &gt; Assets</strong>, tap <strong>Retire</strong> on its row. It leaves the board and every list people pick from, with its {{stations}}; its history, charts and reports keep it. It is listed under <strong>Retired {{Lines}}</strong>, where <strong>Bring back</strong> returns it as it was. A {{line}} with an issue that is not closed cannot be retired, and one that issues were reported on cannot be deleted. Anything else in the tree is retired the same way, from its own window in the tree.</p>' },
      { title: 'Bring the tree in from a spreadsheet', description: '<p>In <strong>Setup &gt; Asset Tree</strong>, tap <strong>Bring in from a file</strong>. The window lists the columns a file needs and offers an example made of your own types. Save your sheet as CSV and choose it: the app says which rows it will add, which are in the tree already and which cannot come in and why, before anything is saved. Bringing the same file in again adds nothing twice.</p>' }
    ]
  },
  {
    slug: 'problem-lists',
    title: 'Keep the problem and root cause lists',
    category: 'Admin',
    order: 5,
    permissions: ['MANAGE_PROBLEMS', 'MANAGE_RESOLUTION_OPTIONS'],
    pageRoute: '/issue-configuration',
    tags: ['problems', 'root causes', 'actions', 'long-term reasons', 'deactivate', 'import', 'lists'],
    overview: 'The analytics are only as good as these lists. People pick from them when they report and when they fix: problems, root causes, actions taken, and the reasons an issue is deferred.',
    steps: [
      { title: 'Add a problem', description: '<p>Open <strong>Setup &gt; Issue Configuration</strong>. Under <strong>Add New Problem</strong>, type its name as people say it and tap <strong>Add Problem</strong>. Tick <strong>Quality Related</strong> for a problem that can make bad product: reporting it asks about a hold.</p>' },
      { title: 'Add root causes and actions', description: '<p>On the <strong>Root Causes</strong> and <strong>Actions Taken</strong> tabs, add the choices people pick when they resolve an issue. <strong>Long-Term Reasons</strong> are the reasons an issue can be deferred.</p>' },
      { title: 'Kinds of call', description: '<p>The <strong>Kinds of call</strong> tab lists what the floor can send beside a problem: waiting for material, need quality, need help. Give each a name, an icon and how it closes: with one tap, with a cause and a fix as a problem does, or by itself as it is sent (counted only, for something the person already dealt with). Turn on <strong>Quality answers it</strong> for a kind that calls quality: its calls are listed on the Quality Overview while they wait (need quality starts with it on). On the board a kind shows as its icon and its word; colour always means state. Issue Analytics counts each kind apart from the problems. <strong>Switch off</strong> takes a kind off the report form and keeps it on the calls already sent.</p>' },
      { title: 'Problems that were not in the list', description: '<p>When someone reports <strong>Something else</strong>, the Problem Categories tab shows it at the top with the person\'s words, where it was and any photo. Type the name it should have in your list, or pick the problem in the list it really is, and tap <strong>Make it a problem</strong>. The report then counts with that problem. Until then Issue Analytics counts all such reports as one row, "Not in the list".</p>' },
      { title: 'Add many at once', description: '<p><strong>Show Bulk Import</strong> opens a box where you paste one entry per line.</p>' },
      { title: 'Retire one without losing history', description: '<p><strong>Deactivate</strong> stops an entry being offered and keeps it, with its name, in charts and past issues. <strong>Activate</strong> brings it back. An entry that issues use cannot be deleted.</p>' },
      { title: 'Names in other languages', description: '<p>When you edit an entry, <strong>Names in other languages</strong> lets you give its name in each language your people use.</p>' }
    ],
    additionalContent: '<p>Keep each list short enough to read on one screen. When two entries mean the same thing, deactivate one, or the same cause is counted under two names.</p>'
  },
  {
    slug: 'plant-settings',
    title: 'Plant details, shifts, wording and modules',
    category: 'Admin',
    order: 6,
    permissions: ['MANAGE_PLANT_SETTINGS'],
    pageRoute: '/plant-settings',
    tags: ['plant settings', 'timezone', 'shifts', 'crews', 'rotation', 'calendar', 'holidays', 'shutdown', 'week', 'wording', 'modules', 'terminology'],
    overview: 'Plant Settings holds what is true for the whole plant: its name and timezone, its shifts, crews and calendar, the words on every screen and which modules are switched on.',
    steps: [
      { title: 'Plant and shifts', description: '<p>Open <strong>Setup &gt; Plant Settings</strong>. Set the <strong>Plant name</strong>, the <strong>Timezone</strong> and the day <strong>The week starts on</strong>: where "this week" begins, and each bar of a chart by week. Under <strong>Shifts</strong>, give each shift its name, its start, its end and the days it runs, and tap <strong>Save plant details</strong>. <strong>Add a shift</strong> adds one; a shift you add needs a name. Reports and analytics group issues by these shifts.</p><p><strong>Paid hours</strong> is how much of the shift a person is paid for. Leave it empty when the whole shift is paid; with an unpaid half-hour break, an 8.5-hour shift is paid 8.</p><p>Moving, renaming or re-timing a shift changes nothing in what was recorded under it: each issue keeps the shift it was reported in. A shift that people are on cannot be removed until they are moved to another.</p>' },
      { title: 'Crews', description: '<p>Under <strong>Crews</strong>, tap <strong>Add a crew</strong> for each group of people who work the same days, and say what it works. <strong>Always the same shift</strong>: the crew is on that shift every day the shift runs. <strong>A pattern that repeats</strong>: give the day the pattern\'s first day falls on, then each day of the pattern its shift, or <strong>Off</strong>. Four days on and four off is a pattern of eight days. The form shows what the pattern gives for the next 14 days. Tap <strong>Save crew</strong>.</p><p>Put people in a crew in <strong>Setup &gt; User Accounts</strong>. The Shift Report then names the crew that was on, each issue keeps the crew that was on when it was reported, and Issue Analytics compares crews. It goes by the pattern: it does not know who covered for someone that day. A crew that people are in, and a shift a crew works, cannot be removed until they are moved.</p>' },
      { title: 'Calendar', description: '<p>Under <strong>Calendar</strong>, tap <strong>Add a holiday or a shutdown</strong>. Give it a name, say whether it is <strong>A holiday</strong> or <strong>A shutdown</strong>, and the day it is <strong>From</strong>; give <strong>To</strong> as well when it runs for more than a day. A single day can be ticked <strong>Comes back every year on this date</strong>. It is for <strong>The whole plant</strong>, or for <strong>Some crews or areas</strong> that you tick: nights off on the eve of a holiday, one area down for a rebuild. Tap <strong>Save entry</strong>.</p><p>A day the calendar closes for a crew is a day that crew is not on: the Shift Report names no crew for it and an issue reported then is stamped with none. The calendar closes days; it is no roster and says nothing about pay.</p>' },
      { title: 'Wording', description: '<p>Under <strong>Wording</strong>, choose your plant\'s words for machine, tooling, product and setup sheet, one and many of each, and what the AI assistant is called, and tap <strong>Save wording</strong>. Only the words change; the data stays the same. These Help articles use your words too.</p>' },
      { title: 'Forms', description: '<p>Under <strong>Forms</strong>, choose what a form asks. A form keeps its layout: each of its fields that can be changed has a <strong>Shown</strong> tick and a <strong>Needed</strong> tick. A field you untick leaves the form (what was already saved in it stays). A needed field must be filled before the form can be saved. Under <strong>Your own fields</strong>, add what your plant wants to keep that the app does not ask: type a name, pick the kind of answer and tap <strong>Add field</strong>. Your fields are asked at the end of the form. Tap <strong>Save form</strong>. Above the fields the page says how many fields the form asks and how long people took to fill it over the last 30 days (no name is kept with a time), so you can see what a new field costs. The forms that can be set up this way so far are the {{product}} form, the form for a person, the form that reports a problem, the form that records a fix and, while preventive maintenance is switched on, the form that submits a PM. Keep the report form short: every field you add is one more thing between an operator and the report.</p>' },
      { title: 'Lists', description: '<p>Under <strong>Lists</strong>, pick a list to see its entries. Change a name in its box. Switch an entry off to stop offering it: it keeps its name wherever it was used. <strong>Remove</strong> is for an entry nothing uses. <strong>Add a list of your own</strong>, such as suppliers or customers, then add its entries.</p>' },
      { title: 'Look', description: '<p>Under <strong>Look</strong>, type your plant\'s <strong>Accent colour</strong> (# and six digits) and tap <strong>Save the colour</strong>: buttons and links take it, and the app builds its lighter and darker shades. A colour that could not be read on a light or a dark screen is refused. On the board, colour keeps meaning state. Pick light or dark for a screen nobody has chosen on, and add your logo, which shows beside the plant\'s name.</p>' },
      { title: 'Rules', description: '<p>Under <strong>Rules</strong> are the numbers the app follows: how many days after a fix the same problem counts as coming back, how many past fixes make "seen before", when a PM task is suggested, how many idle minutes sign a person out, how long a password lasts and how many wrong tries lock an account, what is signed with a password (a changeover, a checklist template, a disposition), whether starting a run while a first piece waits to be accepted asks why (off to start with), whether the person who placed a hold may also say what happens to the product, and how many years the audit log keeps an entry (0, to start with, keeps every one). Each starts at the value it always had. Change one within its limits and tap <strong>Save rules</strong>.</p>' },
      { title: 'Modules', description: '<p>Under <strong>Modules</strong>, switch on what your plant uses and tap <strong>Save modules</strong>. A module that is off disappears from everyone\'s menus, and its data stays in place.</p><p>A module you have just switched on is held by nobody but an administrator. A window then asks who uses it: tick what each role may do and tap <strong>Give these out</strong>. What is ticked to begin with is what the role already holds, or what that kind of role usually gets. <strong>Not now</strong> leaves the roles as they are; you can give the module out later under <strong>Setup &gt; Access Control</strong>.</p>' },
      { title: 'Choices for the plant', description: '<p><strong>Choices for the plant</strong> holds two switches that are off unless you turn them on: safety reports without signing in, and per-person activity and stats for admins. Read the note beside each before you switch it on.</p>' }
    ]
  },
  {
    slug: 'languages',
    title: 'Use the app in more than one language',
    category: 'Admin',
    order: 7,
    permissions: ['MANAGE_PLANT_SETTINGS', 'MANAGE_USERS'],
    pageRoute: '/plant-settings',
    tags: ['language', 'spanish', 'translation', 'names', 'multilingual'],
    overview: 'Language belongs to the person, not the plant: two operators on the same {{line}} can each read the app in their own language. A language marked beta has not yet been checked by a native speaker.',
    steps: [
      { title: 'Set the plant\'s default', description: '<p>In <strong>Setup &gt; Plant Settings</strong>, pick the <strong>Default language</strong>. People who have not chosen their own see the app in it.</p>' },
      { title: 'Set a person\'s language', description: '<p>Pick it when you add or edit the person in <strong>Setup &gt; User Accounts</strong>. They can change it themselves under their name in the menu bar.</p>' },
      { title: 'Translate your own lists', description: '<p>The app translates its own screens. The names your plant typed in (problems, root causes, actions, {{lines}}, {{stations}}) show as typed until you add them under <strong>Names in other languages</strong>, where each one is edited.</p>' },
      { title: 'Translate your words', description: '<p>Under <strong>Wording</strong> in Plant Settings, give your plant\'s words in each language.</p>' }
    ],
    additionalContent: '<p>Work notes and fix details stay in the language they were written in. The app does not translate them.</p>'
  },
  {
    slug: 'setup-sheet-parameters',
    title: 'Define what a {{setupSheet}} holds',
    category: 'Admin',
    order: 8,
    module: 'parameters',
    permissions: ['MANAGE_PARAMETERS'],
    pageRoute: '/parameters',
    tags: ['parameters', 'settings', 'setup sheet', 'limits', 'units'],
    overview: 'Each kind of {{line}} has its own settings: a name, the kind of answer, a unit and the allowed range. A {{setupSheet}} holds their standard values, and you say what a sheet is kept for: each {{line}} alone, each {{tooling}} in it, each {{product}} it makes, or both.',
    steps: [
      { title: 'Pick the kind of {{line}}', description: '<p>Open <strong>Setup &gt; Settings</strong>. With more than one kind of {{line}}, pick the kind first. Every {{line}} of that kind has the same settings; give an odd one a kind of its own in the asset tree.</p>' },
      { title: 'Say what a sheet is kept for', description: '<p>Under <strong>A setup sheet is kept for</strong>, tick what changes the settings at your plant: each {{tooling}} in the {{line}}, each {{product}} it makes, or both. The {{line}} is then on the sheet of what is in it and what it is making. With nothing ticked there is one sheet per {{line}}.</p>' },
      { title: 'List the settings', description: '<p>Type a name, pick the kind of answer and tap <strong>Add field</strong>. A reading takes a unit, a <strong>Lowest allowed</strong> and a <strong>Highest allowed</strong>: a value outside them is refused. A <strong>Heading</strong> groups the settings on the sheet. Tap <strong>Save settings</strong>.</p>' }
    ],
    additionalContent: '<p>A setting you remove is no longer shown; the sheets keep the values they had, and it can be asked again. The values themselves are filled in from the card of the {{line}} on the board.</p>'
  },
  {
    slug: 'write-your-own-help',
    title: 'Write Help for your own plant',
    category: 'Admin',
    order: 9,
    permissions: ['MANAGE_HELP_ARTICLES'],
    pageRoute: '/admin/help',
    tags: ['help', 'articles', 'write', 'procedure', 'built-in'],
    overview: 'The articles about using the app come with it and stay up to date with each version. Your plant adds its own beside them: how you change a film roll, who to call at night, what your hold tags look like.',
    steps: [
      { title: 'Write an article', description: '<p>Open <strong>Setup &gt; Manage Articles</strong> and tap <strong>New Article</strong>. Give it a title, a category and an overview, then add the steps, each with a screenshot if you have one.</p>' },
      { title: 'Choose who sees it', description: '<p>Under <strong>Access Control</strong>, pick the roles it is for, or leave it visible to all. Tick the publish box when it is ready; until then it is a draft only you can see.</p>' },
      { title: 'Hide an article that came with the app', description: '<p><strong>Unpublish</strong> hides it from everyone. It cannot be deleted, because the app brings its own articles back.</p>' },
      { title: 'Change one, or take the change back', description: '<p>You can edit an article that came with the app. It is then yours: new versions of the app no longer update it. <strong>Use the app\'s version</strong> puts the original back.</p>' }
    ]
  },
  {
    slug: 'claude-connector',
    title: 'Let people ask Claude about the plant',
    category: 'Admin',
    order: 10,
    module: 'claude_connector',
    permissions: ['MANAGE_CONNECTOR_TOKENS', 'MANAGE_PLANT_SETTINGS'],
    pageRoute: '/plant-settings',
    tags: ['claude', 'mcp', 'connector', 'token', 'ai'],
    overview: 'The connector lets a person who already works in Claude ask it about this plant\'s issues, fixes, root causes, preventive maintenance, changeovers and quality holds. It reads as that person and can change nothing. What Claude reads leaves this server and goes to Anthropic, under your plant\'s own Claude account.',
    steps: [
      { title: 'Make a token for a person', description: '<p>In <strong>Setup &gt; Plant Settings</strong>, under <strong>Claude connector (MCP)</strong>, pick the person, say what the token is for and tap <strong>Make token</strong>.</p>' },
      { title: 'Hand it over once', description: '<p>The token is shown only this once. Copy it and give it to the person; the app keeps no copy that can be read back.</p>' },
      { title: 'Connect', description: '<p>The steps under <strong>How a person connects</strong> on the same screen cover both cases: an app that Claude can reach over the internet, and one on the plant network only.</p>' },
      { title: 'Take access away', description: '<p><strong>Revoke</strong> stops a token at once. A token also stops when its person is removed, and it never reads more than that person\'s role allows.</p>' }
    ],
    additionalContent: '<p>Every question Claude asks the app is in the audit log, with the person and what was asked for. This connector is not made, endorsed or certified by Anthropic.</p>'
  },
  {
    slug: 'running-the-server',
    title: 'What is set on the server, not in the app',
    category: 'Admin',
    order: 11,
    permissions: ['MANAGE_PLANT_SETTINGS'],
    tags: ['server', 'backup', 'update', 'alerts', 'email', 'it', 'install'],
    overview: 'A few things are decided by whoever installed the app, in the server\'s settings, and have no screen here. If one of them needs changing, take this list to that person.',
    steps: [
      { title: 'Alerts', description: '<p>The app can send to Teams, Slack, Telegram or another system. Where those go is a server setting, or an administrator sets it in the app under <strong>The plant\'s own channels</strong>. What is sent there, and who else is told, is decided in the app: see "Decide who is told".</p>' },
      { title: 'Files and email', description: '<p>Where photos and documents are stored, and the mail server the app sends through, are server settings.</p>' },
      { title: 'Backups and updates', description: '<p>The plant\'s records live in a database on the server. Backing it up and installing new versions of the app are jobs for whoever runs the server.</p>' }
    ],
    additionalContent: '<p>The file <code>docs/for-it.md</code>, which comes with the code, describes each of these.</p>'
  },
  {
    slug: 'audit-log',
    title: 'See who changed what',
    category: 'Admin',
    order: 12,
    permissions: ['VIEW_AUDIT_LOG'],
    pageRoute: '/audit-log',
    tags: ['audit', 'log', 'trail', 'history', 'who', 'changes', 'export'],
    overview: 'The audit log is the app\'s own record of who changed what, when and why: sign-ins, roles and permissions, settings, signed actions and more. The app keeps it whatever is switched on, and nothing in the app changes a record. It keeps every record unless the plant says how many years to keep them, under <strong>Setup &gt; Plant Settings</strong>, in <strong>Rules</strong>; then, once a day, older records are removed, and the log says how many went.',
    steps: [
      { title: 'Open it', description: '<p>Open <strong>Setup &gt; Audit log</strong>. The newest records come first. Each says when it happened, what was done and on what, who did it, the reason they gave where one was asked for, and what changed: each field with what it was and what it became.</p>' },
      { title: 'Find a record', description: '<p>Open <strong>Filters</strong>, pick an <strong>Action</strong> or a <strong>Category</strong>, set <strong>From</strong> and <strong>To</strong>, or type a name or a reason under <strong>Search</strong>, then tap <strong>Show</strong>. <strong>Clear</strong> takes the filters off again.</p>' },
      { title: 'Take a copy out', description: '<p>If your role may export it, set <strong>From</strong> and <strong>To</strong> and tap <strong>Export</strong> for a spreadsheet of those days. Taking a copy out is itself recorded.</p>' }
    ],
    additionalContent: '<p>The audit log names people, so only an administrator reads it until a role is given the permission "View Audit Log" under <strong>Setup &gt; Access Control</strong>. Exporting needs "Export Audit Log" as well.</p>'
  },
  {
    slug: 'who-is-told',
    title: 'Decide who is told',
    category: 'Admin',
    order: 13,
    permissions: ['MANAGE_TELL_RULES'],
    pageRoute: '/plant-settings',
    tags: ['notify', 'alerts', 'rules', 'email', 'told', 'notice'],
    overview: 'A rule says who hears about something when it happens: a call is reported, a problem is back, product is put on hold, a check fails, an action is passed up, or something has waited too long. Without a rule, a call goes to the plant\'s own channels, as it always did.',
    steps: [
      { title: 'Add a rule', description: '<p>Open <strong>Setup &gt; Plant Settings</strong> and go to <strong>Who is told</strong>. Tap <strong>Add a rule</strong>, name it and pick what it is for under <strong>When</strong>.</p>' },
      { title: 'Narrow it', description: '<p>Under <strong>Where</strong>, pick an area or a {{line}} to hear only of what happens there. Pick a shift to hear only during it. For a call, tick <strong>Only urgent calls</strong>.</p>' },
      { title: 'Say who and how', description: '<p>Tick the roles, trades or people to tell, or a trade under <strong>Tell whoever is on call for</strong> (the person a supervisor named for this week under Operations &gt; On call), and how: <strong>In the app</strong>, <strong>By email</strong>, or <strong>The plant\'s own channels</strong> (Teams, Slack, Telegram or another system, set on the server). The form says when email or a channel is not set up.</p>' },
      { title: 'Tell when something has waited', description: '<p>Some rules are for something that has been left: a call nobody has started on, an action past its day, product still on hold, a temporary fix still in place, a check not done. Under <strong>After how many minutes</strong>, say how long. A second rule with a longer wait tells someone further up. Each rule tells of a thing once.</p>' },
      { title: 'Check it reaches someone', description: '<p>Each rule says how many people it tells. One that tells nobody is marked <strong>Reaches nobody</strong>: give someone the role or the trade, or name a person.</p>' },
      { title: 'Set up a channel', description: '<p>An administrator sees <strong>The plant\'s own channels</strong> under the rules: Slack, Microsoft Teams, Telegram and another system. Each says whether it is set, and whether the app or the server holds it. Tap <strong>Set it</strong>, paste the address the chat app gave you (for Telegram, the bot\'s token and the group\'s id), and save. <strong>Send a test</strong> says at once whether a message went. An address is never shown whole.</p>' },
      { title: 'See what was sent', description: '<p><strong>What was sent lately</strong>, under the rules, lists each notice with who it went to and how, and says why one did not go.</p>' }
    ],
    additionalContent: '<p>Once a rule is written for calls, only the rules decide where a call goes: tick the plant\'s own channels on a rule to keep them. A person can turn their own notices off under <strong>What I was told</strong>.</p>'
  },
  {
    slug: 'numbers-out',
    title: 'Take the plant\'s numbers out',
    category: 'Admin',
    order: 14,
    permissions: ['MANAGE_API_TOKENS'],
    pageRoute: '/plant-settings',
    tags: ['export', 'spreadsheet', 'token', 'api', 'power bi', 'excel', 'numbers'],
    overview: 'The pages with numbers can be downloaded as a spreadsheet by anyone who sees them. For a spreadsheet or a reporting tool that fetches the numbers by itself, an administrator makes a read-only token.',
    steps: [
      { title: 'Download a page', description: '<p>On <strong>The plant\'s numbers</strong> and on a {{line}}\'s twelve months, tap <strong>Download as a spreadsheet</strong>. Issue Analytics has its own <strong>Download CSV</strong>.</p>' },
      { title: 'Switch tokens on', description: '<p>Open <strong>Setup &gt; Plant Settings</strong>. Under <strong>Choices for the plant</strong>, tick <strong>Read-only tokens for the plant\'s numbers</strong>. Unticked, every token stops at once.</p>' },
      { title: 'Make a token', description: '<p>Under <strong>Read-only tokens</strong>, tap <strong>Make a token</strong>. Pick who it reads as (it sees what that person may see), say what it is for and for how many days, and tap <strong>Make the token</strong>. Copy it then: it is not shown again.</p>' },
      { title: 'Take one back', description: '<p>Each token says whether it works, has ended or was taken back, and when it was last used. <strong>Take it back</strong> stops it at once.</p>' }
    ],
    additionalContent: '<p>A token only reads, and only the numbers pages: it is not a way to sign in. Every use is in the audit log. What a tool fetches leaves this server and is kept wherever that tool keeps it.</p>'
  },
  {
    slug: 'configuration-file',
    title: 'Save your plant\'s set-up as a file, or bring one in',
    category: 'Admin',
    order: 15,
    permissions: ['MANAGE_CONFIG_FILE'],
    pageRoute: '/plant-settings',
    tags: ['configuration', 'export', 'file', 'set-up', 'copy', 'another plant', 'starter set', 'new install', 'kind of plant'],
    overview: 'Everything you set up to make the app your plant\'s own can be saved as one file: to keep before a big change, or to start a second plant the same way. Such a file can be brought in, after you have seen what it would change.',
    steps: [
      { title: 'Save the file', description: '<p>Open <strong>Setup &gt; Plant Settings</strong>. Under <strong>The configuration as a file</strong>, tap <strong>Save the configuration as a file</strong>. Your browser saves it.</p>' },
      { title: 'Know what is in it', description: '<p>The switches, your words, lists, problems, fields, rules, the look, roles and what each may do, the kinds of thing in your tree, the checks, who is told, and the Help you wrote or changed.</p>' },
      { title: 'Know what is not', description: '<p>People, passwords, tokens and channel addresses are never in it. Neither is anything that happened: issues, fixes, checks done, the audit log. A rule that tells a named person goes out naming nobody.</p>' },
      { title: 'Bring a file in', description: '<p>Under <strong>Bring a file in</strong>, pick a configuration file. A table sets it beside what your plant has: what it <strong>Would add</strong>, what it <strong>Would change</strong>, what is the same and what is <strong>Only here</strong>. Nothing changes yet. The lines under the table say what to know first: a rule that named people comes in naming nobody, and a place your plant does not have is left out.</p>' },
      { title: 'Start from a starter set', description: '<p>A new plant can start from one of five starter sets, one for each way of running a plant: lines with swapped tooling, assembly lines and cells, filling and packaging, batch kitchens and mix rooms, and machine and fabrication shops. Each holds its words, a first list of problems, root causes and actions taken, its kinds of changeover, a changeover checklist and a start-of-shift check. Under <strong>Or start from a starter set</strong>, pick one and tap <strong>Set it beside my plant</strong>: it is shown in the same table as a file. On a new install, bring it in by replacing, so its words come in too. Then change anything in it to suit your plant.</p>' },
      { title: 'Choose how', description: '<p><strong>Add what is missing</strong> brings in only what your plant does not have and changes nothing it has. <strong>Add, and replace what is here</strong> also makes what you have the same as the file. Both ask for your password. The page then says what was added, changed and skipped. What is only here always stays; a role that holds every permission, and your own role, are never changed.</p>' }
    ],
    additionalContent: '<p>This file is not a backup. Your plant\'s records live in the database: backing that up is described in the install guide, and is the job of whoever runs the server.</p>'
  },
  {
    slug: 'shared-tablets',
    title: 'Register a shared tablet',
    category: 'Admin',
    order: 17,
    permissions: ['MANAGE_TABLETS'],
    pageRoute: '/plant-settings',
    tags: ['tablet', 'shared', 'pin', 'badge', 'sign in', 'kiosk', 'line'],
    overview: 'On a tablet the plant registered, the sign-in page lists names to tap, so a person types only their PIN. It lists the people who sign in with a badge number and a PIN.',
    steps: [
      { title: 'Register it', description: '<p>Open <strong>Setup &gt; Plant Settings</strong>. Under <strong>Shared tablets</strong>, tap <strong>Register a tablet</strong>, name it, pick <strong>Where it stands</strong> and tap <strong>Register the tablet</strong>. The people who work at that line or in that area are listed first.</p>' },
      { title: 'Open the link on the tablet', description: '<p>The page shows the tablet\'s link once. Open it on the tablet, not in a private window. If you are holding the tablet already, tap <strong>This device is the tablet</strong> instead.</p>' },
      { title: 'Take it back', description: '<p>Each tablet says when it last showed its sign-in page. <strong>Take it back</strong> stops it listing names at once; its sign-in page goes back to the usual one.</p>' }
    ],
    additionalContent: '<p>The tablet signs nobody in by itself: each person still types their own PIN, with the same limits on wrong tries. Only names and badge numbers are shown, never anything else about a person.</p>'
  },
  {
    slug: 'about-install',
    title: 'See what this install is using and where data leaves it',
    category: 'Admin',
    order: 16,
    permissions: ['VIEW_INSTALL'],
    pageRoute: '/about-install',
    tags: ['install', 'backup', 'tokens', 'privacy', 'data', 'test copy', 'administrator'],
    overview: 'One page, read only, for whoever looks after the app: what it is set up to use, where the plant\'s data leaves the server, every token, and what is known of the last backup.',
    steps: [
      { title: 'Open the page', description: '<p>Open <strong>Setup &gt; About this install</strong>. Nothing on it can be changed there, and it never shows a password, a key or an address.</p>' },
      { title: 'Read what it uses', description: '<p><strong>What this install is using</strong> lists the version, the database, where photos and documents are kept, the AI assistant, email and the chat channels. If only one person can do everything in the app, it says to give a second person that role.</p>' },
      { title: 'Read where data leaves', description: '<p><strong>Where the plant\'s data leaves this server</strong> has a line for each thing that sends data outside: an AI provider, storage outside the server, chat channels, email, the Claude connector, read-only tokens. With none of them set up it says so.</p>' },
      { title: 'Check the backup and the tokens', description: '<p><strong>The last backup</strong> says when the last one was, where the server has been told how to know. <strong>Every token</strong> lists each token, who it reads as, whether it works and when it was last used.</p>' }
    ],
    additionalContent: '<p>A red note at the top means a saved key or channel setting can no longer be read, because the server\'s secret changed: enter it again. A test copy of the app says so on every page and sends nothing to a chat channel or by email. If the only administrator has left, whoever runs the server can give that role to another person from the server itself: the install guide says how.</p>'
  },
  {
    slug: 'security-and-records',
    title: 'Security and records',
    category: 'Admin',
    order: 40,
    module: 'compliance',
    permissions: ['VIEW_COMPLIANCE_REPORTS', 'VIEW_ACCESS_REVIEWS', 'CONDUCT_ACCESS_REVIEWS', 'VIEW_CLASSIFICATIONS', 'MANAGE_COMPLIANCE'],
    pageRoute: '/compliance',
    tags: ['security', 'access review', 'audit', 'sign-in', 'password', 'retention', 'label', 'classification', 'records'],
    overview: 'For a plant that is audited on its records and its security: who has access and what they did, how long records are kept, labels on records, and access reviews. Sign-ins, the audit log and security events are written whether this is switched on or not, so switching it on later shows the past.',
    steps: [
      { title: 'See who has access, and their sign-ins', description: '<p>Open <strong>Manage &gt; Reports and reviews</strong>. <strong>Who has access</strong> lists each person with their role and two-factor; <strong>Passwords</strong> lists those that have expired or soon will; <strong>Sign-ins</strong> lists each sign-in, sign-out and failed try.</p>' },
      { title: 'Review access', description: '<p>On <strong>Access reviews</strong>, tap <strong>Start an access review</strong> and say what it covers and when it is due. It has a row for each person (someone with no sign-in and a wall display\'s account among them), each token that reads the plant\'s records as a person, and each registered tablet. On each row tap <strong>Review</strong>, then <strong>Keep</strong>, <strong>Reduce</strong> or <strong>Take away</strong>, and <strong>Sign</strong>. A signed <strong>Take away</strong> takes the person\'s roles away, or the token, or the tablet.</p>' },
      { title: 'Say how long records are kept', description: '<p>On <strong>How long records are kept</strong>, add how many years each kind of record is kept, and why. Each change is signed. Past its time, a record is archived and marked deleted; until the server is told otherwise, this runs as a dry run that deletes nothing.</p>' },
      { title: 'Label records', description: '<p>On <strong>Labels</strong>, give products, tooling, documents and the plant\'s tree a label for how sensitive they are. A label marks a record; it blocks nobody. Labels show on those pages only while this is switched on.</p>' },
      { title: 'Work a security incident', description: '<p>The app opens an incident from a critical security event. On <strong>Incidents</strong>, tap <strong>Acknowledge</strong>, then <strong>Say how it was resolved</strong>: what caused it and what was done. Once resolved, <strong>Close it</strong>.</p>' },
      { title: 'Read the rules it names', description: '<p><strong>The rules it names</strong> says, for 21 CFR Part 11, TISAX and IATF 16949, what the app does and what your plant must still do itself. The app does not make a plant meet any of them.</p>' }
    ]
  },
  {
    slug: 'my-leave',
    tour: 5,
    title: 'Ask for time off',
    category: 'Profile & Settings',
    order: 30,
    module: 'hr',
    permissions: [],
    pageRoute: '/hr',
    tags: ['leave', 'time off', 'vacation', 'holiday', 'sick', 'balance', 'approve'],
    overview: 'My leave shows what you have of each kind of leave, and is where you ask for time off. Time off is counted in the hours you were due to work, so a day your crew is off costs nothing.',
    steps: [
      { title: 'See what you have', description: '<p>Open <strong>My leave</strong> from your own menu. <strong>What I have</strong> lists each kind of leave kept against a balance, and every change to it is listed at the foot of the page.</p>' },
      { title: 'Ask for time off', description: '<p>Under <strong>Ask for time off</strong>, pick the leave type and the days (or the hours of part of one day). Before you ask, it says what it costs, what you will have then, and who of your crew or trade is off then. Tap <strong>Ask for it</strong>. A kind that needs no approving is approved at once.</p>' },
      { title: 'Hear the answer', description: '<p>The person you report to answers it, or their stand-in, or someone above them. You are told the answer. To call it off, tap <strong>Call it off</strong>: once it is approved, that goes back to whoever approved it.</p>' },
      { title: 'Answer someone else\'s', description: '<p>Time off waiting for you is at the top of My leave and in Waiting for me. Tap <strong>Approve</strong>, or say why and tap <strong>Refuse</strong>. Where your plant limits how many may be off and this goes over it, say why it may.</p>' }
    ]
  },
  {
    slug: 'keep-leave-records',
    title: 'Keep the leave records',
    category: 'Admin',
    order: 50,
    module: 'hr',
    permissions: ['MANAGE_LEAVE', 'VIEW_LEAVE_BALANCES', 'EDIT_HR_RECORDS', 'EXPORT_PAYROLL'],
    pageRoute: '/hr/setup',
    tags: ['hr', 'leave', 'balance', 'earning', 'payroll', 'pay code', 'records', 'attendance points', 'shutdown'],
    overview: 'HR and leave keeps every change to a balance as a line, so a balance is always their sum. The app knows no country\'s leave law: your plant enters its own rules.',
    steps: [
      { title: 'Set it up', description: '<p>The leave types, groups of people, kinds of unplanned absence and reasons to correct a balance are your lists (Plant Settings, Lists). On <strong>Manage &gt; HR set-up</strong>, say when the leave year starts and the pay period, add how each leave type is earned by each group with <strong>Add the rule</strong>, and bring in opening balances <strong>From a file</strong>. Leave is earned once a day; <strong>Earn now</strong> does it at once.</p>' },
      { title: 'Look after a person', description: '<p>On <strong>Manage &gt; People and leave</strong>, pick a person to see their balances and every change. Set their group and the day they started; correct a balance with one of your reasons and tap <strong>Correct it</strong>. Their employee record is there for whoever may see it; opening someone else\'s is logged.</p>' },
      { title: 'Absences and shutdowns', description: '<p>With HR on, the absent tick on the shift report says what kind of absence it was, and becomes leave of the type you chose for that kind. A shutdown on your calendar is booked as leave from HR set-up, for the groups it is charged to.</p>' },
      { title: 'Payroll', description: '<p>On <strong>Manage &gt; Payroll</strong>, pick a day in the pay period to see the hours taken by pay code, and tap <strong>Download as a spreadsheet</strong>. Once it is sent, tap <strong>Close the period: it is sent</strong>: a later correction then shows in the next period as a change.</p>' },
      { title: 'Attendance points', description: '<p>Where your plant switches them on (Plant Settings, Rules), each kind of unplanned absence scores what you say, and a protected kind never does. Reaching the threshold makes an action for whom the person reports to; it decides nothing by itself. A point is taken back only with a reason, with <strong>Take it back</strong>, and is kept.</p>' }
    ]
  }
];

