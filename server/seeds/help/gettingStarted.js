// server/seeds/help/gettingStarted.js
// Built-in Help: what every person needs on the first day, their own settings, and what to
// do when something seems to be missing. Format and rules: seeds/help/index.js.

module.exports = [
  {
    slug: 'sign-in',
    title: 'Sign in',
    category: 'Getting Started',
    order: 1,
    tags: ['login', 'password', 'pin', 'badge', 'locked', 'two-factor', 'forgot'],
    overview: 'You sign in with your email and a password or, if you have no work email, with your badge number and a PIN. An administrator creates your account; nobody can make one for themselves.',
    steps: [
      { title: 'Sign in', description: '<p>Type your email or your badge number under <strong>Email or badge number</strong>, then your password or PIN, and tap <strong>Login</strong>.</p>' },
      { title: 'On a shared tablet', description: '<p>On a tablet the plant registered, the sign-in page lists names: tap yours and type only your PIN. Leave <strong>Keep me logged in</strong> off, and tap your name in the menu bar, then <strong>Logout</strong>, when you walk away. A screen left idle signs out by itself after a warning.</p>' },
      { title: 'If you are asked for a code', description: '<p>Some roles need a second step. Open your authenticator app and type its 6-digit code. The first time, the app walks you through setting it up and gives you backup codes: keep them somewhere safe.</p>' },
      { title: 'Forgot your password or PIN', description: '<p>Ask an administrator. They set a new one for you, and you can change a password afterwards on your <strong>Profile</strong>. Only an administrator can change a PIN.</p>' },
      { title: 'Locked out', description: '<p>After several wrong tries the account locks for a while. Wait until the time shown has passed, or ask an administrator to unlock it.</p>' }
    ]
  },
  {
    slug: 'find-your-way',
    tour: 1,
    tourTarget: 'board-legend',
    title: 'Find your way around',
    category: 'Getting Started',
    order: 2,
    permissions: ['VIEW_DASHBOARD'],
    pageRoute: '/dashboard',
    tags: ['board', 'menu', 'colours', 'colors', 'dashboard', 'navigation'],
    overview: 'The board shows every {{line}} and what is open on it. Everything else is in the menus at the top. You see only what your role may use, so your menus can be shorter than a colleague\'s.',
    steps: [
      { title: 'Read the board', description: '<p>Each card is a {{line}}. Red means a problem was reported and nobody is on it yet. Amber means someone is on it. Blue means it is waiting on a long-term fix. A {{line}} with none of these colours has nothing open.</p>' },
      { title: 'Say which {{lines}} you are on today', description: '<p>Above the cards, a button names the {{lines}} you are on today: your usual ones, until you say otherwise. Tap it and pick today\'s {{lines}}; what you pick holds for today. <strong>Only my {{lines}}</strong> narrows the board to them, and the same button shows them all again.</p>' },
      { title: 'Open a {{line}}', description: '<p>Tap a card to open the {{line}}: its window is where you report a problem and where you work on one. <strong>Sort by Priority</strong> and <strong>Sort by Name</strong> change the order of the cards.</p>' },
      { title: 'The menus', description: '<p><strong>Operations</strong> holds the daily work: the board, the shift report, analytics and the modules your plant uses. <strong>Manage</strong> holds planning. <strong>Setup</strong> is where the plant\'s lists, people and settings are kept.</p>' },
      { title: 'Under your name', description: '<p>Tap your name to choose your <strong>Language</strong> and the <strong>Appearance</strong> (light or dark), to open your <strong>Profile</strong>, and to sign out with <strong>Logout</strong>.</p>' },
      { title: 'Help', description: '<p><strong>Help</strong> in the menu bar opens these articles. Search for a word, or open a category. You see the articles for the parts of the app you can use.</p>' }
    ]
  },
  {
    slug: 'report-a-problem',
    tour: 2,
    tourTarget: 'report',
    title: 'Report a problem on a {{line}}',
    category: 'Getting Started',
    order: 3,
    permissions: ['VIEW_DASHBOARD'],
    pageRoute: '/dashboard',
    tags: ['issue', 'report', 'operator', 'board', 'photo', 'station'],
    overview: 'When something goes wrong on a {{line}}, report it from the board so maintenance sees it at once, on every screen.',
    steps: [
      { title: 'Open the {{line}}', description: '<p>On the board, tap the {{line}} where the problem is, or <strong>Report a problem</strong> on its card. Its window also shows what is already open there.</p>' },
      { title: 'Pick the problem', description: '<p>The problems reported most often on this {{line}} are offered first: tap one, or search for another by name.</p>' },
      { title: 'Add what you saw', description: '<p>If the {{line}} has {{stations}}, pick the {{station}}. Add a few words about what happened and, if it helps, a photo. Then tap <strong>Submit Problem</strong>.</p>' },
      { title: 'Say if it is urgent, and who you need', description: '<p>Tick <strong>Urgent</strong> when it cannot wait: urgent calls come first on the card of the {{line}}. Under <strong>Ask for (optional)</strong> you can name a trade (an electrician) or a person. Both show on the board beside the call. You can take the urgency back afterwards with <strong>More</strong> and <strong>Not urgent</strong> on your own call. You can also say what the {{line}} is doing: stopped, or <strong>Running, but badly</strong>. Nobody has to say it. A stopped {{line}} comes first on the board, then one running badly. The app does not add that time up.</p>' },
      { title: 'Something that is not a problem', description: '<p>Under <strong>Or another kind of call</strong> are the other things your plant lets you send: waiting for material, need quality, need help. Tap one, add a few words if they help, and submit. Such a call has no cause to find: whoever comes taps <strong>Close</strong> when it is dealt with, and you can close your own. A kind your plant set as counted only closes itself as you send it; it is there so the plant can count how often it happens.</p>' },
      { title: 'When nothing in the list fits', description: '<p>Tap <strong>Something else</strong> and say what it is in a few words, or add a photo and say nothing. It is reported like any problem. Whoever keeps your plant\'s problem list then adds it to the list, so next time it is there to tap.</p>' },
      { title: 'Sent it on the wrong {{line}}?', description: '<p>Open your report and tap <strong>More</strong>, then <strong>Move to another {{line}}</strong>, pick the right one and tap <strong>Move it</strong>. It keeps who reported it and when, and a note says where it came from. A supervisor can move anyone\'s report. If the same thing is already open on the right {{line}}, the app says so: report it there and remove this one.</p>' },
      { title: 'Watch it get picked up', description: '<p>The {{line}} turns red on the board. When someone starts on it, it turns amber; when it is fixed, the colour goes away.</p>' },
      { title: 'See what happened to it', description: '<p>When your report is fixed, the board tells you: who fixed it, how long it took, the cause and what was done. Tap <strong>Got it</strong> to close the note. <strong>My reports</strong>, under your name in the menu bar, lists what you reported in the last 7 days and where each one stands.</p>' },
      { title: 'With no network', description: '<p>If the server cannot be reached, the report is kept on the device and the page says "not sent" at the top. It is sent by itself when the server answers, as yours: on a shared tablet it waits for you to sign in again. Nothing needs to be typed twice.</p>' }
    ],
    additionalContent: '<p>If the same problem is already open on that {{line}}, you are asked to say what is happening this time and to tap <strong>Log Recurrence</strong>, so it counts as happening again instead of as a second problem.</p><p>For a problem marked as a quality problem, the app also asks whether product is on hold, if your role looks after holds.</p>'
  },
  {
    slug: 'your-profile',
    tour: 90,
    title: 'Your profile, language and password',
    category: 'Profile & Settings',
    order: 1,
    pageRoute: '/profile',
    tags: ['profile', 'language', 'password', 'dark', 'theme', 'two-factor', 'authenticator'],
    overview: 'Your own settings are under your name in the menu bar: the language you read the app in, a light or dark screen, your password and two-factor sign-in.',
    steps: [
      { title: 'Language', description: '<p>Tap your name, then pick a language under <strong>Language</strong>. It changes the app for you only. Names your plant typed in, such as problems and root causes, show in your language where the plant has entered them.</p>' },
      { title: 'Light or dark', description: '<p>Under <strong>Appearance</strong>, pick <strong>Light</strong>, <strong>Dark</strong> or <strong>Same as this device</strong>. The choice is kept on the device you are using, so a shared tablet and your phone can differ.</p>' },
      { title: 'Change your password', description: '<p>Open <strong>Profile</strong> and tap <strong>Change Password</strong>. Type your current password, then the new one twice, and tap <strong>Update Password</strong>.</p>' },
      { title: 'Two-factor sign-in', description: '<p>On your <strong>Profile</strong>, tap <strong>Enable Two-Factor Authentication</strong>, scan the QR code with an authenticator app, type the code it shows and tap <strong>Verify &amp; Enable</strong>. Save the backup codes: they are shown once.</p>' }
    ],
    additionalContent: '<p>If you sign in with a badge number and a PIN, ask an administrator to change the PIN.</p>'
  },
  {
    slug: 'my-stats',
    title: 'See your own numbers',
    category: 'Profile & Settings',
    order: 2,
    permissions: ['VIEW_USER_STATS'],
    pageRoute: '/my-stats',
    tags: ['stats', 'performance', 'reported', 'resolved'],
    overview: 'My Stats counts what you reported and what you fixed in a period, with your average time to resolve.',
    steps: [
      { title: 'Open it', description: '<p>Tap your name in the menu bar, then <strong>My Stats</strong>.</p>' },
      { title: 'Pick the period', description: '<p>Under <strong>Filters</strong>, set the <strong>Time Period</strong>: the last 7, 30 or 90 days, or the last year.</p>' },
      { title: 'Read the numbers', description: '<p><strong>Issues Reported</strong> and <strong>Issues Resolved</strong> count your reports and your fixes. <strong>Quality Issues</strong> counts the ones with a quality hold. <strong>Avg Resolution Time</strong> comes from the times people entered, not from the {{lines}}.</p>' }
    ]
  },
  {
    slug: 'something-is-missing',
    title: 'A menu, a button or a page is missing',
    category: 'Troubleshooting',
    order: 1,
    tags: ['missing', 'permission', 'access denied', 'module', 'off', 'offline', 'reconnecting'],
    overview: 'The app shows each person what their role may use and what the plant has switched on. When something you expected is not there, it is nearly always one of the reasons below.',
    steps: [
      { title: 'Your role does not include it', description: '<p>A menu item or a button you cannot use is not shown, and a page you may not open says <strong>Access denied</strong>. Ask an administrator to add it to your role.</p>' },
      { title: 'The module is off', description: '<p>A page that says it is turned off for this plant belongs to a module nobody switched on. An administrator can turn it on in <strong>Setup &gt; Plant Settings</strong>.</p>' },
      { title: 'The board looks out of date', description: '<p>A notice on the board says when it is reconnecting or offline. It reloads by itself; check the network on your device if the notice stays.</p>' },
      { title: 'A problem is not in the list', description: '<p>Only an administrator adds problems, root causes and actions to the plant\'s lists. Report the closest one, say what is different in the comments, and ask for the list to be updated.</p>' }
    ],
    additionalContent: '<p>If none of these fits, tell your supervisor or an administrator what you were doing and what the screen said.</p>'
  }
];
