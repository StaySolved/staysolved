// server/seeds/help/qualityMaintenance.js
// Built-in Help: quality holds, preventive maintenance, troubleshooting guides and PLC
// signals. Format and rules: seeds/help/index.js.

module.exports = [
  {
    slug: 'quality-holds',
    title: 'Put product on hold',
    category: 'Quality',
    order: 1,
    module: 'quality',
    permissions: ['QUALITY_HOLD_RESPONSIBLE'],
    pageRoute: '/dashboard',
    tags: ['quality', 'hold', 'tag', 'suspect', 'clean point', 'containment'],
    overview: 'When a problem may have made bad product, the app asks what was held, so quality knows what to look at and nothing suspect ships by accident.',
    steps: [
      { title: 'Report the problem as usual', description: '<p>Report it on the {{line}} from the board. A problem your plant marked as a quality problem opens the hold questions for the people whose role looks after holds.</p>' },
      { title: 'Say whether product is on hold', description: '<p>Answer <strong>Is the product on hold?</strong>. If it is not, say why. If you do not know yet, <strong>Skip for Now</strong> leaves it for quality to follow up.</p>' },
      { title: 'Say what is held and where', description: '<p>Pick the affected {{products}}. Give the <strong>Clean Point</strong> (the last product known to be good), the <strong>Hold Tag Number</strong>, <strong>How much is on hold (optional)</strong> and what it is <strong>Counted in</strong>, and <strong>Where the product is</strong> with its lot. Product in several places: tap <strong>Add another place</strong> for each, with how much is there. Then tap <strong>Save Quality Hold Info</strong>. Whether the clean point and the tag are asked, and needed, is your plant\'s choice under Plant Settings, Forms, Hold form.</p>' },
      { title: 'See it on the line, and print the record', description: '<p>Until its product is dispositioned, and checked again where it was sorted or reworked, the hold shows on its {{line}}\'s card on the board: what is on hold, since the clean point, and to keep it aside. On the Quality Overview, <strong>Open the record</strong> shows the whole hold on one page, with <strong>Print the record</strong>.</p>' },
      { title: 'Hold product that no problem was reported for', description: '<p>Stock, a supplier\'s material or a customer complaint needs no report on a {{line}}. Open <strong>Operations &gt; Quality Overview</strong> and tap <strong>Place a hold</strong>. Say what is on hold and why, where it came from, how much and where the product is (one place or several, each with its lot), then tap <strong>Place the hold</strong>. It waits under <strong>Pending Disposition</strong> like any other.</p>' }
    ],
    additionalContent: '<p>Fixing the {{line}} and deciding about the product are two separate steps: the hold stays open until quality records what happened to the product.</p>'
  },
  {
    slug: 'quality-disposition',
    tour: 21,
    title: 'Decide what happens to held product',
    category: 'Quality',
    order: 2,
    module: 'quality',
    permissions: ['VIEW_QUALITY_DASHBOARD'],
    pageRoute: '/quality',
    tags: ['quality', 'disposition', 'scrap', 'rework', 'release', 'hold', 'trends'],
    overview: 'Quality Overview lists every quality problem by what it still needs, and records what was done with the product: scrapped, reworked, sorted, released or returned.',
    steps: [
      { title: 'Open it', description: '<p>Open <strong>Operations &gt; Quality Overview</strong>. <strong>Needs Follow-up</strong> holds problems with no hold information yet. <strong>Pending Disposition</strong> holds product waiting for a decision. While the floor has called for quality, "Called for quality" at the top lists each call that waits, with its {{line}}, who sent it and how long ago; tap one to open its {{line}} on the board.</p>' },
      { title: 'Complete the hold information', description: '<p>On a card under <strong>Needs Follow-up</strong>, tap <strong>Complete</strong> and fill in what is held, the tag and the location.</p>' },
      { title: 'Record the disposition', description: '<p>On a card under <strong>Pending Disposition</strong>, tap <strong>Disposition</strong>. For each of the {{products}}, pick what was done and the quantity. Add another line when one lot was split, for example part scrapped and part reworked. Where the hold says how much is on hold, the form says how much is left, and the dispositions add up to all of it. What you pick from is your plant\'s own list: it is kept under Plant Settings, Lists.</p>' },
      { title: 'Check sorted or reworked product again', description: '<p>Product sorted or reworked is not released yet: it waits under "To check again" on the Quality Overview. Once it is checked, say how much was <strong>Good</strong> (it is released) and how much was <strong>Still bad</strong>, with <strong>What happens to it</strong>. The two add up to what was sorted or reworked.</p>' },
      { title: 'Release under a concession', description: '<p>A disposition that is a concession asks for <strong>The concession\'s limit</strong> (what is allowed, for whom, how much) and, where it ends, the day. Both stay with the hold.</p>' },
      { title: 'Close or keep the issue', description: '<p>If the problem itself is not resolved yet, choose <strong>Keep issue open</strong> or <strong>Close issue now</strong>. Then tap <strong>Complete Disposition</strong>.</p>' },
      { title: 'Watch the trends', description: '<p><strong>Operations &gt; Quality Trends</strong> shows quality problems over time, by {{line}} and by {{tooling}}, how long product stayed on hold and how it was dispositioned.</p>' }
    ]
  },
  {
    slug: 'preventive-maintenance',
    tour: 22,
    title: 'Do preventive maintenance',
    category: 'Maintenance',
    order: 1,
    module: 'pm',
    permissions: ['VIEW_CHECKS'],
    pageRoute: '/pm',
    tags: ['pm', 'preventive maintenance', 'tasks', 'due', 'late', 'photo'],
    overview: 'Preventive maintenance is done as checks: each has its tasks and comes due on its own schedule. PM Overview shows what is due, the ones for your role first.',
    steps: [
      { title: 'See what is due', description: '<p>Open <strong>Operations &gt; PM Overview</strong>. <strong>To do</strong> lists the PM checks, the ones that are due first, each with the day, week or month it is due in.</p>' },
      { title: 'Start one', description: '<p>Tap <strong>Start</strong>. The check says what to bring, and each task shows its instructions under it.</p>' },
      { title: 'Do the tasks', description: '<p>Answer each task as you finish it. Where a task asks for a photo, take or pick one. <strong>Keep the answers</strong> saves what you have, so someone else can carry it on.</p>' },
      { title: 'Finish', description: '<p>Tap <strong>Finish</strong>. The check is no longer due for that period, and it shows under <strong>Done</strong> with your name. One finished after its period asks why it is late.</p>' }
    ]
  },
  {
    slug: 'pm-areas',
    title: 'Plan preventive maintenance',
    category: 'Maintenance',
    order: 2,
    module: 'pm',
    permissions: ['MANAGE_CHECKS'],
    pageRoute: '/pm',
    tags: ['pm', 'tasks', 'frequency', 'schedule', 'on-time', 'trends'],
    overview: 'A PM check is a piece of equipment or a zone with the tasks that keep it running. You decide what is done, how often and by which role; the app works out what is due.',
    steps: [
      { title: 'Write a PM check', description: '<p>Open <strong>Operations &gt; PM Overview</strong>, the tab <strong>The checks</strong>, and tap <strong>New check</strong>. Name it, say where it is done and whose it is: people with that role see it first.</p>' },
      { title: 'Add its tasks', description: '<p>Add a question for each task: done or not (pass or fail), a reading with its limits, a photo as proof. Put the instructions in the task\'s help text, and what to bring (tools, parts) on the check.</p>' },
      { title: 'Say how often', description: '<p>Every shift, day, week or month, every so many of them, or every so many hours. Tasks that are due at different times go on checks of their own: one for the weekly tasks, one for the monthly ones.</p>' },
      { title: 'Follow the results', description: '<p><strong>Operations &gt; PM Trends</strong> shows the share <strong>Done in their period</strong>, the ones done late and not done, week by week and check by check. Each check counts for the periods it was due since it was planned: a period that ended with nothing done is not done, whether or not someone said why, and a check planned today never changes the weeks before.</p>' },
      { title: 'Add what keeps breaking', description: '<p>When a root cause is fixed 3 times or more on one {{line}} in 4 weeks, <strong>Suggested PM tasks</strong> appears on the PM Overview. Pick a PM check, or a new one, and tap <strong>Add a PM task</strong>: the check opens with the task added for you to change and save. <strong>Dismiss</strong> stops it being suggested for that cause and {{line}}. Four weeks after a task was added, its row shows whether the cause came back less.</p>' }
    ],
    additionalContent: '<p>Work already done stays as it was when a task is taken off a check later, or the check is switched off.</p>'
  },
  {
    slug: 'diagnostic-trees',
    title: 'Write troubleshooting guides',
    category: 'Maintenance',
    order: 3,
    module: 'diagnostic_trees',
    permissions: ['VIEW_DIAGNOSTIC_TREES', 'MANAGE_DIAGNOSTIC_TREES'],
    pageRoute: '/diagnostic-trees',
    tags: ['diagnostic', 'troubleshooting', 'tree', 'guide', 'decision'],
    overview: 'A diagnostic tree is a troubleshooting guide written as questions and checks: each answer leads to the next step, until it reaches a root cause. It captures how your best technician thinks through a problem.',
    steps: [
      { title: 'Create a tree', description: '<p>Open <strong>Setup &gt; Diagnostic Trees</strong> and tap <strong>Create new tree</strong>. Name it after the symptom, add the keywords people would use for it and link the {{lines}} it applies to.</p>' },
      { title: 'Add the first question', description: '<p>Add the root node. A node is a question, a check, an action, a piece of information or a root cause.</p>' },
      { title: 'Add the branches', description: '<p>Give a question or a check its options, and point each option at the node that comes next. Keep going until every path ends in a root cause.</p>' },
      { title: 'Read a tree', description: '<p>Anyone who may view the trees picks one in the list on the left to see its steps.</p>' },
      { title: 'Walk a tree on a problem', description: '<p>While you work on a problem, open it in the {{line}} window and tap <strong>Troubleshoot</strong>. The trees that fit it are offered: one made for that problem, one linked to the {{line}}, or one with a keyword in the problem\'s name. Answer each step. What was asked and answered is kept with the problem, and its notes say where the walk ended.</p>' },
      { title: 'Start from what was fixed before', description: '<p>On <strong>Setup &gt; Diagnostic Trees</strong>, pick a problem and tap <strong>Draft from past fixes</strong>. The app drafts a tree from the causes recorded for it, the most frequent first, each with what was done. It takes at least three recorded fixes. Read it, change it, then tap <strong>Mark ready</strong>: a draft is not offered on a problem before that.</p>' }
    ],
    additionalContent: '<p>When {{ai}} is on, it uses a tree whose keywords match what a person asks about.</p>'
  },
  {
    slug: 'plc-monitoring',
    title: 'Show PLC signals on a {{line}}',
    category: 'Maintenance',
    order: 4,
    module: 'plc',
    permissions: ['VIEW_PLC_CONFIG', 'MANAGE_PLC_CONFIG'],
    pageRoute: '/plc-monitoring',
    tags: ['plc', 'opc ua', 'gateway', 'signals', 'monitoring'],
    overview: 'PLC monitoring shows live values from a PLC beside a {{line}}: a door switch, a temperature, a counter. A small gateway program on the plant network reads them over OPC UA and sends them to the app.',
    steps: [
      { title: 'Add a gateway', description: '<p>Open <strong>Setup &gt; PLC Configuration</strong>, go to <strong>Gateways</strong> and tap <strong>Add Gateway</strong>. Give it a name and the OPC UA endpoint of the PLC.</p>' },
      { title: 'Give the gateway program its token', description: '<p>Tap <strong>Generate Token</strong> and copy the <strong>Gateway ID</strong> and the <strong>Auth Token</strong> into the gateway program\'s settings. The token is shown once.</p>' },
      { title: 'Add the signals', description: '<p>Under <strong>Signals</strong>, tap <strong>Add Signal</strong>. Give the OPC UA node ID, a name people will recognise, the data type and the unit. Switch on <strong>Record History</strong> to keep its values.</p>' },
      { title: 'Assign them to {{lines}}', description: '<p>Assign each signal to the {{lines}} it belongs to. People then see it under <strong>PLC Signals</strong> on the card of that {{line}} on the board.</p>' },
      { title: 'Open a call when a signal is out of its limits', description: '<p>In a signal\'s settings, switch on <strong>It has limits</strong> and give the <strong>Low limit</strong> and the <strong>High limit</strong> (for a yes or no signal, the value that is out). Give how many minutes out before a call opens, and what the call is for: one of your problems, or in words. A call opens on the signal\'s first {{line}} once per time it goes out; where a call of that problem is open there already, it is added to.</p>' }
    ],
    additionalContent: '<p>A gateway set to inactive stays in the list, and its program is refused until it is made active again. Installing the gateway program is described in the <code>gateway-service</code> folder of the code.</p>'
  },
  {
    slug: 'purchase-requests',
    title: 'Ask for parts or a service, and buy them',
    category: 'Maintenance',
    order: 20,
    module: 'purchasing',
    permissions: ['CREATE_PURCHASE_REQUEST', 'APPROVE_PURCHASE_REQUESTS', 'MANAGE_PURCHASE_REQUESTS'],
    pageRoute: '/purchase-requests',
    tags: ['purchase', 'buy', 'order', 'parts', 'spares', 'service', 'repair', 'approve', 'vendor'],
    overview: 'A purchase request says what is needed and why, so whoever buys can order it and whoever waits knows where it stands. It can be several things to buy or a service, with a price where it is known.',
    steps: [
      { title: 'Ask for it on a wait', description: '<p>While an issue waits for parts, tap <strong>Ask for it</strong> on the wait. What the wait said is the first item; add the rest, how many, and a price each if you know it. The wait then says where the request stands, and once it is ordered the {{line}}\'s card says when it is due.</p>' },
      { title: 'Ask for something on its own', description: '<p>Open <strong>Operations &gt; Purchase Requests</strong> and tap <strong>Ask for something</strong>: things to buy, or <strong>A service</strong> such as a rewind or a contractor\'s visit, with the day it is due back. Say why, and how soon.</p>' },
      { title: 'Bought already for a stopped line', description: '<p>When the {{line}} is stopped and the part was bought to get it running, tick <strong>Bought already for a stopped line: approve it afterwards</strong>. It is said at once and approved afterwards.</p>' },
      { title: 'Approve or refuse', description: '<p>Where your plant asks for approval (Plant Settings, Rules), a request waits under <strong>To approve</strong>. Tap <strong>Approve</strong>, or <strong>Refuse</strong> and say why: the person who asked is told, and a wait it was asked on stays open. Nobody approves their own.</p>' },
      { title: 'Order it, and say it has arrived', description: '<p>Whoever buys sees <strong>To order</strong>. Tap <strong>Order it</strong> and give the vendor, the order number and the day it is due. When it comes, tap <strong>It has arrived</strong> and say where it was put: the person who asked is told, and it shows on the {{line}}\'s timeline.</p>' },
      { title: 'Call it off', description: '<p>Before it is ordered, the person who asked or whoever buys can tap <strong>Call it off</strong>.</p>' }
    ],
    additionalContent: '<p>The units and how soon are your plant\'s own lists (Plant Settings, Lists). The app keeps no stock and is not joined to an accounting system: the order number is typed by whoever orders.</p>'
  }
];
