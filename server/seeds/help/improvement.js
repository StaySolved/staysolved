// server/seeds/help/improvement.js
// Built-in Help: safety incidents, kaizen ideas and 6S audits. Each shows only while its
// module is on. Format and rules: seeds/help/index.js.

module.exports = [
  {
    slug: 'report-a-safety-incident',
    title: 'Report a safety incident or a near miss',
    category: 'Safety',
    order: 1,
    module: 'safety',
    pageRoute: '/safety/incidents/new',
    tags: ['safety', 'incident', 'near miss', 'injury', 'hazard', 'report'],
    overview: 'Anyone can report an injury, a near miss, a hazard, a spill, a fire or damage. A near miss that is reported can be put right before someone is hurt. Get help for anyone who is hurt first; report afterwards.',
    steps: [
      { title: 'A near miss in two taps', description: '<p>On <strong>Report Safety Incident</strong> (or the Safety Overview), tap <strong>Report a near miss</strong>, say <strong>What could have happened?</strong>, pick <strong>Where</strong> if you like, and tap <strong>Send</strong>. It is reported now, as yours, and looked at like any other incident. For more detail, use the full form below.</p>' },
      { title: 'Open the form', description: '<p>Open <strong>Operations &gt; Report Safety Incident</strong>.</p>' },
      { title: 'Say what kind it was', description: '<p>Pick what kind it was, for example an injury, a near miss or a hazard. The form then asks only what matters for that kind. The kinds are your plant\'s own list (Plant Settings, Lists): each one counts as one of seven, so a kind such as "Slip or trip" that counts as an injury asks who was hurt.</p>' },
      { title: 'Say what happened', description: '<p>Give the date, the time and the place: pick one of your plant\'s areas or {{lines}}, or <strong>Somewhere else</strong> and say it in words. Describe what happened and what was done straight away. Add witnesses and photos if you have them.</p>' },
      { title: 'Send it', description: '<p>Tap <strong>Report Incident</strong>. The people responsible for safety see it at once.</p>' }
    ]
  },
  {
    slug: 'investigate-a-safety-incident',
    tour: 30,
    title: 'Investigate and close a safety incident',
    category: 'Safety',
    order: 2,
    module: 'safety',
    permissions: ['VIEW_SAFETY_INCIDENTS', 'MANAGE_SAFETY_INCIDENTS'],
    pageRoute: '/safety/incidents',
    tags: ['safety', 'investigation', 'corrective action', 'root cause', 'close'],
    overview: 'Every report is followed through: what caused it, what will stop it happening again, who does that and by when. An incident is closed when its actions are done.',
    steps: [
      { title: 'Find the incident', description: '<p><strong>Operations &gt; Safety Overview</strong> shows the open incidents and the ones open over 30 days. <strong>Operations &gt; Incident Log</strong> lists them all. Open one to read the report.</p>' },
      { title: 'Record the investigation', description: '<p>On the <strong>Investigation</strong> tab, tap <strong>Add Investigation</strong>. Pick the <strong>Root Cause</strong> and the <strong>Contributing Factors</strong>, write the findings and tap <strong>Save Investigation</strong>.</p>' },
      { title: 'Add corrective actions', description: '<p>Tap <strong>Add Action</strong> for each thing to be done. Say whether it is immediate, short term or long term, who it is assigned to and the target date. It is that person\'s action: it shows in their list under Operations, Actions, and as overdue once the date has passed. Its status goes from Pending to Completed, and to Verified once someone who manages incidents has checked it. An incident closes when every action is verified.</p>' },
      { title: 'Close it', description: '<p>When the actions are done, tap <strong>Close Incident</strong>.</p>' }
    ],
    additionalContent: '<p>Names and medical details of the people involved are shown only to roles allowed to see them. <strong>Export</strong> saves the list as a file.</p>'
  },
  {
    slug: 'kaizen-ideas',
    tour: 31,
    title: 'Suggest an improvement',
    category: 'Kaizen',
    order: 1,
    module: 'kaizen',
    permissions: ['VIEW_KAIZEN', 'CREATE_KAIZEN'],
    pageRoute: '/kaizen/submit',
    tags: ['kaizen', 'idea', 'suggestion', 'improvement', 'vote', 'leaderboard'],
    overview: 'The people doing the work see what wastes time, material or effort. {{kaizen}} is where they say so: a short idea, visible to everyone, that others can vote for.',
    steps: [
      { title: 'Submit your idea', description: '<p>Open <strong>Operations &gt; Submit Idea</strong>. Give it a short title and describe it. Pick the <strong>Impact Area</strong> (cost, quality, safety or productivity) and the <strong>Priority Level</strong>, then tap <strong>Submit Suggestion</strong>.</p>' },
      { title: 'See what others suggested', description: '<p><strong>Operations &gt; View Suggestions</strong> lists every idea with its status, from pending review to done.</p>' },
      { title: 'Vote', description: '<p>Vote on an idea with like, love or dislike. Ideas with more points rise in the list. Tap again to change your vote.</p>' },
      { title: 'See who contributes', description: '<p><strong>Operations &gt; Contributors</strong> shows who has suggested the most and whose ideas were approved.</p>' },
      { title: 'Keep a view', description: '<p>The page opens the way you left it. Tap <strong>Save this view</strong> and name it to come back to the same filters later: it is then under <strong>My views</strong>.</p>' }
    ]
  },
  {
    slug: 'kaizen-review',
    title: 'Review improvement ideas',
    category: 'Kaizen',
    order: 2,
    module: 'kaizen',
    permissions: ['MANAGE_KAIZEN'],
    pageRoute: '/kaizen/list',
    tags: ['kaizen', 'approve', 'reject', 'review', 'implement'],
    overview: 'Reviewers decide on each idea and move it along until it is done, so the people who suggested it can see what became of it.',
    steps: [
      { title: 'Find the ideas waiting', description: '<p>Open <strong>Operations &gt; View Suggestions</strong> and filter on <strong>Pending Review</strong>.</p>' },
      { title: 'Decide', description: '<p>Open an idea and tap <strong>Approve</strong> or <strong>Reject</strong>. Tell the person who suggested it why.</p>' },
      { title: 'Follow it through', description: '<p>Tap <strong>Start Implementation</strong> when work begins and <strong>Mark as done</strong> when it is finished. Starting it makes it your action: it is in your list under Operations, Actions, where it can be given a day or given to someone else, and it is done when the idea is marked done. Everyone sees the status change.</p>' },
      { title: 'Say what it saved', description: '<p>Once a kaizen is done, whoever manages kaizen or put it forward taps <strong>Say what it saved</strong>: in words, and how much with what it is counted in where it is known (for example 40 hours a year). The list adds up what the kaizens saved, by what it is counted in.</p>' }
    ]
  },
  {
    slug: 'six-s-audit',
    tour: 32,
    title: 'Do a {{sixs}} audit',
    category: '6S',
    order: 1,
    module: 'sixs',
    permissions: ['VIEW_CHECKS'],
    pageRoute: '/6s/areas',
    tags: ['6s', '5s', 'audit', 'score', 'workplace', 'organization'],
    overview: 'A {{sixs}} audit scores an area against its own questions under Sort, Set in order, Shine, Standardize, Sustain and Safety. Done on a schedule, the scores show whether the area is holding its standard.',
    steps: [
      { title: 'Pick an audit', description: '<p>Open <strong>Operations &gt; Audits</strong>. <strong>To do</strong> lists each area\'s audit, the ones that are due first. Tap <strong>Start</strong>.</p>' },
      { title: 'Score each question', description: '<p>Walk the area and score every question. Add a note under a score that needs explaining, so the team knows what to fix. <strong>Keep the answers</strong> saves what you have.</p>' },
      { title: 'Finish', description: '<p>Write your recommendations and tap <strong>Finish</strong>. The audit shows under <strong>Done</strong> with its score.</p>' }
    ]
  },
  {
    slug: 'six-s-areas',
    title: 'Set up {{sixs}} audits and follow the scores',
    category: '6S',
    order: 2,
    module: 'sixs',
    permissions: ['MANAGE_CHECKS'],
    pageRoute: '/6s/areas',
    tags: ['6s', 'areas', 'questions', 'frequency', 'trends', 'target'],
    overview: 'Each area has an audit with its own questions, how often it is due and the score it aims for. The trends show each audit\'s score over time and which heading needs the most work.',
    steps: [
      { title: 'Write an audit', description: '<p>Open <strong>Operations &gt; Audits</strong>, the tab <strong>The checks</strong>, and tap <strong>New check</strong>. Name it after the area. It starts with one question under each of the six headings.</p>' },
      { title: 'Write its questions', description: '<p>Reword the questions, add more under a heading or take one out. Write them so two auditors would give the same score. Say how often it is due and the score it aims for, then tap <strong>Save the check</strong>.</p>' },
      { title: 'Follow the scores', description: '<p><strong>Operations &gt; {{sixs}} Trends</strong> shows each audit\'s latest score beside its target and the ones before it, and the average under each heading.</p>' },
      { title: 'Retire an audit', description: '<p><strong>Switch it off</strong> takes an audit that is no longer used out of the list and keeps the ones already done. <strong>Switch it on</strong> returns it.</p>' }
    ]
  },
  {
    slug: 'problem-solving',
    title: 'Work a problem that keeps coming back',
    category: 'Kaizen',
    order: 3,
    module: 'problem_solving',
    permissions: ['VIEW_PROBLEM_SOLVING', 'OPEN_PROBLEM_SOLVING', 'MANAGE_PROBLEM_SOLVING'],
    pageRoute: '/problem-solving',
    tags: ['problem solving', '5 whys', '8d', 'root cause', 'complaint', 'chronic', 'containment'],
    overview: 'A problem-solving record is for a problem that keeps coming back, or a complaint from a customer or a supplier: it is worked to its cause and closed once someone else says the fix held.',
    steps: [
      { title: 'Open one', description: '<p>When a problem has come back as often as your plant says (Plant Settings, Rules), the call\'s <strong>Open against this problem</strong> offers <strong>Open a problem-solving record</strong>. You can also open one on <strong>Operations &gt; Problem solving</strong> with <strong>Open a record</strong>: pick its kind, say what it is about, and where it came from. Opened from a problem, its calls come with it, and new calls of that problem join it.</p>' },
      { title: 'Contain it, and find its cause', description: '<p>On the record, point at a temporary fix or a hold as its containment, say what caused it, and what was changed (a setting, a check, a document). Its cause stands beside the cause each of its calls was closed with; it changes no fix. Each step has a day from its kind, and a step past its day is told of.</p>' },
      { title: 'Add its actions', description: '<p>Under <strong>Its actions</strong>, add what is to be done, with an owner and a day. They are in each owner\'s actions too.</p>' },
      { title: 'Close it', description: '<p>Once its cause is said and its actions are done, someone other than its owner taps <strong>Close it: the fix held</strong>. The record then says how often the problem came back since. If it comes back, the record is opened again with what it was. <strong>Print the record</strong> prints it as one page.</p>' },
      { title: 'Set its kinds', description: '<p>Whoever manages problem solving opens <strong>Kinds</strong> on the Problem solving page: how many days each step has, and the questions each kind asks. A record takes its days when it is opened. Kinds are added and renamed in Plant Settings, Lists.</p>' }
    ]
  }
];

