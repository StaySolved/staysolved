// server/seeds/help/learning.js
// Built-in Help: training, controlled documents and Merlin. Each shows only while its
// module is on. Format and rules: seeds/help/index.js.

module.exports = [
  {
    slug: 'my-training',
    tour: 33,
    title: 'Take your training',
    category: 'Training',
    order: 1,
    module: 'training',
    permissions: ['VIEW_TRAINING'],
    pageRoute: '/training',
    tags: ['training', 'quiz', 'assigned', 'due', 'course'],
    overview: 'Training assigned to you is listed under your name, with its due date. Most trainings are something to read or watch, followed by a short quiz.',
    steps: [
      { title: 'See what is assigned', description: '<p>Tap your name in the menu bar, then <strong>My Training</strong>. Overdue trainings are marked. Tap one to open it.</p>' },
      { title: 'Go through the content', description: '<p>Watch the video or read the document, then tap <strong>Mark Content as Viewed</strong>.</p>' },
      { title: 'Take the quiz', description: '<p>Tap <strong>Start Quiz</strong>, answer each question and tap <strong>Submit Quiz</strong>. You see your score straight away. If you did not pass, you can try again while you have attempts left.</p>' },
      { title: 'Answers that someone checks', description: '<p>A written answer or a practical task is reviewed by a person. The training shows as submitted for review until they approve it.</p>' }
    ],
    additionalContent: '<p>A recurring training comes back on its schedule, for example every year, with a new due date.</p>'
  },
  {
    slug: 'who-can-run-what',
    title: 'See who can run what, and sign people off',
    category: 'Training',
    order: 3,
    module: 'training',
    permissions: ['SIGN_OFF_PEOPLE', 'VIEW_TRAINING_REPORTS'],
    pageRoute: '/training/cover',
    tags: ['sign off', 'skills', 'cover', 'qualified', 'line', 'shift', 'training'],
    overview: 'Each {{line}} and each of your plant\'s skills, with the people signed off on it and who of them is on shift now. Where nobody on shift is signed off, it says so.',
    steps: [
      { title: 'Open it', description: '<p>Open <strong>Manage &gt; Who can run what</strong>. A badge marks who is <strong>On shift</strong>; <strong>Nobody on shift</strong> marks a {{line}} or a skill that the people on shift now are not signed off on.</p>' },
      { title: 'Sign someone off', description: '<p>Tap <strong>Sign someone off</strong>, pick the <strong>Person</strong>, what it is <strong>On</strong> (a {{line}} or a skill) and, where it lapses, the last day, then tap <strong>Sign off</strong>.</p>' },
      { title: 'Take a sign-off back', description: '<p>Tap <strong>Take it back</strong> beside the name and say why. It stays on record.</p>' }
    ],
    additionalContent: '<p>The skills are your plant\'s own list, under Plant Settings, Lists.</p>'
  },
  {
    slug: 'create-training',
    title: 'Write a training and its quiz',
    category: 'Training',
    order: 2,
    module: 'training',
    permissions: ['MANAGE_TRAINING'],
    pageRoute: '/training/manage',
    tags: ['training', 'create', 'quiz', 'video', 'content', 'publish'],
    overview: 'A training is content in sections (a video, a document, a link or text written in the app) with an optional quiz. People can be assigned to it once it is published.',
    steps: [
      { title: 'Create it', description: '<p>Open <strong>Manage &gt; Training Management</strong> and tap <strong>Create training</strong>. Give it a title, a category and how many minutes it takes.</p>' },
      { title: 'Add the content', description: '<p>Tap <strong>Add Section</strong> for each part and pick its type: a video address (YouTube or Vimeo), an uploaded document, an external link, or text you write here.</p>' },
      { title: 'Add a quiz', description: '<p>Switch on <strong>Enable Quiz</strong> and tap <strong>Add Question</strong>. A question can be multiple choice, true or false, a written response or a practical task that someone signs off. Set the <strong>Passing Score (%)</strong> and the <strong>Max Attempts</strong>.</p>' },
      { title: 'Publish it', description: '<p>Tap <strong>Save Training</strong>, then <strong>Publish</strong>. A draft cannot be assigned.</p>' }
    ]
  },
  {
    slug: 'assign-training',
    title: 'Assign training and follow completion',
    category: 'Training',
    order: 3,
    module: 'training',
    permissions: ['ASSIGN_TRAINING', 'MANAGE_TRAINING', 'VIEW_TRAINING_REPORTS'],
    pageRoute: '/training/manage/assignments',
    tags: ['training', 'assign', 'role', 'onboarding', 'reports', 'compliance', 'recurring'],
    overview: 'Training reaches people in three ways: assigned to a person, attached to a role so everyone with that role gets it, or as an onboarding plan for new people. The reports show who is done and who is overdue.',
    steps: [
      { title: 'Assign to people', description: '<p>Under <strong>Assignments</strong>, on <strong>Individual</strong>, pick the training, the people and a due date, then tap <strong>Assign Training</strong>. <strong>Make Recurring</strong> repeats it on a schedule.</p>' },
      { title: 'Attach to a role', description: '<p>On <strong>Role Config</strong>, pick a role and tap <strong>Add trainings</strong>. Say whether each is mandatory, how often it repeats and how many days people have to finish it.</p>' },
      { title: 'Plan onboarding', description: '<p>On <strong>Onboarding</strong>, a template lays out a new person\'s first weeks for a role as phases, each with its trainings, a start day and a length.</p>' },
      { title: 'Follow completion', description: '<p><strong>Reports</strong> shows the completion rate for each training and each person, what is overdue and the quiz results. <strong>Export CSV</strong> saves it as a file.</p>' },
      { title: 'Review answers', description: '<p>Open a person\'s quiz attempt to read their written answers and practical tasks, and tap <strong>Approve</strong> or <strong>Reject</strong>.</p>' }
    ]
  },
  {
    slug: 'document-control',
    tour: 34,
    title: 'Keep controlled documents',
    category: 'Documents',
    order: 1,
    module: 'documents',
    permissions: ['VIEW_DOCUMENTS', 'MANAGE_DOCUMENTS'],
    pageRoute: '/document-control',
    tags: ['documents', 'manual', 'procedure', 'revision', 'version', 'review'],
    overview: 'Document Control keeps manuals, procedures and work instructions in one place, each with its revisions and a review date, linked to the equipment it is about.',
    steps: [
      { title: 'Upload a file', description: '<p>Open <strong>Operations &gt; Document Control</strong> and tap <strong>Upload Document</strong>. Pick the file, give it a title and a category, and set a review date if it has one.</p>' },
      { title: 'Or write it here', description: '<p><strong>Create Article</strong> writes a procedure in the app as an overview and numbered steps.</p>' },
      { title: 'Link it to equipment', description: '<p>Link the document to the assets it applies to. People then find it under <strong>{{Line}} Docs</strong> on the card of that {{line}} on the board.</p>' },
      { title: 'Replace it with a new revision', description: '<p>Open the document\'s version history and tap <strong>Upload New Revision</strong>. Say what changed. The latest revision is the one people see; the older ones are kept.</p>' },
      { title: 'Keep them reviewed', description: '<p>The <strong>Review</strong> filter shows the documents whose review date is due soon or overdue.</p>' },
      { title: 'Approve a new revision', description: '<p>Where your plant asks for it (Plant Settings, Rules), a new revision shows <strong>Waiting for approval</strong> in the version history, and the version before stays the one in use. Someone who may approve documents, other than the person who uploaded it, taps <strong>Approve</strong>.</p>' },
      { title: 'Say who must read it', description: '<p>In the version history, pick the roles under <strong>Who must read it</strong>. Their people find the document in "Waiting for me" until they tap <strong>Read and understood</strong>. A new revision asks them again. The version history says who has read the version in use.</p>' },
      { title: 'Keep a view', description: '<p>The page opens the way you left it. Tap <strong>Save this view</strong> and name it to come back to the same filters later: it is then under <strong>My views</strong>.</p>' }
    ]
  },
  {
    slug: 'ask-merlin',
    tour: 40,
    title: 'Ask {{ai}} about your plant',
    category: 'Merlin',
    order: 1,
    module: 'merlin',
    permissions: ['ACCESS_AI_CHAT'],
    pageRoute: '/ai-chat',
    tags: ['merlin', 'ai', 'assistant', 'chat', 'question'],
    overview: '{{ai}} is the assistant built into the app. Ask it in your own words about the plant\'s records: what is open, what fixed a problem last time, which causes keep coming back. It looks the answer up in the records you are allowed to see.',
    steps: [
      { title: 'Ask', description: '<p>Open <strong>{{ai}} (assistant)</strong> in the menu bar and type your question. Name the {{line}} and the period when you can: "What fixed the jams on Line 2 last month?"</p>' },
      { title: 'Check where the answer came from', description: '<p>Each answer shows the look-ups {{ai}} made. Open them to see the records behind it.</p>' },
      { title: 'Keep or leave a conversation', description: '<p>Your conversations are listed at the side. Start a <strong>New Conversation</strong> for a new subject; rename or archive the old ones.</p>' }
    ],
    additionalContent: '<p>{{ai}} can be wrong. For anything that matters, open the record it points to before you act on it. Times in its answers are the ones people entered, not measurements from the {{lines}}.</p>'
  },
  {
    slug: 'merlin-settings',
    title: 'Teach {{ai}} about your plant',
    category: 'Merlin',
    order: 2,
    module: 'merlin',
    permissions: ['MANAGE_AI_CHAT'],
    pageRoute: '/ai-chat',
    tags: ['merlin', 'knowledge', 'settings', 'ai', 'cost', 'documents'],
    overview: '{{ai}} answers from the plant\'s records. Knowledge entries add what the records do not say: how your plant names things, its rules, and what {{ai}} should always or never suggest.',
    steps: [
      { title: 'Open the settings', description: '<p>Open <strong>{{ai}} (assistant)</strong> in the menu bar and tap <strong>{{ai}} Knowledge Settings</strong>.</p>' },
      { title: 'Add a knowledge entry', description: '<p>Under <strong>Knowledge</strong>, tap <strong>Add entry</strong>. Give it a title, a category and the text. Leave the roles empty for everyone, or pick the roles it is for.</p>' },
      { title: 'Switch an entry off', description: '<p>The eye beside an entry switches it off without deleting it: {{ai}} stops reading it, and it stays in the list.</p>' },
      { title: 'Give it documents', description: '<p>Under <strong>Documents</strong>, upload manuals {{ai}} may quote from. It shows the page an answer came from.</p>' },
      { title: 'Watch the cost', description: '<p><strong>AI Cost Dashboard</strong>, on {{ai}}\'s page, shows what the questions cost, by model and by day, when {{ai}} runs on a paid AI service.</p>' }
    ],
    additionalContent: '<p>Under <strong>LLM Config</strong>, an administrator adds the key of a paid AI service and picks the models {{ai}} uses. A plant can run {{ai}} on its own AI server instead, so that nothing leaves the building; that is set on the server, and the README that comes with the code explains how.</p>'
  }
];
