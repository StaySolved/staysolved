// server/seeds/help/operations.js
// Built-in Help: the daily work on the floor. Fixing problems, the timeline, the shift
// report, analytics, changeovers and setup sheets. Format and rules: seeds/help/index.js.

module.exports = [
  {
    slug: 'fix-a-problem',
    tour: 3,
    tourTarget: 'board-card',
    title: 'Pick up and fix a problem',
    category: 'Operations',
    order: 1,
    permissions: ['VIEW_DASHBOARD'],
    pageRoute: '/dashboard',
    tags: ['issue', 'resolve', 'root cause', 'technician', 'work notes', 'fix'],
    overview: 'Whoever fixes a problem picks it up, notes what they find, and closes it with the root cause and what fixed it. That record is what makes the analytics, and {{ai}}, useful.',
    steps: [
      { title: 'Say you have seen it', description: '<p>When you cannot start yet, tap <strong>Seen, coming</strong> on the call. It stays red, the card and the board say who is coming, and the person who sent it knows someone has seen it.</p>' },
      { title: 'Say you are on it', description: '<p>Open the {{line}} on the board, find the problem under <strong>Active Issues</strong> and tap <strong>I\'m on it</strong>. The {{line}} turns amber, so everyone sees someone is working on it.</p>' },
      { title: 'Add work notes', description: '<p>Under <strong>Work Notes</strong>, write what you check and what you find as you go, with a photo if it helps. Notes are what the next person reads when the same problem comes back.</p>' },
      { title: 'Hand it on, or leave it', description: '<p>When you are called away, tap <strong>More</strong>, then <strong>I\'m off it</strong>. Pick the person you hand the job to, or nobody, and say where it stands. Handed on, it is theirs and stays amber. With nobody left on it, it goes back to red and waits for the next person; the time work first started is kept.</p>' },
      { title: 'Say when it runs again', description: '<p>Where the call says the {{line}} is stopped, tap <strong>More</strong>, then <strong>Running badly</strong> or <strong>Running again</strong> when that changes, even if the fix is not finished. The board follows what was said last.</p>' },
      { title: 'Look at what worked before', description: '<p>When this problem has been fixed on this {{line}} before, a <strong>Seen before</strong> line shows how often, and the usual cause. Under it is a fix that held, the one that kept the problem away, with the cause it was for said first: that cause is not always the usual one, and it is not a guess at what is wrong today. Find today\'s cause first, and use the fix where it is the same. A fix is called one that held once it was done at least twice and held more often than not, each time for the plant\'s days (7 to start with) without the problem coming back; one that held the one time it was tried is shown as too soon to call. Where the most frequent fix kept coming back, it says so. <strong>Use this fix</strong> fills in the fix that held. Under it, <strong>Open against this problem</strong> lists what is already in hand for it on this {{line}}: a temporary fix still in place, an action, a PM task that was suggested, each with who owns it, or nobody.</p>' },
      { title: 'Resolve it', description: '<p>Tap <strong>Resolve</strong>. Pick the <strong>Root Cause</strong> and the <strong>Actions Taken</strong>, write under <strong>Specific Details</strong> what you did and why it broke, and tap <strong>Resolve Issue</strong>. A problem belongs to the {{line}} it was reported on. Where it came from somewhere else, say so under <strong>Belongs to</strong>: one of its {{stations}}, what was running, the material, or something else in the plant. What was running is listed to pick from; it is never blamed by itself.</p>' },
      { title: 'Say who else fixed it', description: '<p>The fix is recorded under your name. When someone fixed it with you, pick them under <strong>Who else fixed it (optional)</strong> on the same form: a colleague, or a contractor or an outside firm your plant keeps on record with no sign-in. They are named on the fix beside you.</p>' },
      { title: 'Correct a fix that was recorded wrong', description: '<p>Open the issue under <strong>History</strong> and tap <strong>Correct the fix</strong>. Change the cause, the actions or the details, say why, and tap <strong>Save the correction</strong>. The people who fixed it can do this, and so can anyone who may manage {{lines}}. The earlier version stays under the fix, and the time it was fixed does not change. To add something learned later (a part that was ordered, what was seen on the next shift) without changing the fix, write it in the work notes of the issue under <strong>History</strong>.</p>' },
      { title: 'When the cause is not known yet', description: '<p>Pick "Not known yet" as the root cause, and say what was done. Issue Analytics counts these fixes apart from the causes, so they do not crowd the chart. When the cause is found, correct the fix and name it.</p>' }
    ],
    additionalContent: '<p>Pick the cause that explains why it broke, not the symptom. A resolved issue moves to <strong>History</strong> on the same {{line}}.</p>'
  },
  {
    slug: 'monitor-or-defer-a-fix',
    title: 'When a fix needs watching, or has to wait',
    category: 'Operations',
    order: 2,
    permissions: ['VIEW_DASHBOARD'],
    pageRoute: '/dashboard',
    tags: ['monitoring', 'defer', 'long-term', 'reopen', 'recurrence', 'parts', 'temporary fix'],
    overview: 'Not every problem closes in one visit. Monitoring keeps an issue open while you check that a fix holds. A long-term action parks an issue that needs parts or a planned job, with a reason and a target date.',
    steps: [
      { title: 'Apply a fix and watch it', description: '<p>On the issue, tap <strong>Fix Applied, Monitor</strong>. Describe the fix, pick when you expect to know, and tap <strong>Start Monitoring</strong>.</p>' },
      { title: 'Say whether it held', description: '<p>When the time is up, tap <strong>Fix Confirmed</strong>, or <strong>Fix Didn\'t Work</strong> and say why. An issue whose fix did not work stays open for the next try.</p>' },
      { title: 'Say when work waits', description: '<p>When work stops until something comes (parts, the oven to cool, the {{line}} to be released, a service engineer), tap <strong>Wait for something</strong> on the issue, pick what it is <strong>Waiting for</strong>, say what exactly if you like, and when it is expected if you know, then tap <strong>Start waiting</strong>. The {{line}} stays amber and says what it waits for, and when it is late. Tap <strong>The wait is over</strong> to carry on. Issue Analytics then shows how much of the time to fix was waiting. The kinds of wait are the plant\'s list, under <strong>Plant Settings &gt; Lists</strong>.</p>' },
      { title: 'Defer what cannot be fixed now', description: '<p>Tap <strong>Defer to Long-Term</strong>. Pick the <strong>Reason for Deferral</strong>, describe the <strong>Planned Action</strong>, set the <strong>Target Completion Date</strong> and tap <strong>Defer Issue</strong>. The {{line}} shows blue. The planned action is yours: it is in your list under <strong>Operations &gt; Actions</strong>, where its date is moved, and it shows as overdue once the date has passed. <strong>Belongs to</strong> is asked here too, where the problem did not come from the {{line}} itself.</p>' },
      { title: 'Come back to it', description: '<p>When the parts arrive or the job is planned, tap <strong>Resume Work</strong>, or <strong>Resolve Directly</strong> if the work is done.</p>' },
      { title: 'It came back', description: '<p>If someone reports the same problem while it is deferred, the issue is reopened and the report is logged on it. <strong>Reopen</strong>, on a deferred issue, puts it back to open before anyone picks it up. A resolved issue stays resolved: when its problem comes back, report it again, and it counts as a repeat.</p>' },
      { title: 'Say when a fix is only temporary', description: '<p>When you resolve an issue with a fix that will not last, tick <strong>This is a temporary fix</strong> and write what the proper fix needs. It then shows on the {{line}} on the board, at the start of every Shift Report and in <strong>History</strong>, until someone taps <strong>Mark as made permanent</strong>. The next time the same problem is resolved on that {{line}}, the form offers <strong>This fix makes it permanent</strong>.</p>' }
    ]
  },
  {
    slug: 'checks',
    // (a daily page for whoever plans and follows the checks, not for each person who does one)
    tour: 14,
    tourFor: ['MANAGE_CHECKS'],
    title: 'Do a check',
    category: 'Operations',
    order: 3,
    permissions: ['VIEW_CHECKS'],
    pageRoute: '/checks',
    tags: ['check', 'checklist', 'inspection', 'audit', 'reading', 'second person'],
    overview: 'A check is a set of your plant\'s own questions, done at a place: a start-of-shift check on a {{line}}, an audit of an area, a reading taken every day. What was answered is kept, with who answered it.',
    steps: [
      { title: 'Start one', description: '<p>Open <strong>Operations &gt; Checks</strong>. <strong>To do</strong> lists the checks with their kind and place, the ones that are due first. Tap <strong>Start</strong>. A check that is open says since when, and what asked for it where something did (a changeover, the start of a run, work starting on a problem, a fix): tap <strong>Carry on</strong> to go on with it.</p>' },
      { title: 'Answer it', description: '<p>Answer the questions. A reading shows its limits, and whose they are where it follows the product that is running. A sample has a box for each piece. A reading outside its limit says so; one inside it but close says to adjust. Measure again after adjusting and type the new reading: the one before is kept under it. Tap <strong>Keep the answers</strong> to save what you have and come back later: the check stays open for the next person, and each answer keeps who gave it.</p>' },
      { title: 'Finish it', description: '<p>Tap <strong>Finish</strong>. Every question marked * needs an answer first. Where the check asks for it, someone who did not answer it taps <strong>Confirm as the second person</strong> before it can be finished. A check finished after its day, shift or week has passed asks why it is late.</p>' },
      { title: 'Say why one was not done', description: '<p>A check nobody did in its last period says it was not done, with that period. Type why and tap <strong>Keep the reason</strong>. It is then listed under <strong>Done</strong> as not done, with the reason.</p>' },
      { title: 'Read what was done', description: '<p><strong>Done</strong> lists the checks that were finished, with who and when, and how many answers failed. Tap <strong>Read</strong> to see the answers.</p>' },
      { title: 'Write the checks', description: '<p>People who manage checks have a third tab, <strong>The checks</strong>. Tap <strong>New check</strong>: name it, pick its kind and where it is done, add its questions, say how often it is due (every shift, day, week or month, every so many hours, only when someone starts it, or when something happens: a changeover or a run starts, work starts on a problem, a problem is fixed) whether a second person confirms it, and what a failed answer does when the check is finished: nothing more, an action for the person who finishes it, a call on its {{line}}, or a hold on what is running (it says since the last good check). A check that is switched off is no longer offered; the ones already done stay.</p>' },
      { title: 'Write an inspection check', description: '<p>On a check of the kind inspection, a reading can also have a warning limit inside its limit and a number of pieces to measure each time. Under <strong>Whose limits it uses</strong>, pick a limit your {{products}} hold (a weight, a length): the check then takes that limit from the product that is running, so one check serves every product. A product\'s limits are written on the product, under <strong>Limits</strong>.</p>' },
      { title: 'With no network', description: '<p>If the server cannot be reached when you tap <strong>Keep the answers</strong> or <strong>Finish</strong>, the answers are kept on the device and the page says "not sent" at the top. They are sent by themselves when the server answers.</p>' },
      { title: 'Calibrate a gauge, and name it on a check', description: '<p>A gauge is anything in your tree with a check of the kind Calibration at it: its frequency says when it is due. On another check, pick it under <strong>Gauge used</strong>. Where its calibration is overdue, the check says so, and keeps that it was.</p>' },
      { title: 'Correct a wrong answer', description: '<p>On a check that is done, under <strong>Done</strong>, open it and tap <strong>Correct an answer</strong>. Pick it under <strong>Which answer</strong>, give the right one, say <strong>Why it is corrected</strong> and tap <strong>Save the correction</strong>. The answer it replaced stays on the check, under its answers, with who corrected it and when. Whoever did the check, or whoever manages checks, corrects it.</p>' },
      { title: 'A first piece', description: '<p>A check written as a first piece is finished only by whoever your plant lets accept one; anyone else can answer it. Asked for by a changeover, a first piece that fails is asked again at once, so the changeover is completed only once a first piece passes, or it is abandoned.</p>' }
    ]
  },
  {
    slug: 'waiting-for-me',
    // (a stop of the first-use tour: everyone's own list of what is theirs to do)
    tour: 4,
    title: 'See what is waiting for you',
    category: 'Operations',
    order: 3,
    permissions: ['VIEW_DASHBOARD', 'VIEW_LINES'],
    pageRoute: '/waiting',
    tags: ['waiting', 'mine', 'to do', 'actions', 'checks', 'calls'],
    overview: 'One page for what is yours to do, from whatever your plant has switched on: calls that ask for you, your actions, checks that are due for your role.',
    steps: [
      { title: 'Open it', description: '<p>Open the menu under your name and tap <strong>Waiting for me</strong>. The menu counts what is there.</p>' },
      { title: 'Read the parts', description: '<p>Calls that ask for you or for your trade and nobody has started, and the calls you are on. Actions passed up to you, and your own, the late ones first. Checks that are due for your role, and the ones you started. If you answer quality holds, the problems that wait for hold information. A part with nothing in it is not shown.</p>' },
      { title: 'Go and do it', description: '<p>Each part has a link to the page where that work is done: the board, the actions, the checks.</p>' }
    ]
  },
  {
    slug: 'what-i-was-told',
    title: 'Read what you were told',
    category: 'Operations',
    order: 3,
    permissions: ['VIEW_DASHBOARD', 'VIEW_LINES'],
    pageRoute: '/notices',
    tags: ['notice', 'told', 'alert', 'email', 'notify'],
    overview: 'Your plant decides who hears about what: a call on your {{lines}}, product put on hold, an action passed up to you. What you were told is kept in one place.',
    steps: [
      { title: 'Open it', description: '<p>Open the menu under your name and tap <strong>What I was told</strong>. The menu counts the ones you have not read. The newest comes first; tap one to go to where it happened.</p>' },
      { title: 'Say how you are told', description: '<p>Under <strong>How I am told</strong>, switch <strong>In the app</strong> or <strong>By email</strong> off or on. Email goes only where your plant has set it up and you sign in with an address.</p>' }
    ]
  },
  {
    slug: 'on-call',
    title: 'See or set who is on call',
    category: 'Operations',
    order: 3,
    permissions: ['VIEW_DASHBOARD'],
    pageRoute: '/on-call',
    tags: ['on call', 'trade', 'week', 'electrician', 'mechanic', 'notify'],
    overview: 'For each trade, one person can be on call for the week. Everyone can see who it is, and a rule of your plant\'s can tell whoever is on call.',
    steps: [
      { title: 'See who is on call', description: '<p>Open <strong>Operations &gt; On call</strong>. Each trade shows who is on call this week and next.</p>' },
      { title: 'Say who it is', description: '<p>A supervisor picks the person for each trade and week; the people of that trade come first in the list. Pick <strong>Nobody</strong> to clear it. It is set for this week and the next.</p>' }
    ]
  },
  {
    slug: 'actions',
    // (a daily page for whoever follows the plant's actions; a person's own are in Waiting for me)
    tour: 15,
    tourFor: ['VIEW_ACTIONS'],
    title: 'Keep track of what is to be done',
    category: 'Operations',
    order: 3,
    permissions: ['VIEW_DASHBOARD'],
    pageRoute: '/actions',
    tags: ['actions', 'owner', 'due date', 'overdue', 'follow-up', 'morning meeting', 'park', 'pass up'],
    overview: 'An action is something to be done, with one owner and a day it is due. It can be about an issue or a {{line}}, or stand by itself, like a point from the morning meeting. The page shows what is yours, what is late and what was passed up.',
    steps: [
      { title: 'Add one', description: '<p>Open <strong>Operations &gt; Actions</strong>. Say what is to be done, and by when: a day, or an occasion in words such as "the next shutdown". Tap <strong>Add action</strong>. It is yours. People who manage actions can pick whose it is.</p>' },
      { title: 'See what is yours and what is late', description: '<p><strong>Mine</strong> lists your open actions, the earliest day first. <strong>Overdue</strong> lists open actions whose day has passed: your own, or the whole plant\'s if your role sees them. An occasion is never late.</p>' },
      { title: 'Work one', description: '<p>Tap an action to open it. <strong>Add a note</strong> says where it stands. <strong>Done</strong> closes it. <strong>Change the date</strong> moves it: the first day said is kept beside it, with how many times it has moved.</p>' },
      { title: 'Park it, or pass it up', description: '<p><strong>Park it</strong> when nothing can happen for now: say why and the day to look at it again. A parked action is not overdue. <strong>Pass it up</strong> sends it to a person who can decide; the action then says whether they have opened it.</p>' },
      { title: 'Close one that will not be done', description: '<p><strong>Drop it</strong>, with the reason. Dropped and done actions are under <strong>Closed</strong>, and can be reopened.</p>' }
    ]
  },
  {
    slug: 'timeline',
    tour: 11,
    title: 'Look back at what happened on a {{line}}',
    category: 'Operations',
    order: 3,
    permissions: ['VIEW_LINES'],
    pageRoute: '/timeline',
    tags: ['timeline', 'history', 'events', 'search', 'past'],
    overview: 'The timeline lists everything recorded on one {{line}} in order: problems reported and fixed, work notes, changeovers, changed settings and quality holds.',
    steps: [
      { title: 'Open it', description: '<p>Open the timeline from the <strong>Operations</strong> menu and pick a {{line}}. The arrows step to the previous and the next {{line}}.</p>' },
      { title: 'Pick the dates', description: '<p>Set the <strong>Start Date</strong> and the <strong>End Date</strong>. <strong>More Filters</strong> narrows the list to one shift or to a word you search for.</p>' },
      { title: 'Show one kind of event', description: '<p>The buttons <strong>Issues</strong>, <strong>Changeovers</strong>, <strong>Parameters</strong>, <strong>Quality</strong>, <strong>Work Notes</strong> and <strong>Notes</strong> show or hide each kind of event.</p>' },
      { title: 'Add a note with no problem behind it', description: '<p>For something worth knowing that is not a problem (a contractor\'s visit, a setting changed by hand), open the {{line}} on the board and tap <strong>Add a note to this {{line}}</strong>, write it, and tap <strong>Add the note</strong>. It shows here, with who wrote it and when.</p>' },
      { title: 'Open an event', description: '<p>Tap an event to see where and when it happened, who fixed it, the root cause and the actions taken.</p>' },
      { title: 'Keep a view', description: '<p>The page opens the way you left it. Tap <strong>Save this view</strong> and name it to come back to the same filters later: it is then under <strong>My views</strong>.</p>' }
    ]
  },
  {
    slug: 'shift-report',
    tour: 10,
    tourTarget: 'handover',
    title: 'Start and end a shift with the Shift Report',
    category: 'Operations',
    order: 4,
    permissions: ['VIEW_SHIFT_REPORTS'],
    pageRoute: '/shift-report',
    tags: ['shift', 'handover', 'report', 'supervisor', 'print'],
    overview: 'The Shift Report shows what happened in a shift: the issues, what fixed them and what is still open. The outgoing shift leaves a handover note on it for the next one.',
    steps: [
      { title: 'Pick the shift', description: '<p>Open <strong>Operations &gt; Shift Report</strong>. Under <strong>Report Filters</strong>, pick the <strong>Shift</strong> and the date. It opens on the shift running now.</p>' },
      { title: 'Read what is waiting', description: '<p>At the start of a shift, the report also lists preventive maintenance that is overdue or due today, the changeovers scheduled today and product on hold, for the modules your plant uses, and any temporary fixes that are still in place.</p>' },
      { title: 'Go through the issues', description: '<p><strong>Summary</strong> counts the issues: total, resolved, open and in progress. <strong>Issues List</strong> gives each one with its root cause, the actions taken, and who reported and resolved it.</p>' },
      { title: 'Mark who is absent', description: '<p>With one shift on one date shown, <strong>Who is absent</strong> names the people marked absent on it. A supervisor taps <strong>Mark who is absent</strong> to see the people due on the shift (its crew\'s people, and the people on that shift) and ticks a person: for the whole shift, or with a time under <strong>From</strong> for the rest of it. Untick to take it back.</p><p>It is one tick and nothing more: no reason is asked, it stays with this shift\'s report, and nothing adds a person\'s absences up. A person marked absent is away for the app: what would go to them goes to their stand-in.</p>' },
      { title: 'Leave a handover note', description: '<p>Before you go, write what the next shift needs to know in the box <strong>For the whole plant</strong> and tap <strong>Save note</strong>. For one area, {{line}} or trade, pick it under <strong>Add a note for...</strong> and write that one too. The next shift sees them at the top of their report, their own areas, {{lines}} and trades first. A note you change keeps the earlier version.</p>' },
      { title: 'Say you have read it', description: '<p>When you have read a note, tap <strong>Got it</strong>. The note then says who has read it, so the person who wrote it knows it reached the shift. A note changed after you read it asks again.</p>' },
      { title: 'Print it', description: '<p><strong>Print this report</strong> gives a paper copy for the shift meeting.</p>' },
      { title: 'Keep a view', description: '<p>The page opens the way you left it. Tap <strong>Save this view</strong> and name it to come back to the same filters later: it is then under <strong>My views</strong>.</p>' }
    ]
  },
  {
    slug: 'plant-numbers',
    tour: 13,
    title: 'See the plant\'s numbers against their targets',
    category: 'Operations',
    order: 5,
    permissions: ['VIEW_ANALYTICS'],
    pageRoute: '/numbers',
    tags: ['numbers', 'targets', 'kpi', 'summary', 'trend'],
    overview: 'One page of the numbers the app already counts: how many problems are reported, how fast people respond and fix, whether fixes hold, what is open now. Each can have a target your plant sets.',
    steps: [
      { title: 'Open it', description: '<p>Open <strong>Operations &gt; The plant\'s numbers</strong>. Each card is one number, over the period picked, with what it was the period before. Cards that say <strong>Right now</strong> count what stands at this moment.</p>' },
      { title: 'Pick the period', description: '<p>Under <strong>Period</strong>, pick the last 7, 28 or 90 days. The page opens the way you left it, and <strong>Save this view</strong> keeps one by name.</p>' },
      { title: 'Set the targets', description: '<p>Whoever manages the plant\'s settings taps <strong>Set the targets</strong>, types a target on any card and taps <strong>Save the targets</strong>. A card then says <strong>On target</strong> or <strong>Off target</strong>. Empty a box to take a target away.</p>' }
    ],
    additionalContent: '<p>The times here are entered by people as they work an issue, so they are times to respond and to fix, not measured stops. Each number is the one its own page shows: Issue Analytics, PM Trends, the changeover times.</p><p><strong>Fixes that held, of those old enough to judge</strong> leaves out the fixes made in the plant\'s last few days (7 to start with, under <strong>Rules</strong> in Plant Settings), because their problem could still come back. Over the last 7 days there is often nothing to show yet.</p>'
  },
  {
    slug: 'line-year',
    title: 'Look at a {{line}} over twelve months',
    category: 'Operations',
    order: 5,
    permissions: ['VIEW_ANALYTICS'],
    pageRoute: '/line-year',
    tags: ['year', 'months', 'totals', 'history', 'hours'],
    overview: 'Twelve months of one {{line}} on one page: how many problems, how many hours went into fixing them, holds, changeovers and checks, month by month, with the year added up.',
    steps: [
      { title: 'Pick the {{line}}', description: '<p>Open <strong>Operations &gt; A {{line}} over twelve months</strong> and pick the {{line}}. The page opens on the one you left it on, or the first {{line}} the first time.</p>' },
      { title: 'Read the months', description: '<p>Each row is a month, the oldest first and this month last. <strong>Hours to fix</strong> is the time people entered for every fix that month, added up; the medians beside it are the typical fix and the typical response. The last row adds the twelve months up; a median has no total.</p>' }
    ],
    additionalContent: '<p>The times are entered by people as they work each problem. They are time to respond and time to fix, not measured stops of the {{line}}.</p>'
  },
  {
    slug: 'find-where-problems-come-from',
    tour: 12,
    tourTarget: 'pareto',
    title: 'Find where problems come from',
    category: 'Operations',
    order: 5,
    permissions: ['VIEW_ANALYTICS'],
    pageRoute: '/issue-analytics',
    tags: ['analytics', 'pareto', 'root cause', 'shift', 'improvement', 'repeat', 'csv'],
    overview: 'Issue Analytics shows which problems and root causes happen most, on which {{lines}} and {{stations}}, on which shifts and at what times, and how fast they are picked up and fixed.',
    steps: [
      { title: 'Pick the period', description: '<p>Open <strong>Operations &gt; Issue Analytics</strong> and choose the dates, a {{line}}, a {{station}} or a shift.</p>' },
      { title: 'Keep a view', description: '<p>The page opens the way you left it. Tap <strong>Save this view</strong> and name it to come back to the same dates, {{line}} and shift later: it is then under <strong>My views</strong>. <strong>Remove this view</strong> takes the one you are on away. Whoever manages roles can also tap <strong>Open it this way for a role</strong>, so a supervisor starts on their own shift.</p>' },
      { title: 'Have a view sent to you', description: '<p>On one of your saved views, pick <strong>Send it to me every day</strong> or a day of the week, and the hour. At that hour it arrives under <strong>What I was told</strong>, and by email where your plant has email set up, with a link back to the view. From <strong>The plant\'s numbers</strong> the numbers come with it.</p>' },
      { title: 'Start with what happens most', description: '<p>Under <strong>Where issues come from</strong>, the tallest bars are the few problems behind most issues. Switch between <strong>Problem</strong> and <strong>Root cause</strong>.</p>' },
      { title: 'See whether the fixes hold', description: '<p>With <strong>Root cause</strong> picked, <strong>Did it hold?</strong> lists each cause with how many of its fixes had the same problem back on the same {{line}} within the plant\'s days (7 to start with), fixed with the same cause again (a return with another cause is not counted against the fix). A fix made since then could still come back: it is shown as too new to judge, never as one that held. Above the causes is the share that held of all the fixes old enough, counted as on <strong>The plant\'s numbers</strong>. A cause that is fixed often and keeps coming back needs a different fix, not a faster one.</p>' },
      { title: 'Compare shifts and times', description: '<p><strong>Median times by shift</strong> shows where help is slow. <strong>Issues by weekday and hour</strong> shows when problems pile up, and <strong>Issues per week</strong> whether things are getting better.</p>' },
      { title: 'Go to the issues behind a number', description: '<p>Click a bar to see the issues and fixes behind it. <strong>Download CSV</strong> saves them as a file for a spreadsheet.</p>' },
      { title: 'Look at trial runs by themselves', description: '<p>Issues reported during a trial run are not in these numbers. When the period has some, a line under the totals says how many, and <strong>Show them</strong> shows only those. <strong>Back to the everyday numbers</strong> returns.</p>' },
      { title: 'See what only one person can fix', description: '<p>If your role may see it, <strong>Who can fix what</strong> lists each {{line}} and problem fixed 3 times or more in the period, with the people who fixed it. Rows marked <strong>One person</strong> are the ones to cover: open one to read how the fix was done. It names people, so an administrator gives it to a role with its own permission, to view who can fix what.</p><p>Under it, <strong>Time to fix by trade</strong> adds up the time to fix of the fixes each trade\'s people made or helped with, for each trade of 3 people or more. It is never shown by person.</p>' }
    ],
    additionalContent: '<p>The times come from what people enter in the app (reported, started, fixed), not from the {{lines}}. <strong>Reported again while open</strong> counts the ones someone reported a second time before they were fixed. Whether a fix held is <strong>Did it hold?</strong>, with Root cause picked: the same problem back on the same {{line}} within the plant\'s days, fixed with the same cause again. When work on issues waited, <strong>Time spent waiting</strong> shows how much of the time to fix was waiting, by {{line}}, by problem and by what it waited for; time to fix itself stays the whole time.</p>'
  },
  {
    slug: 'what-a-line-is-making',
    title: 'Say what a {{line}} is making',
    category: 'Operations',
    order: 10,
    permissions: ['VIEW_LINES', 'MANAGE_RUNS'],
    pageRoute: '/dashboard',
    tags: ['run', 'job', 'batch', 'lot', 'work order', 'products', 'making'],
    overview: 'A run says what a {{line}} is making and since when: one of the {{products}}, several at once, or only a number such as a job, a batch or a work order. The board shows it on the card, and every problem reported meanwhile remembers it. A {{line}} needs no run, and nothing waits for one.',
    steps: [
      { title: 'Start a run', description: '<p>Open the {{line}} from the board. At the top of its window, tap <strong>Start a run</strong>. Tick what it makes, type a number, or both, and tap <strong>Start now</strong>. The card on the board now says what the {{line}} is making. If a run was open, it ends at the same moment. Where your plant asks, a run started while the {{line}}\'s first piece waits to be accepted asks why, and the run keeps what you said.</p>' },
      { title: 'Note a new lot', description: '<p>When a new coil, roll or lot of material goes on, tap <strong>Note a lot</strong> and type it. The run keeps each one with its time.</p>' },
      { title: 'Plan what comes next', description: '<p>In the same window, <strong>Plan as next</strong> puts a run in line without starting it. It shows under the one that is open, and <strong>Start it</strong> begins it when its time comes.</p>' },
      { title: 'End it', description: '<p><strong>End</strong> closes the run when the {{line}} stops making it and nothing follows yet. Where your plant schedules changeovers, a changeover to the next run does this for you: it ends the run as it starts, and starts what it says comes next as it is completed.</p>' },
      { title: 'Run a trial', description: '<p>To try something, or to run one of the {{products}} that is still being introduced, tick <strong>This is a trial run</strong> when you start it. The run that was open goes on hold and carries on by itself when you end the trial. Problems reported during a trial run are tagged, and Issue Analytics counts them apart from the everyday numbers. One of the {{products}} that is still being introduced runs only as a trial run until its stage says it is released.</p>' },
      { title: 'Look back, and correct', description: '<p><strong>Past runs</strong> lists what the {{line}} made, newest first. If a run was started with the wrong thing or noted late, correct it there with the pencil: what it makes, its number, when it started and ended. Say why: what it said before is kept. The pencil beside the run that is open corrects that one. A problem shows what the {{line}} was making when it was reported. That is a fact about the moment, never the cause.</p>' }
    ]
  },
  {
    slug: 'changeovers',
    tour: 20,
    title: 'Schedule and run a changeover',
    category: 'Operations',
    order: 6,
    module: 'changeovers',
    permissions: ['MANAGE_SMED', 'EXECUTE_SMED'],
    pageRoute: '/smed',
    tags: ['changeover', 'smed', 'checklist', 'tooling', 'schedule'],
    overview: 'A changeover gets a {{line}} ready for what comes next: another {{tooling}}, or a wash-down or a coil change inside a run. Running it from a checklist keeps it the same every time, and the times show whether changeovers are getting faster.',
    steps: [
      { title: 'Schedule it', description: '<p>Open <strong>Operations &gt; Changeover Status</strong> and tap <strong>Schedule Changeover</strong>. Pick its kind under <strong>Kind of changeover</strong>, the {{line}}, the {{tooling}} to change to and the start time. What is in the {{line}} now is shown for you. A kind that happens inside a run, such as a wash-down, names no {{tooling}}: leave that empty. The kind brings its target time, which you can change for this one.</p>' },
      { title: 'Start it', description: '<p>On the day, find it under <strong>Operations &gt; Upcoming Changeovers</strong> and tap <strong>Start</strong>. Where the plant has a checklist for a changeover, starting it brings the checklist: tap <strong>Tasks</strong>. A plant with no changeover checklist goes straight to <strong>Complete</strong>.</p>' },
      { title: 'Work through the checklist', description: '<p>Answer each step as it is done. A step that comes after another waits until that one is answered, and says which. Where a step shows the minutes it is expected to take, tap <strong>Start this step</strong> first and the time it took is kept beside it. <strong>Keep the answers</strong> saves what you have, so someone else can carry on; <strong>Finish</strong> closes the checklist.</p>' },
      { title: 'Finish it', description: '<p>When the checklist is finished, tap <strong>Complete</strong>. The {{line}} now shows its new {{tooling}}. A changeover is not completed while its checklist is open.</p>' },
      { title: 'Say what comes after it', description: '<p>On a changeover to the next run, the form asks what the {{line}} makes after it: tick one of the {{products}}, type a number, or both, as when starting a run. When the changeover starts, the run that was open ends. When it is completed, what you said starts by itself and the board shows it. Leave it empty and nothing starts. A changeover inside a run, such as a wash-down, leaves the run open.</p>' },
      { title: 'Give one up', description: '<p>A changeover that was started and will not be finished: on its card under <strong>Operations &gt; Upcoming Changeovers</strong>, tap <strong>Abandon</strong> and say why. Nothing changes on the {{line}}: what was in it stays in it, the run it had ended carries on, and the changeover is kept with its reason. One that has not started is cancelled instead.</p>' },
      { title: 'Name your kinds', description: '<p>Under the scheduling form, <strong>Kinds of changeover</strong> is your plant\'s own list: a die change, a wash-down, a coil change. Each is to the next run or inside a run, and can have a target time in minutes. A changeover keeps the name of its kind as it was, so a kind can be renamed or removed later.</p>' },
      { title: 'Watch the times', description: '<p><strong>Changeover Times</strong>, on the same page, shows the median time for each kind of change, week by week.</p>' }
    ]
  },
  {
    slug: 'changeover-checklists',
    title: 'Build the changeover checklist',
    category: 'Operations',
    order: 7,
    module: 'changeovers',
    permissions: ['MANAGE_CHECKS'],
    pageRoute: '/changeovers/templates',
    tags: ['changeover', 'checklist', 'steps', 'tasks', 'smed'],
    overview: 'A changeover checklist is the list of steps a changeover is worked from, in what order and how long each should take. Write it once and improve it as the team finds faster ways.',
    steps: [
      { title: 'Write a checklist', description: '<p>Open <strong>Setup &gt; Changeover Checklists</strong>, the tab <strong>The checks</strong>, and tap <strong>New check</strong>. Give it a name. Under <strong>Where it is done</strong>, pick a {{line}} for a checklist of its own, or leave it for every {{line}}.</p>' },
      { title: 'Add the steps', description: '<p>Add a question for each step: done or not (pass or fail), a reading, a photo. Give a step the minutes it should take, and a heading to group the steps by who does them or by phase.</p>' },
      { title: 'Set what waits for what', description: '<p>Under <strong>Comes after</strong>, tick the steps that must be done before this one. People can work in parallel on everything else.</p>' },
      { title: 'Say which changeovers ask for it', description: '<p>Under <strong>How often it is due</strong>, <strong>When a changeover starts</strong> gives every changeover that starts its own copy. Where your plant has several kinds of changeover, pick one under <strong>For which kind of changeover</strong> to keep a wash-down\'s checklist apart from a die change\'s.</p>' },
      { title: 'Save it', description: '<p>Tap <strong>Save the check</strong>. A change to a changeover checklist is signed with your password, unless your plant\'s rules say it is not. A changeover already started keeps the checklist it was given.</p>' }
    ]
  },
  {
    slug: 'wall-display',
    title: 'Put the board on a wall screen',
    category: 'Operations',
    order: 8,
    permissions: ['VIEW_DASHBOARD'],
    pageRoute: '/dashboard?display=wall',
    tags: ['wall', 'display', 'tv', 'andon', 'kiosk', 'screen'],
    overview: 'The wall display is the board made to be read from across the floor: only the lines with a problem on them (waiting, being fixed or waiting for parts), in large type, updating by itself.',
    steps: [
      { title: 'Open it', description: '<p>On the computer connected to the screen, sign in and open <strong>Operations &gt; Wall display</strong>. Put the browser in full screen.</p>' },
      { title: 'Use an account made for it', description: '<p>Ask an administrator for an account marked <strong>Display / Kiosk Account</strong>. It is not signed out when idle, so the screen stays on through the shift. Give it a role that can only view the board.</p>' },
      { title: 'Turn the sound on', description: '<p>Tap the switch at the foot of the screen, which says <strong>Sound: off. Tap to hear a new urgent call</strong>. From then on a new urgent call makes a short sound. The browser asks for one tap after each reload: the switch then says <strong>Sound: tap to turn it back on</strong>.</p>' },
      { title: 'Show one area only', description: '<p>A wall display can show the lines of one area. An administrator picks the area under <strong>Opens on</strong> as the display\'s link is made (next step).</p>' },
      { title: 'Have it come back by itself after a power cut', description: '<p>An administrator opens <strong>Setup &gt; Plant Settings</strong> and, under <strong>Wall display links</strong>, taps <strong>Make a link</strong>, picks the display account and taps <strong>Make the link</strong>. Set that link as the start page of the screen\'s browser. The display then signs itself in with no keyboard each time the browser starts. A display signed in this way only reads. <strong>Take it back</strong> stops a link.</p>' }
    ]
  },
  {
    slug: 'setup-sheets',
    title: 'See and change the settings of a {{line}}',
    category: 'Operations',
    order: 9,
    module: 'parameters',
    permissions: ['VIEW_PARAMETERS', 'EDIT_PARAMETERS', 'MANAGE_PARAMETERS'],
    pageRoute: '/dashboard',
    tags: ['setup sheet', 'parameters', 'settings', 'values', 'recipe'],
    overview: 'A {{setupSheet}} holds the standard values a {{line}} should run at: temperatures, speeds, pressures and whatever else your plant lists. A value changed at the {{line}} is kept beside the standard until it is set back or made the standard. Every change is recorded with who made it and why.',
    steps: [
      { title: 'Open them', description: '<p>On the board, tap <strong>{{Line}} settings</strong> on the card of the {{line}}. The window says what the sheet is for (the {{tooling}} in the {{line}} and the {{product}} it is making, where your plant keeps sheets that way) and lists each setting with its limits and what is set now.</p>' },
      { title: 'Change a value at the {{line}}', description: '<p>If your role allows it, tap <strong>Change at the {{line}}</strong> on a setting, type the value and say <strong>Why</strong>. The standard stays as it is: the window shows what is set now, the standard, who changed it and why. A change made during a run ends with that run. <strong>Set back to the standard</strong> undoes it.</p>' },
      { title: 'Keep the standard', description: '<p>The people who keep the standard can tap <strong>Make it the standard</strong> on a value that was changed at the {{line}}, or <strong>Change the standard</strong> to change several values with one reason. <strong>Copy values from another sheet</strong> brings in the values of another sheet of the same kind of {{line}}.</p>' },
      { title: 'See what changed', description: '<p><strong>History</strong> lists every change to the sheet. Each one also shows on the timeline of the {{line}}, so a problem can be set against the settings of that day.</p>' }
    ]
  },
  {
    slug: 'launches',
    title: 'Launch a new product, tool or change',
    category: 'Operations',
    order: 60,
    module: 'launches',
    permissions: ['VIEW_LAUNCHES', 'MANAGE_LAUNCHES', 'SIGN_LAUNCH_STAGES'],
    pageRoute: '/launches',
    tags: ['launch', 'new product', 'new tool', 'engineering change', 'trial run', 'release', 'sign off', 'stage'],
    overview: 'A launch brings in a new product, a new tool or a change, stage by stage. What it covers is being introduced from the start, so it runs only as trial runs, and is released with the launch.',
    steps: [
      { title: 'Open one', description: '<p>Open <strong>Manage &gt; Launches</strong> and tap <strong>Open a launch</strong>: its kind, what is launched, the products, tooling and lines it covers, and your day and the customer\'s. Its kind gives its stages and who signs them.</p>' },
      { title: 'Get each stage ready', description: '<p>Each stage lists what is to be ready. Tick each line as it is, or add one. A line that points at a document, a check or a training shows how that record stands.</p>' },
      { title: 'Sign the stage', description: '<p>On the stage it is at, pick the function you sign for under <strong>Sign for</strong>, add any open points (each becomes an action with an owner), and tap <strong>Sign this stage</strong>. When every function has signed, the next stage is current; the last releases the launch and what it covers.</p>' },
      { title: 'Move a day, or put it on hold', description: '<p>Tap <strong>Move it</strong> beside a day and say why: the first day is kept, and each move is listed. <strong>Put on hold</strong> and <strong>Cancel it</strong> ask why. <strong>Run this stage again</strong> starts a stage\'s signatures over and keeps what they were.</p>' },
      { title: 'Keep what the trial runs taught', description: '<p>The trial runs of its products and lines are listed on the launch. Say what each taught, and keep everyone\'s comments in one place. <strong>Print the launch</strong> prints it as one page.</p>' },
      { title: 'Set the kinds of launch', description: '<p>Whoever manages launches opens <strong>Kinds</strong> on the Launches page: each kind\'s stages in order, what each is to have ready, and who signs them. A launch takes its kind\'s stages when it is opened. Kinds and functions are added and renamed in Plant Settings, Lists.</p>' }
    ]
  }
];

