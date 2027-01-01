// server/simulator/packs/automotive.js
// Plant pack: StaySolved Auto Parts, a tier-2 supplier stamping and welding seat parts for car
// makers: a transfer press, two progressive presses and a robot weld cell. Read
// packs/cookie.js first: it explains every field.
//
// Its stories, findable in the app:
//   1. Quick die change on Press 1: die changes drop from about 110 to 40 minutes in
//      week 6 after die carts and quick clamps (Changeover Dashboard).
//   2. Split parts on Press 3 blamed on coil steel for weeks, until someone sees they are
//      always on one corner: a clogged lube nozzle (repeat issues, work notes).
//   3. Bad welds on Weld Cell 4 while the tip dresser's cutter change is skipped
//      (Issue Analytics by week and station; PM).
//   4. A missing weld nut reaches the vision check, which had been set to warn instead of
//      stop: 640 frames on hold, sorted (Quality; the issue's root cause and actions).
//
// Weeks are numbered 0 (oldest) to 12 (the current, partial week). Times are minutes.

const { roles, longTermReasons } = require('./shared');

module.exports = {
  key: 'automotive',
  name: 'StaySolved Auto Parts',
  description: 'A stamping and welding plant making seat parts for car makers: three presses and a robot weld cell.',
  weeks: 13,
  seed: 20261122,
  workingDays: [1, 2, 3, 4, 5],

  // Machines keep the app's own word; tooling and products use the plant's
  terminology: {
    line: { singular: 'Machine', plural: 'Machines' },
    tooling: { singular: 'Tool', plural: 'Tools' },
    product: { singular: 'Part', plural: 'Parts' },
    setupSheet: { singular: 'Setup Sheet', plural: 'Setup Sheets' }
  },

  // Problem solving, kaizen and document control are on, with records (the follow-through
  // the cookie plant shows too)
  modules: { parameters: true, problem_solving: true, kaizen: true, documents: true },

  // ==================== PEOPLE ====================
  roles: roles({
    technician: { description: 'Keeps the presses and robots running' },
    quality_tech: { name: 'Quality Inspector', description: 'Owns holds and sorts' },
    operator: { name: 'Production Operator', description: 'Runs a press or the weld cell' }
  }),

  users: [
    { key: 'admin', name: 'Demo Admin', role: 'admin' },
    { key: 'manager', name: 'Frank Kowalski', role: 'plant_manager' },
    { key: 'sup1', name: 'Angela Torres', role: 'supervisor', shift: 'first' },
    { key: 'sup2', name: 'Derek Lund', role: 'supervisor', shift: 'second' },
    { key: 'sup3', name: 'Ming Zhao', role: 'supervisor', shift: 'third' },
    { key: 'tech1', name: 'Pete Novak', role: 'technician', shift: 'first' },
    { key: 'tech2', name: 'Carla Jensen', role: 'technician', shift: 'first' },
    { key: 'tech3', name: 'Ahmed Saleh', role: 'technician', shift: 'second' },
    { key: 'tech4', name: 'Bill Foster', role: 'technician', shift: 'third' },
    { key: 'quality', name: 'Renee Dubois', role: 'quality_tech', shift: 'first' },
    { key: 'op1', name: 'Jose Herrera', role: 'operator', shift: 'first' },
    { key: 'op2', name: 'Kim Larsen', role: 'operator', shift: 'first' },
    { key: 'op3', name: 'Tyler Reed', role: 'operator', shift: 'first' },
    { key: 'op4', name: 'Paula Grant', role: 'operator', shift: 'second' },
    { key: 'op5', name: 'Omar Haddad', role: 'operator', shift: 'second' },
    { key: 'op6', name: 'Lisa Moreau', role: 'operator', shift: 'second' },
    { key: 'op7', name: 'Ray Castillo', role: 'operator', shift: 'third' },
    { key: 'op8', name: 'Jenny Liu', role: 'operator', shift: 'third' }
  ],

  // ==================== EQUIPMENT ====================
  // "dies" are each machine's tools: stamping dies, and the weld cell's fixtures
  lines: [
    {
      key: 'P1', name: 'Press 1',
      description: '800-ton transfer press: seat pans and back frames',
      stations: [
        { key: 'coil', name: 'Coil Line', type: 'production_machine' },
        { key: 'press', name: 'Press', type: 'production_machine' },
        { key: 'transfer', name: 'Transfer', type: 'robot' },
        { key: 'lube', name: 'Die Lube', type: 'production_machine' },
        { key: 'conveyor', name: 'Part Conveyor', type: 'conveyor' }
      ],
      dies: ['Seat Pan Transfer Die', 'Back Frame Transfer Die']
    },
    {
      key: 'P2', name: 'Press 2',
      description: '400-ton progressive press: recliner brackets',
      stations: [
        { key: 'coil', name: 'Coil Line', type: 'production_machine' },
        { key: 'press', name: 'Press', type: 'production_machine' },
        { key: 'lube', name: 'Die Lube', type: 'production_machine' },
        { key: 'conveyor', name: 'Part Conveyor', type: 'conveyor' }
      ],
      dies: ['Bracket Die 101', 'Bracket Die 102']
    },
    {
      key: 'P3', name: 'Press 3',
      description: '250-ton progressive press: seat rails',
      stations: [
        { key: 'coil', name: 'Coil Line', type: 'production_machine' },
        { key: 'press', name: 'Press', type: 'production_machine' },
        { key: 'lube', name: 'Die Lube', type: 'production_machine' },
        { key: 'conveyor', name: 'Part Conveyor', type: 'conveyor' }
      ],
      dies: ['Rail Die 210', 'Rail Die 211']
    },
    {
      key: 'W4', name: 'Weld Cell 4',
      description: 'Two robots spot-weld seat frames from pans, brackets and rails, with weld nuts fed in',
      stations: [
        { key: 'load', name: 'Load Station', type: 'production_machine' },
        { key: 'robot1', name: 'Robot 1', type: 'robot' },
        { key: 'robot2', name: 'Robot 2', type: 'robot' },
        { key: 'dresser', name: 'Tip Dresser', type: 'production_machine' },
        { key: 'vision', name: 'Vision Check', type: 'vision_system' }
      ],
      dies: ['Frame Fixture LH', 'Frame Fixture RH']
    }
  ],

  products: [
    { name: 'Seat Pan', dies: ['Seat Pan Transfer Die'] },
    { name: 'Back Frame', dies: ['Back Frame Transfer Die'] },
    { name: 'Recliner Bracket LH', dies: ['Bracket Die 101'] },
    { name: 'Recliner Bracket RH', dies: ['Bracket Die 102'] },
    { name: 'Seat Rail Upper', dies: ['Rail Die 210'] },
    { name: 'Seat Rail Lower', dies: ['Rail Die 211'] },
    { name: 'Seat Frame LH', dies: ['Frame Fixture LH'] },
    { name: 'Seat Frame RH', dies: ['Frame Fixture RH'] }
  ],

  recipeGroup: { key: 'press_setup', name: 'Press and weld setup' },
  recipeParameters: [
    { key: 'shut_height', name: 'Shut height', type: 'dimension', unit: 'mm', min: 300, max: 900 },
    { key: 'strokes', name: 'Strokes per minute', type: 'number', min: 5, max: 60 },
    { key: 'tonnage', name: 'Tonnage limit', type: 'force', unit: 'ton', min: 50, max: 800 },
    { key: 'feed_length', name: 'Feed length', type: 'dimension', unit: 'mm', min: 50, max: 600 },
    { key: 'weld_time', name: 'Weld time', type: 'time', unit: 'ms', min: 100, max: 600 },
    { key: 'weld_current', name: 'Weld current (kA)', type: 'decimal', min: 6, max: 14 }
  ],
  recipes: {
    'Seat Pan Transfer Die': { shut_height: 812, strokes: 14, tonnage: 720 },
    'Back Frame Transfer Die': { shut_height: 790, strokes: 16, tonnage: 650 },
    'Bracket Die 101': { shut_height: 455, strokes: 35, tonnage: 320, feed_length: 142 },
    'Bracket Die 102': { shut_height: 455, strokes: 35, tonnage: 320, feed_length: 142 },
    'Rail Die 210': { shut_height: 380, strokes: 40, tonnage: 190, feed_length: 410 },
    'Rail Die 211': { shut_height: 382, strokes: 40, tonnage: 185, feed_length: 395 },
    'Frame Fixture LH': { weld_time: 280, weld_current: 9.5 },
    'Frame Fixture RH': { weld_time: 280, weld_current: 9.5 }
  },

  // Die changes every 1 to 3 days. Story 1: Press 1's transfer dies get quick die change
  // carts and clamps in week 6.
  changeovers: {
    everyDays: [1, 3],
    defaultMinutes: 30,
    minutes: {
      'Seat Pan Transfer Die -> Back Frame Transfer Die': { before: 110, after: 40, fromWeek: 6 },
      'Back Frame Transfer Die -> Seat Pan Transfer Die': { before: 105, after: 38, fromWeek: 6 },
      'Bracket Die 101 -> Bracket Die 102': 35,
      'Bracket Die 102 -> Bracket Die 101': 35,
      'Rail Die 210 -> Rail Die 211': 30,
      'Rail Die 211 -> Rail Die 210': 30,
      'Frame Fixture LH -> Frame Fixture RH': 20,
      'Frame Fixture RH -> Frame Fixture LH': 20
    }
  },

  // ==================== HOW THINGS FAIL ====================
  rootCauses: [
    { key: 'feeder_setup', label: 'Feeder not set to the setup sheet' },
    { key: 'coil_steel', label: 'Coil steel out of spec' },
    { key: 'lube_nozzle', label: 'Die lube nozzle clogged' },
    { key: 'worn_punch', label: 'Worn punch (slug pulling)' },
    { key: 'sensor_dirty', label: 'Dirty or misaligned sensor' },
    { key: 'hydraulic', label: 'Hydraulic overload or leak' },
    { key: 'worn_tips', label: 'Weld tips worn' },
    { key: 'dresser_cutter', label: 'Tip dresser cutter worn' },
    { key: 'robot_path', label: 'Robot path or program off' },
    { key: 'clamp_locator', label: 'Fixture clamp or locator worn' },
    { key: 'nut_feeder', label: 'Weld nut feeder double-feeding' },
    { key: 'electrical_fault', label: 'Electrical fault' },
    { key: 'trim_steel_dull', label: 'Trim steel dull' },
    { key: 'broken_pierce_punch', label: 'Broken pierce punch' },
    { key: 'mixed_parts_in_rack', label: 'Left- and right-hand parts mixed in the rack' }
  ],
  actions: [
    { key: 'reset_feeder', label: 'Reset the feeder to the setup sheet' },
    { key: 'cleared_misfeed', label: 'Cleared the misfeed' },
    { key: 'changed_coil', label: 'Changed the coil' },
    { key: 'cleared_lube_nozzle', label: 'Cleared the die lube nozzle' },
    { key: 'sharpened_punch', label: 'Sharpened or replaced the punch' },
    { key: 'cleaned_sensor', label: 'Cleaned and realigned the sensor' },
    { key: 'reset_overload', label: 'Reset the hydraulic overload' },
    { key: 'dressed_tips', label: 'Dressed the weld tips' },
    { key: 'changed_caps', label: 'Changed the weld caps' },
    { key: 'replaced_cutter', label: 'Replaced the tip dresser cutter' },
    { key: 'touched_up_path', label: 'Touched up the robot path' },
    { key: 'adjusted_locator', label: 'Adjusted or replaced the clamp or locator' },
    { key: 'cleared_nut_feeder', label: 'Cleared and adjusted the weld nut feeder' },
    { key: 'vision_to_stop', label: 'Set the vision check back to stop the cell' },
    { key: 'replaced_fuse', label: 'Replaced a fuse or relay' },
    { key: 'added_pm_check', label: 'Added a check to the PM' },
    { key: 'sharpened_trim_steel', label: 'Sharpened the trim steel' },
    { key: 'replaced_pierce_punch', label: 'Replaced the pierce punch' },
    { key: 'purged_rack', label: 'Emptied and relabeled the rack' }
  ],

  problems: [
    { name: 'Coil misfeed', stations: ['coil'], weight: 4, fixMinutes: 20,
      causes: [['feeder_setup', 3, ['reset_feeder', 'cleared_misfeed']], ['sensor_dirty', 1, ['cleaned_sensor']]] },
    { name: 'Split part', stations: ['press'], weight: 2, fixMinutes: 30,
      causes: [['coil_steel', 2, ['changed_coil']], ['worn_punch', 1, ['sharpened_punch']]] },
    { name: 'Slug on die face', stations: ['press'], weight: 2, fixMinutes: 25,
      causes: [['worn_punch', 1, ['sharpened_punch']]] },
    { name: 'Die protection fault', stations: ['press'], weight: 3, fixMinutes: 15,
      causes: [['sensor_dirty', 2, ['cleaned_sensor']], ['feeder_setup', 1, ['reset_feeder']]] },
    { name: 'Hydraulic overload', stations: ['press'], weight: 0.8, fixMinutes: 45,
      causes: [['hydraulic', 1, ['reset_overload']]] },
    { name: 'Part conveyor jam', stations: ['conveyor'], weight: 2, fixMinutes: 15,
      causes: [['sensor_dirty', 1, ['cleaned_sensor']], ['electrical_fault', 1, ['replaced_fuse']]] },
    { name: 'Transfer fault', stations: ['transfer'], weight: 3, fixMinutes: 25,
      causes: [['sensor_dirty', 2, ['cleaned_sensor']], ['robot_path', 1, ['touched_up_path']]] },
    { name: 'Bad weld', stations: ['robot1', 'robot2'], weight: 2.5, fixMinutes: 25,
      causes: [['worn_tips', 3, ['dressed_tips', 'changed_caps']], ['robot_path', 1, ['touched_up_path']]] },
    { name: 'Robot fault', stations: ['robot1', 'robot2'], weight: 2, fixMinutes: 20,
      causes: [['robot_path', 1, ['touched_up_path']], ['electrical_fault', 1, ['replaced_fuse']]] },
    { name: 'Fixture clamp fault', stations: ['load'], weight: 2, fixMinutes: 25,
      causes: [['clamp_locator', 1, ['adjusted_locator']]] },
    { name: 'Weld nut feeder jam', stations: ['load'], weight: 1.5, fixMinutes: 15,
      causes: [['nut_feeder', 1, ['cleared_nut_feeder']]] },
    { name: 'Missing weld nut', stations: ['vision'], weight: 0, quality: true, fixMinutes: 60,
      causes: [['nut_feeder', 1, ['cleared_nut_feeder']]] },
    // Quality problems for the other holds (stories.otherHolds)
    { name: 'Burr over height', stations: ['press'], weight: 0, quality: true, fixMinutes: 45,
      causes: [['trim_steel_dull', 1, ['sharpened_trim_steel']]] },
    { name: 'Missing pierced hole', stations: ['press'], weight: 0, quality: true, fixMinutes: 60,
      causes: [['broken_pierce_punch', 1, ['replaced_pierce_punch']]] },
    { name: 'Wrong bracket welded', stations: ['load'], weight: 0, quality: true, fixMinutes: 25,
      causes: [['mixed_parts_in_rack', 1, ['purged_rack']]] },
    { name: 'Steel under gauge', stations: ['coil'], weight: 0, quality: true, fixMinutes: 40,
      causes: [['coil_steel', 1, ['changed_coil']]] }
  ],

  baseIssuesPerShift: 0.75,

  shiftFactors: {
    first: { respondMinutes: 6, fix: 1.0 },
    second: { respondMinutes: 8, fix: 1.1 },
    third: { respondMinutes: 14, fix: 1.4 }
  },
  nightWaitNote: 'Only one technician on nights for the presses and the weld cell; was on another machine.',

  longTermReasons,

  // ==================== PREVENTIVE MAINTENANCE ====================
  pmAreas: [
    { name: 'Press 1', tasks: [{ key: 'p1_hydraulics', description: 'Check press lubrication and the hydraulic overload', frequency: 'weekly', doneOn: 1 }] },
    {
      name: 'Presses 2 and 3',
      tasks: [
        { key: 'p23_feeders', description: 'Check feeder rolls and coil straighteners', frequency: 'weekly', doneOn: 2 },
        // Added after the split parts (story 2)
        { key: 'p23_lube', description: 'Clean the die lube nozzles and check the spray pattern', frequency: 'weekly', doneOn: 4, fromWeek: 9 }
      ]
    },
    {
      name: 'Weld Cell 4 Tip Dresser',
      tasks: [{ key: 'dresser_cutter', description: 'Change the tip dresser cutter and check the dressed tip face', frequency: 'weekly', doneOn: 3, skipWeeks: [6, 7, 8, 9] }]
    },
    {
      name: 'Weld Cell 4 Robots',
      tasks: [
        { key: 'robot_grease', description: 'Grease the robot axes and inspect the dress packs', frequency: 'monthly', doneOn: 5 },
        // Added after the missing weld nut hold (story 4)
        { key: 'nut_feeder', description: 'Clean the weld nut feeder and test the vision check stops the cell', frequency: 'weekly', doneOn: 5, fromWeek: 11 }
      ]
    },
    { name: 'Coil Line Safety', tasks: [{ key: 'coil_guards', description: 'Check coil line guards, light curtains and E-stops', frequency: 'weekly', doneOn: 1, skipWeeks: [11, 12] }] }
  ],

  // ==================== PLANTED STORIES ====================
    // The checklist each changeover asks for as it starts (a check plan, services/checkService.js):
    // each step with its minutes and the steps it waits for
    changeoverChecklist: {
      name: 'Die change',
      steps: [
        { uid: 'lock', name: 'Lock out the press', minutes: 5 },
        { uid: 'out', name: 'Unclamp the die and move it out', minutes: 15, after: ['lock'] },
        { uid: 'in', name: 'Set the next die and clamp it', minutes: 20, after: ['out'] },
        { uid: 'settings', name: 'Load the die\'s settings', minutes: 5, after: ['in'] },
        { uid: 'first', name: 'Check the first part', minutes: 5, after: ['settings'] }
      ]
    },
  stories: {
    // A product being introduced, with a trial run of it planned next on one line
    introducing: { product: 'Seat Pan, Model Q', line: 'P1', number: 'TRIAL-01' },
    // The notes the shift that just ended handed over (models/ShiftHandover.js): for the
    // plant, for a line and for a trade, written by that shift's supervisor and technician
    handover: {
      plant: 'Press 1 ran slow after the coil change. The transfer fingers were adjusted.',
      line: { line: 'W4', note: 'Weld tips dressed near the end of the shift.' },
      trade: { trade: 'Mechanical', note: 'Spare transfer fingers for Press 1 are on order.' }
    },
    // Actions open on the plant now (services/actionService.js), laid over the history.
    // due: days from today (negative is late); line: the line it hangs on, or none
    actions: [
      { what: 'Order a spare transfer finger set for Press 1', owner: 'tech1', line: 'P1', due: 3 },
      { what: 'Retrain third shift on the coil loading steps', owner: 'sup3', line: 'P1', due: -3 },
      { what: 'Put the weld tip dressing interval on the cell board', owner: 'sup1', line: 'W4', due: 5 },
      { what: 'Mark the die lube level on Press 3', owner: 'tech2', line: 'P3', doneDaysAgo: 6 }
    ],
    // Story 2: split parts on Press 3 blamed on the steel until week 8
    repeatProblem: {
      line: 'P3', station: 'press', problem: 'Split part', everyDays: 3, untilWeek: 8,
      fixMinutes: 25, finalFixMinutes: 50, againNote: 'Split again a few hits later',
      wrongCause: 'coil_steel', wrongActions: ['changed_coil'], wrongFix: 'Changed the coil',
      rightCause: 'lube_nozzle', rightActions: ['cleared_lube_nozzle', 'added_pm_check'], rightFix: 'Cleared the die lube nozzle',
      finalNote: 'The splits are always on the same corner, whatever the coil. The lube nozzle over that corner is clogged with dried lube.'
    },
    // Story 3: bad welds on Weld Cell 4 while the tip dresser cutter change is skipped (weeks 6-9)
    pmBreakdowns: {
      line: 'W4', station: 'robot1', perWeek: { 7: 4, 8: 6, 9: 8 },
      problems: [['Bad weld', 'dresser_cutter', ['replaced_cutter', 'changed_caps']]]
    },
    // Story 4: a missing weld nut on Weld Cell 4, Thursday of week 10
    qualityHold: {
      line: 'W4', week: 10, weekday: 4, hour: 10, station: 'vision', problem: 'Missing weld nut',
      product: 'Seat Frame LH', rootCause: 'nut_feeder', actions: ['cleared_nut_feeder', 'vision_to_stop', 'added_pm_check'],
      respondMinutes: 6, fixMinutes: 70,
      cleanPoint: 'Last frame checked with all four nuts at 7:30 AM',
      holdTag: 'QH-1042', holdLocation: 'Red tag area by shipping dock 3', holdQuantity: 640,
      disposition: 'sort_inspect', dispositionNotes: 'Sorted all 640 frames with a go/no-go gauge: 37 were missing a nut and were reworked; the rest were released.',
      notes: 'The vision check flagged a seat frame with a missing weld nut but did not stop the cell: it had been set to warn after a false alarm last month. The nut feeder had been double-feeding and jamming since about 7:30.'
    },
    // Smaller quality holds, so Quality Trends shows a trend and every kind of disposition.
    // Weeks 1 to 6, away from what Merlin's recorded answers, the landing page and the
    // tour cover (bad welds and Robot 1 on Weld Cell 4, split parts on
    // Press 3, the missing weld nut hold, weeks 8 to 11). The quality tech works days, so dispositionHours land each
    // sign-off on a morning
    otherHolds: [
      {
        line: 'P2', week: 1, weekday: 3, hour: 10, station: 'press', problem: 'Burr over height',
        rootCause: 'trim_steel_dull', actions: ['sharpened_trim_steel'], respondMinutes: 5, fixMinutes: 45,
        notes: 'Burrs over 0.2 mm on the bracket edges. The trim steel in the die was dull.',
        cleanPoint: 'Last good burr check at 9:00 AM',
        holdTag: 'QH-0988', holdLocation: 'Red tag area, press aisle', holdQuantity: 3000,
        disposition: 'rework', dispositionHours: 22,
        dispositionNotes: 'Second shift deburred all 3,000 brackets; a sample of 50 measured under 0.1 mm.'
      },
      {
        line: 'P1', week: 2, weekday: 2, hour: 14, station: 'press', problem: 'Missing pierced hole',
        rootCause: 'broken_pierce_punch', actions: ['replaced_pierce_punch'], respondMinutes: 4, fixMinutes: 60,
        notes: 'Parts missing one pierced hole. A pierce punch had broken, and die protection does not cover that station.',
        cleanPoint: 'Last good part at the 1:30 PM check',
        holdTag: 'QH-0995', holdLocation: 'Red tag area, press aisle', holdQuantity: 450,
        dispositions: [['released', 410], ['scrap', 40]], dispositionHours: 19,
        dispositionNotes: 'Sorted with a go/no-go pin: 410 parts released, 40 missing the hole scrapped.'
      },
      {
        line: 'W4', week: 4, weekday: 4, hour: 11, station: 'load', problem: 'Wrong bracket welded',
        rootCause: 'mixed_parts_in_rack', actions: ['purged_rack'], respondMinutes: 4, fixMinutes: 25,
        notes: 'A right-hand bracket was welded into a left-hand frame. The rack at the load station held both hands.',
        cleanPoint: 'The frame before it passed the check fixture',
        notOnHold: 'The check fixture at unload caught the first wrong frame. Three frames were pulled and scrapped; nothing left the cell.'
      },
      {
        line: 'P2', week: 6, weekday: 3, hour: 9, station: 'coil', problem: 'Steel under gauge',
        rootCause: 'coil_steel', actions: ['changed_coil'], respondMinutes: 5, fixMinutes: 40,
        notes: 'The first-hit check measured the new coil at 1.42 mm against 1.50 ± 0.05 mm. The mill certificate showed the right gauge.',
        cleanPoint: 'Coil change at 8:40 AM; brackets before it came from the previous coil',
        holdTag: 'QH-1013', holdLocation: 'Red tag area, press aisle', holdQuantity: 800,
        disposition: 'released', dispositionHours: 47,
        dispositionNotes: 'The lab tested 30 brackets for strength and fit: all within the drawing. Released, and the coil went back to the mill.'
      }
    ],
    // What the plant did beyond the fixes, laid over the history (none is an issue, so no
    // count moves): a record for the split parts and for the missing weld nut, the die
    // carts behind story 1 as a kaizen, and the standard work for both changes
    problemSolving: [
      {
        kind: 'eight_d', title: 'Split parts on Press 3 keep coming back', story: 'repeat', openedDaysBefore: 8,
        problem: 'Split part', line: 'P3', owner: 'sup1', team: ['tech2', 'op4', 'quality'], confirmedBy: 'manager',
        causeSays: 'Why do the parts split? The metal tears at one corner of the draw. Why that corner? It gets no lube: the nozzle over it is clogged with dried lube. Why was it missed? Each split was put down to the coil, and the coil was changed.',
        changedOther: 'Lube nozzle cleared; each nozzle\'s spray checked at every die change, and the lube system on the weekly PM',
        closeNote: 'No split part on Press 3 since the nozzle was cleared.'
      },
      {
        kind: 'five_whys', title: 'A seat frame without a weld nut got past the vision check',
        problem: 'Missing weld nut', cause: 'nut_feeder', lines: ['W4'], callDays: 30,
        owner: 'quality', team: ['tech1', 'sup1'], daysAgo: 13, steps: { contain: 0, cause: 2 },
        containment: 'All 640 frames since the last good check held and sorted; the vision check set back to stop.',
        causeSays: 'Why did a frame leave without a nut? The vision check saw it but only warned. Why? It had been set to warn after a false alarm last month, and nobody set it back. Why could that happen? Any technician could change it, and nothing recorded it.',
        changedOther: 'The vision check stays on stop; changing it needs quality to agree, and is written in the cell\'s log',
        actions: [
          { what: 'Check every vision station for a check left on warn', owner: 'tech1', due: 2 },
          { what: 'Find why the nut feeder double-feeds and jams', owner: 'tech3', due: 9 }
        ]
      }
    ],
    kaizens: [
      { title: 'Die carts and quick clamps for Press 1', by: 'tech1', area: 'productivity', priority: 'high', weeksAgo: 7, status: 'completed',
        description: 'Die changes on Press 1 wait on the forklift and on hand-tightened clamps. Two die carts at the press and hydraulic quick clamps.',
        outcome: 'Die changes on Press 1 from about 110 minutes to about 40.', saved: { what: 'About 70 minutes on each die change on Press 1', amount: 70, unit: 'minutes a die change' }, votes: ['manager', 'sup1', 'tech2', 'op1'] },
      { title: 'Quick clamps on Press 2', by: 'sup1', area: 'productivity', weeksAgo: 2, status: 'in_progress', owner: 'tech3', due: 14,
        description: 'The same quick clamps as Press 1, so Press 2\'s die changes come down too.',
        outcome: 'Press 2 die changes under an hour.', votes: ['tech1', 'sup2'] },
      { title: 'A spare tip dresser cutter at the weld cell', by: 'tech4', area: 'cost', weeksAgo: 1, status: 'approved',
        description: 'A worn cutter waits on stores at night. One sealed spare at the cell, logged when used.',
        outcome: 'A cutter change in minutes on any shift.', votes: ['tech1', 'sup3'] },
      { title: 'Paint where each lube nozzle points on the dies', by: 'op5', area: 'quality', weeksAgo: 0, status: 'pending',
        description: 'A painted mark on each die shows where its nozzle must spray, so a blocked or moved nozzle is seen at the die change.',
        outcome: 'No dry corner on a draw.', votes: ['op4'] }
    ],
    documents: [
      { title: 'Die change standard work', category: 'sop', fromChecklist: true, versions: 2, mustRead: ['technician', 'supervisor'], readBy: ['tech1', 'tech2', 'tech3', 'sup1', 'sup2'], reviewInDays: 150,
        description: 'The steps of a die change on any press, in order, with their minutes.',
        overview: 'Follow these steps at every die change. The changeover\'s checklist asks for each of them.' },
      { title: 'Tip dressing and cutter change, Weld Cell 4', category: 'maintenance', lines: ['W4'], mustRead: ['technician'], readBy: ['tech1', 'tech4'], reviewInDays: 30,
        description: 'Dressing the weld tips and changing the dresser\'s cutter.',
        overview: 'A worn cutter dresses the tips badly, and bad welds follow. Change it on its PM, never later.',
        steps: [
          ['Lock out the robot', 'Stop the cell at the end of a cycle and lock out robot 1.'],
          ['Check the cutter', 'Look at the cutter blades. Chipped or rounded: change it.'],
          ['Change the cutter', 'Fit the new cutter and torque its screw. Log it on the PM check.'],
          ['Dress and check', 'Run a dress cycle and check the tip face with the gauge before the first weld.']
        ] }
    ],
    liveIssues: [
      { line: 'P2', station: 'coil', problem: 'Coil misfeed', minutesAgo: 8, state: 'open' },
      { line: 'W4', station: 'robot2', problem: 'Robot fault', minutesAgo: 25, state: 'open' },
      { line: 'P1', station: 'transfer', problem: 'Transfer fault', minutesAgo: 40, state: 'in_progress', waitingForParts: 'Gripper finger' }
    ],
    // The next three are laid over the finished history ("States laid over the history"
    // in engine.js): they change no time, cause or count. Kept away from what Merlin's
    // recorded answers cover (bad welds, split parts and the missing weld nut hold).
    // Waits for parts inside a fix: every second conveyor fuse and every third punch
    partsWaits: [
      { problem: 'Part conveyor jam', cause: 'electrical_fault', part: 'Conveyor motor fuse', every: 2 },
      { problem: 'Slug on die face', cause: 'worn_punch', part: 'Spare punch', every: 3 }
    ],
    // Temporary fixes: two still in place, one made permanent four working days later
    temporaryFixes: [
      { line: 'P2', problem: 'Die protection fault', cause: 'sensor_dirty', daysAgo: 16,
        needs: 'A new sensor bracket. The bent one is held with a cable tie.',
        comment: 'The die protection sensor was knocked out of line and its bracket is bent. Realigned it and tied the bracket.' },
      { line: 'W4', problem: 'Fixture clamp fault', cause: 'clamp_locator', daysAgo: 2,
        needs: 'A new locator pin. The worn one is shimmed.',
        comment: 'The locator pin is worn, so the part sits loose in the clamp. Shimmed it until the new pin comes.' },
      { line: 'P1', problem: 'Transfer fault', cause: 'sensor_dirty', daysAgo: 26, madePermanentAfterDays: 4,
        needs: 'A new part-present sensor. The lens is scratched.',
        comment: 'The part-present sensor lens is scratched. Cleaned it and moved the sensor closer so it reads.' }
    ],
    // A fix recorded wrong and corrected the next working day; the first version stays under it
    correctedFixes: [
      { line: 'P2', problem: 'Coil misfeed', cause: 'feeder_setup', daysAgo: 4,
        wasCause: 'sensor_dirty', wasActions: ['cleaned_sensor'],
        reason: 'The sensor was clean. The feed length was set 2 mm short after the die change.' }
    ]
  },

  // ==================== MERLIN ====================
  merlinQuestions: [
    'What fixed bad welds on Weld Cell 4 before?',
    'How did last week compare with the week before?',
    'Which machine and station had the most problems in the last 4 full weeks?',
    'Split parts kept coming back on Press 3. What did the technicians find in the end?',
    'Tell me about the missing weld nut hold. What happened and what was done?',
    'How have die change times on Press 1 changed over the last 3 months?'
  ],

  knowledge: [
    {
      key: 'plant_operations',
      title: 'Plant Operations Overview',
      category: 'operations',
      content: `StaySolved Auto Parts stamps and welds steel seat parts for car makers. Press 1 is an 800-ton transfer press making seat pans and back frames. Presses 2 and 3 are progressive presses fed from coils: Press 2 makes recliner brackets, Press 3 makes seat rails. Weld Cell 4 has two robots that spot-weld seat frames from the stamped parts, with weld nuts fed in at the load station; a vision check confirms every nut is there.

Each press runs its tools (dies) in turn; die changes follow the setup sheet for shut height, strokes per minute, tonnage limit and feed length. Parts on hold get a red tag and go to the red tag area by shipping dock 3; nothing on hold ships to the customer.

The plant runs Monday to Friday on three shifts. Nights have one maintenance technician for all four machines.`
    },
    {
      key: 'org_structure',
      title: 'Organizational Structure',
      category: 'organization',
      content: `Plant manager: Frank Kowalski. Shift supervisors: Angela Torres (first), Derek Lund (second), Ming Zhao (third). Maintenance technicians: Pete Novak and Carla Jensen (first), Ahmed Saleh (second), Bill Foster (third). Quality inspector: Renee Dubois (first), who owns holds and sorts. Operators report problems on the machine's tablet; technicians respond and resolve with a root cause.`
    }
  ]
};
