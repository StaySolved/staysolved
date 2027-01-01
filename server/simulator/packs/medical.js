// server/simulator/packs/medical.js
// Plant pack: StaySolved Medical, a clean-room plant making IV extension sets and urinary
// catheters: tubing extrusion, two assembly cells, sealed pouches that go out for
// sterilization. Read packs/cookie.js first: it explains every field.
//
// Its stories, findable in the app:
//   1. A UV lamp check skipped for five weeks: weak bonds pile up on IV Cell 2 until the
//      lamps are measured and replaced (Issue Analytics by week and station; PM).
//   2. A sealer thermocouple drifts: seal strength failures put 2,400 catheters on hold,
//      reworked before sterilization (Quality; the issue's root cause and actions).
//   3. Leak test failures on IV Cell 2 blamed on connector lots for weeks, until someone
//      sees that only nest 2 fails: its O-ring is flat (repeat issues, work notes).
//   4. Tubing size drifts right after most die changes on Extrusion 1, until the new die
//      is up to temperature (the Timeline next to the changeovers; root causes).
//
// Weeks are numbered 0 (oldest) to 12 (the current, partial week). Times are minutes.

const { roles, longTermReasons } = require('./shared');

module.exports = {
  key: 'medical',
  name: 'StaySolved Medical',
  description: 'A clean-room plant making IV sets and catheters: tubing extrusion, assembly and sealed sterile packs.',
  weeks: 13,
  seed: 20261121,
  workingDays: [1, 2, 3, 4, 5],

  terminology: {
    line: { singular: 'Cell', plural: 'Cells' },
    tooling: { singular: 'Fixture', plural: 'Fixtures' },
    product: { singular: 'Product', plural: 'Products' },
    setupSheet: { singular: 'Process Sheet', plural: 'Process Sheets' }
  },

  // Problem solving and document control are on: what a medical plant's quality people
  // would look for first
  modules: { parameters: true, problem_solving: true, documents: true },

  // ==================== PEOPLE ====================
  roles: roles({
    supervisor: { name: 'Production Supervisor', description: 'Leads a shift in the clean room' },
    technician: { description: 'Keeps the cells running' },
    quality_tech: { name: 'Quality Engineer', description: 'Owns nonconformances and holds' },
    operator: { name: 'Assembler', description: 'Builds product in a cell' }
  }),

  users: [
    { key: 'admin', name: 'Demo Admin', role: 'admin' },
    { key: 'manager', name: 'Helen Barker', role: 'plant_manager' },
    { key: 'sup1', name: 'Marcus Webb', role: 'supervisor', shift: 'first' },
    { key: 'sup2', name: 'Nadia Rahman', role: 'supervisor', shift: 'second' },
    { key: 'sup3', name: 'Victor Hale', role: 'supervisor', shift: 'third' },
    { key: 'tech1', name: 'Diego Ramos', role: 'technician', shift: 'first' },
    { key: 'tech2', name: 'Erin Walsh', role: 'technician', shift: 'second' },
    { key: 'tech3', name: 'Kofi Mensah', role: 'technician', shift: 'third' },
    { key: 'quality', name: 'Laura Bennett', role: 'quality_tech', shift: 'first' },
    { key: 'op1', name: 'Rosa Diaz', role: 'operator', shift: 'first' },
    { key: 'op2', name: 'Tran Nguyen', role: 'operator', shift: 'first' },
    { key: 'op3', name: 'Abby Cole', role: 'operator', shift: 'first' },
    { key: 'op4', name: 'Hassan Ali', role: 'operator', shift: 'second' },
    { key: 'op5', name: 'Chloe Martin', role: 'operator', shift: 'second' },
    { key: 'op6', name: 'Jamal Brooks', role: 'operator', shift: 'third' },
    { key: 'op7', name: 'Sofia Russo', role: 'operator', shift: 'third' }
  ],

  // ==================== EQUIPMENT ====================
  // "dies" are each cell's fixtures (the tooling); Extrusion 1's are extrusion dies
  lines: [
    {
      key: 'EX1', name: 'Extrusion 1',
      description: 'Medical-grade PVC tubing for the assembly cells',
      stations: [
        { key: 'dryer', name: 'Resin Dryer', type: 'production_machine' },
        { key: 'extruder', name: 'Extruder', type: 'production_machine' },
        { key: 'bath', name: 'Cooling Bath', type: 'production_machine' },
        { key: 'gauge', name: 'Laser Gauge', type: 'vision_system' },
        { key: 'puller', name: 'Puller and Cutter', type: 'production_machine' }
      ],
      dies: ['Die 3.0 mm', 'Die 4.1 mm']
    },
    {
      key: 'IV2', name: 'IV Cell 2',
      description: 'IV extension sets: tubing bonded to connectors, leak tested and pouched',
      stations: [
        { key: 'bonding', name: 'UV Bonding', type: 'production_machine' },
        { key: 'leak', name: 'Leak Tester', type: 'production_machine' },
        { key: 'vision', name: 'Vision Inspection', type: 'vision_system' },
        { key: 'sealer', name: 'Pouch Sealer', type: 'production_machine' },
        { key: 'labeler', name: 'Labeler', type: 'production_machine' }
      ],
      dies: ['IV Fixture 20 in', 'IV Fixture 60 in']
    },
    {
      key: 'CA3', name: 'Catheter Cell 3',
      description: 'Urinary catheters: tip forming, balloon bonding, inflation test and pouching',
      stations: [
        { key: 'tip', name: 'Tip Former', type: 'production_machine' },
        { key: 'bonding', name: 'Balloon Bonding', type: 'production_machine' },
        { key: 'leak', name: 'Inflation Tester', type: 'production_machine' },
        { key: 'sealer', name: 'Pouch Sealer', type: 'production_machine' },
        { key: 'labeler', name: 'Labeler', type: 'production_machine' }
      ],
      dies: ['Catheter Fixture 14Fr', 'Catheter Fixture 16Fr']
    }
  ],

  products: [
    { name: 'PVC Tubing 3.0 mm', dies: ['Die 3.0 mm'] },
    { name: 'PVC Tubing 4.1 mm', dies: ['Die 4.1 mm'] },
    { name: 'IV Extension Set 20 in', dies: ['IV Fixture 20 in'] },
    { name: 'IV Extension Set 60 in', dies: ['IV Fixture 60 in'] },
    { name: 'Foley Catheter 14Fr', dies: ['Catheter Fixture 14Fr'] },
    { name: 'Foley Catheter 16Fr', dies: ['Catheter Fixture 16Fr'] }
  ],

  // Process sheets: the validated settings for each cell and fixture
  recipeGroup: { key: 'validated_process', name: 'Validated process' },
  recipeParameters: [
    { key: 'melt_temp', name: 'Melt temperature', type: 'temperature', unit: 'celsius', min: 160, max: 210 },
    { key: 'line_speed', name: 'Line speed', type: 'speed', unit: 'mm/s', min: 100, max: 1000 },
    { key: 'cure_time', name: 'UV cure time', type: 'time', unit: 'seconds', min: 2, max: 20 },
    { key: 'leak_pressure', name: 'Leak test pressure', type: 'pressure', unit: 'kPa', min: 20, max: 150 },
    { key: 'seal_temp', name: 'Seal temperature', type: 'temperature', unit: 'celsius', min: 120, max: 190 },
    { key: 'seal_dwell', name: 'Seal dwell', type: 'time', unit: 'seconds', min: 1, max: 5 }
  ],
  recipes: {
    'Die 3.0 mm': { melt_temp: 185, line_speed: 600 },
    'Die 4.1 mm': { melt_temp: 190, line_speed: 450 },
    'IV Fixture 20 in': { cure_time: 6, leak_pressure: 70, seal_temp: 150, seal_dwell: 2 },
    'IV Fixture 60 in': { cure_time: 6, leak_pressure: 70, seal_temp: 150, seal_dwell: 2 },
    'Catheter Fixture 14Fr': { cure_time: 8, leak_pressure: 40, seal_temp: 155, seal_dwell: 3 },
    'Catheter Fixture 16Fr': { cure_time: 8, leak_pressure: 40, seal_temp: 155, seal_dwell: 3 }
  },

  // Changeovers follow the production lots: every 3 to 5 days. Each one includes line
  // clearance (every part and label of the last lot out) and a first-article check.
  changeovers: {
    everyDays: [3, 5],
    defaultMinutes: 45,
    minutes: {
      'Die 3.0 mm -> Die 4.1 mm': 75,
      'Die 4.1 mm -> Die 3.0 mm': 70,
      'IV Fixture 20 in -> IV Fixture 60 in': 40,
      'IV Fixture 60 in -> IV Fixture 20 in': 40,
      'Catheter Fixture 14Fr -> Catheter Fixture 16Fr': 50,
      'Catheter Fixture 16Fr -> Catheter Fixture 14Fr': 50
    }
  },

  // ==================== HOW THINGS FAIL ====================
  rootCauses: [
    { key: 'adhesive_dispense', label: 'Adhesive dispense volume off' },
    { key: 'uv_lamp_weak', label: 'UV lamp output low' },
    { key: 'component_defect', label: 'Supplier component defect' },
    { key: 'fixture_seal_worn', label: 'Leak test fixture seal worn' },
    { key: 'fixture_worn', label: 'Fixture worn or damaged' },
    { key: 'seal_temp_drift', label: 'Sealer temperature drifting (thermocouple)' },
    { key: 'seal_jaw_dirty', label: 'Seal jaws dirty or misaligned' },
    { key: 'puller_belt_worn', label: 'Puller belt worn or slipping' },
    { key: 'resin_moisture', label: 'Resin too wet (dryer)' },
    { key: 'die_not_soaked', label: 'Die not up to temperature after a changeover' },
    { key: 'sensor_dirty', label: 'Dirty or misaligned sensor' },
    { key: 'label_stock', label: 'Label stock or ribbon problem' },
    { key: 'operator_setup', label: 'Setup not to the process sheet' },
    { key: 'electrical_fault', label: 'Electrical fault' },
    { key: 'label_lot_not_updated', label: 'Lot number not updated at the lot change' },
    { key: 'degraded_resin', label: 'Resin degraded in the barrel during a long stop' },
    { key: 'tip_die_cold', label: 'Tip forming die below temperature' }
  ],
  actions: [
    { key: 'adjusted_dispense', label: 'Adjusted the adhesive dispense' },
    { key: 'checked_radiometer', label: 'Measured UV intensity with the radiometer' },
    { key: 'replaced_uv_lamp', label: 'Replaced the UV lamp' },
    { key: 'quarantined_components', label: 'Quarantined the component lot' },
    { key: 'retested_part', label: 'Retested the part' },
    { key: 'replaced_fixture_seal', label: 'Replaced the fixture seal' },
    { key: 'repaired_fixture', label: 'Repaired or replaced the fixture' },
    { key: 'replaced_thermocouple', label: 'Replaced the sealer thermocouple' },
    { key: 'cleaned_jaws', label: 'Cleaned and aligned the seal jaws' },
    { key: 'replaced_puller_belt', label: 'Replaced the puller belt' },
    { key: 'checked_dryer', label: 'Checked the dryer dew point' },
    { key: 'extended_heat_soak', label: 'Waited for the die to reach temperature' },
    { key: 'cleaned_sensor', label: 'Cleaned and realigned the sensor' },
    { key: 'replaced_ribbon', label: 'Replaced the label stock or ribbon' },
    { key: 'reset_to_process_sheet', label: 'Reset to the process sheet' },
    { key: 'replaced_fuse', label: 'Replaced a fuse or relay' },
    { key: 'added_pm_check', label: 'Added a check to the PM' },
    { key: 'corrected_label_lot', label: 'Corrected the lot in the label template' },
    { key: 'added_label_check', label: 'Added a second-person label check at lot changes' },
    { key: 'purged_extruder', label: 'Purged the extruder' },
    { key: 'replaced_heater_band', label: 'Replaced the tip die heater band' }
  ],

  problems: [
    { name: 'Weak bond (pull test fail)', stations: ['bonding'], weight: 4, fixMinutes: 35,
      causes: [['adhesive_dispense', 4, ['adjusted_dispense']], ['component_defect', 1, ['quarantined_components']], ['operator_setup', 1, ['reset_to_process_sheet']]] },
    { name: 'Leak test fail', stations: ['leak'], weight: 3, fixMinutes: 25,
      causes: [['component_defect', 2, ['quarantined_components', 'retested_part']], ['adhesive_dispense', 1, ['adjusted_dispense']]] },
    { name: 'Vision reject', stations: ['vision'], weight: 3, fixMinutes: 20,
      causes: [['sensor_dirty', 2, ['cleaned_sensor']], ['component_defect', 1, ['quarantined_components']]] },
    { name: 'Tubing OD out of spec', stations: ['gauge'], weight: 0.25, fixMinutes: 30,
      causes: [['resin_moisture', 1, ['checked_dryer']]] },
    { name: 'Tubing kinks or flat spots', stations: ['bath', 'puller'], weight: 2, fixMinutes: 25,
      causes: [['puller_belt_worn', 2, ['replaced_puller_belt']], ['operator_setup', 1, ['reset_to_process_sheet']]] },
    { name: 'Fixture jam', stations: ['bonding', 'tip', 'leak'], weight: 3, fixMinutes: 20,
      causes: [['fixture_worn', 3, ['repaired_fixture']], ['operator_setup', 1, ['reset_to_process_sheet']]] },
    { name: 'Pouch seal wrinkles', stations: ['sealer'], weight: 2, fixMinutes: 25,
      causes: [['seal_jaw_dirty', 2, ['cleaned_jaws']], ['operator_setup', 1, ['reset_to_process_sheet']]] },
    { name: 'Label misprint', stations: ['labeler'], weight: 2, fixMinutes: 15,
      causes: [['label_stock', 2, ['replaced_ribbon']], ['sensor_dirty', 1, ['cleaned_sensor']]] },
    { name: 'Machine fault', stations: ['dryer', 'extruder', 'puller', 'tip', 'sealer'], weight: 2, fixMinutes: 30,
      causes: [['electrical_fault', 2, ['replaced_fuse']], ['sensor_dirty', 1, ['cleaned_sensor']]] },
    { name: 'Seal strength failure', stations: ['sealer'], weight: 0, quality: true, fixMinutes: 60,
      causes: [['seal_temp_drift', 1, ['replaced_thermocouple']]] },
    // Quality problems for the other holds (stories.otherHolds)
    { name: 'Wrong lot on label', stations: ['labeler'], weight: 0, quality: true, fixMinutes: 30,
      causes: [['label_lot_not_updated', 1, ['corrected_label_lot', 'added_label_check']]] },
    { name: 'Black specks in tubing', stations: ['extruder'], weight: 0, quality: true, fixMinutes: 55,
      causes: [['degraded_resin', 1, ['purged_extruder']]] },
    { name: 'Cracked luer connector', stations: ['vision'], weight: 0, quality: true, fixMinutes: 40,
      causes: [['component_defect', 1, ['quarantined_components']]] },
    { name: 'Tip shape out of spec', stations: ['tip'], weight: 0, quality: true, fixMinutes: 65,
      causes: [['tip_die_cold', 1, ['replaced_heater_band']]] }
  ],

  baseIssuesPerShift: 0.7,

  // One technician a shift for all three cells; nights a little slower
  shiftFactors: {
    first: { respondMinutes: 8, fix: 1.0 },
    second: { respondMinutes: 10, fix: 1.1 },
    third: { respondMinutes: 16, fix: 1.35 }
  },
  nightWaitNote: 'One technician on nights for all three cells; finished a job on another cell first.',

  longTermReasons,

  // ==================== PREVENTIVE MAINTENANCE ====================
  pmAreas: [
    {
      name: 'UV Curing Lamps',
      tasks: [{ key: 'uv_check', description: 'Measure UV intensity with the radiometer; replace lamps below 80%', frequency: 'weekly', doneOn: 2, skipWeeks: [3, 4, 5, 6, 7] }]
    },
    {
      name: 'Pouch Sealers',
      tasks: [
        { key: 'sealer_cal', description: 'Verify platen temperature with a calibrated probe', frequency: 'monthly', doneOn: 1 },
        // Added after the seal strength hold (story 2)
        { key: 'sealer_weekly', description: 'Weekly platen temperature check, both sealers', frequency: 'weekly', doneOn: 1, fromWeek: 9 }
      ]
    },
    {
      name: 'Leak Testers',
      tasks: [
        { key: 'leak_master', description: 'Verify each tester with the master leak standard', frequency: 'weekly', doneOn: 1 },
        // Added after the leak test story (story 3)
        { key: 'leak_seals', description: 'Inspect the fixture O-rings on every nest', frequency: 'weekly', doneOn: 3, fromWeek: 10 }
      ]
    },
    { name: 'Extruder', tasks: [{ key: 'screen_pack', description: 'Change the screen pack and check the heater bands', frequency: 'monthly', doneOn: 4 }] },
    { name: 'Resin Dryer', tasks: [{ key: 'dryer_check', description: 'Check dew point and desiccant', frequency: 'weekly', doneOn: 5, skipWeeks: [11, 12] }] },
    { name: 'Clean Room', tasks: [{ key: 'particles', description: 'Particle counts and pressure differentials', frequency: 'weekly', doneOn: 5 }] }
  ],

  // ==================== PLANTED STORIES ====================
    // The checklist each changeover asks for as it starts (a check plan, services/checkService.js):
    // each step with its minutes and the steps it waits for
    changeoverChecklist: {
      name: 'Line clearance and fixture change',
      steps: [
        { uid: 'clear', name: 'Clear the cell of the last lot\'s parts and labels', minutes: 10 },
        { uid: 'fixture', name: 'Swap the fixture', minutes: 15, after: ['clear'] },
        { uid: 'settings', name: 'Load the next lot\'s settings', minutes: 5, after: ['fixture'] },
        { uid: 'first', name: 'Check the first part', minutes: 5, after: ['settings'] }
      ]
    },
  stories: {
    // A product being introduced, with a trial run of it planned next on one line
    introducing: { product: 'Pediatric IV Set', line: 'IV2', number: 'TRIAL-01' },
    // The notes the shift that just ended handed over (models/ShiftHandover.js): for the
    // plant, for a line and for a trade, written by that shift's supervisor and technician
    handover: {
      plant: 'Catheter Cell 3 stopped twice on the fixture. Check the nest before the first lot.',
      line: { line: 'EX1', note: 'The cooling bath took twenty minutes to come up to temperature.' },
      trade: { trade: 'Electrical', note: 'The laser gauge cable on Extrusion 1 was reseated. Watch for dropped readings.' }
    },
    // Actions open on the plant now (services/actionService.js), laid over the history.
    // due: days from today (negative is late); line: the line it hangs on, or none
    actions: [
      { what: 'Order a spare fixture nest for Catheter Cell 3', owner: 'tech1', line: 'CA3', due: 4 },
      { what: 'Check the sealer temperature log against the new limits', owner: 'quality', line: 'IV2', due: -1 },
      { what: 'Show second shift the cooling bath start-up', owner: 'sup2', line: 'EX1', due: 6 },
      { what: 'Move the line clearance checklist to the cell board', owner: 'sup1', doneDaysAgo: 4 }
    ],
    // Story 1: weak bonds on IV Cell 2 while the UV lamp check is skipped (weeks 3-7)
    pmBreakdowns: {
      line: 'IV2', station: 'bonding', perWeek: { 4: 3, 5: 5, 6: 6, 7: 7 },
      problems: [['Weak bond (pull test fail)', 'uv_lamp_weak', ['checked_radiometer', 'replaced_uv_lamp']]]
    },
    // Story 2: seal strength failure and a hold on Catheter Cell 3, Wednesday of week 8
    qualityHold: {
      line: 'CA3', week: 8, weekday: 3, hour: 10, station: 'sealer', problem: 'Seal strength failure',
      product: 'Foley Catheter 16Fr', rootCause: 'seal_temp_drift', actions: ['replaced_thermocouple', 'added_pm_check'],
      respondMinutes: 5, fixMinutes: 80,
      cleanPoint: 'Last passing peel test at 6:00 AM',
      holdTag: 'NC-2214', holdLocation: 'Quarantine cage at the clean room exit', holdQuantity: 2400,
      disposition: 'rework', dispositionNotes: 'Reworked before sterilization: every pouch opened and re-sealed on a verified sealer, then peel tested. 2,376 passed, 24 scrapped.',
      notes: 'Hourly peel tests on Catheter Cell 3 failed at 1.1 N against a 1.5 N minimum. The sealer read 155 °C but a calibrated probe measured 141 °C: its thermocouple had drifted. The lot had not gone to sterilization yet.'
    },
    // Story 3: leak test failures on IV Cell 2 blamed on connector lots until week 9
    repeatProblem: {
      line: 'IV2', station: 'leak', problem: 'Leak test fail', everyDays: 3, untilWeek: 9,
      fixMinutes: 20, finalFixMinutes: 60, againNote: 'Failed the leak test again',
      wrongCause: 'component_defect', wrongActions: ['quarantined_components', 'retested_part'], wrongFix: 'Quarantined the connector lot and retested',
      rightCause: 'fixture_seal_worn', rightActions: ['replaced_fixture_seal', 'added_pm_check'], rightFix: 'Replaced the O-ring on nest 2',
      finalNote: 'Good parts fail too, and only on nest 2. The O-ring on nest 2 of the leak test fixture is flattened.'
    },
    // Story 4: tubing size drifts on Extrusion 1 right after most die changes
    afterChangeover: {
      line: 'EX1', station: 'gauge', problem: 'Tubing OD out of spec', chance: 1, minutes: [10, 40],
      cause: 'die_not_soaked', actions: ['extended_heat_soak']
    },
    // Smaller quality holds, so Quality Trends shows a trend and every kind of disposition.
    // Weeks 1 to 6, away from what Merlin's recorded answers, the landing page and the
    // tour cover (weak bonds and leak tests on IV Cell 2, fixture jams on
    // Catheter Cell 3, the seal strength hold, weeks 8 to 11). The quality tech works days, so dispositionHours land each
    // sign-off on a morning
    otherHolds: [
      {
        line: 'CA3', week: 1, weekday: 2, hour: 10, station: 'labeler', problem: 'Wrong lot on label',
        rootCause: 'label_lot_not_updated', actions: ['corrected_label_lot', 'added_label_check'], respondMinutes: 6, fixMinutes: 30,
        notes: 'The first pouches after the lot change printed the previous lot number. The label template still held the old lot.',
        cleanPoint: 'Lot change at 9:50 AM',
        notOnHold: 'Caught at the first-article label check: 12 pouches were relabeled before any left the cell.'
      },
      {
        line: 'EX1', week: 2, weekday: 4, hour: 9, station: 'extruder', problem: 'Black specks in tubing',
        rootCause: 'degraded_resin', actions: ['purged_extruder'], respondMinutes: 5, fixMinutes: 55,
        notes: 'Black specks in the tubing after a restart from a long stop. The resin had sat at temperature in the barrel and degraded.',
        cleanPoint: 'The last spool before the stop',
        holdTag: 'NC-2183', holdLocation: 'Quarantine cage, warehouse aisle 4', holdQuantity: 6,
        disposition: 'scrap', dispositionHours: 4, dispositionNotes: 'Scrapped all 6 spools made between the restart and the purge.'
      },
      {
        line: 'IV2', week: 3, weekday: 3, hour: 11, station: 'vision', problem: 'Cracked luer connector',
        rootCause: 'component_defect', actions: ['quarantined_components'], respondMinutes: 6, fixMinutes: 40,
        notes: 'The vision check flagged hairline cracks in the luer connectors, all from one supplier lot.',
        cleanPoint: 'Connector lot changed at 7:30 AM; sets made before it are clean',
        holdTag: 'NC-2190', holdLocation: 'Quarantine cage at the clean room exit', holdQuantity: 1200,
        dispositions: [['released', 1140], ['scrap', 60]], dispositionHours: 45,
        dispositionNotes: 'Every set inspected under magnification: 1,140 released, 60 with cracked connectors scrapped. The connector lot went back to the supplier.'
      },
      {
        line: 'CA3', week: 5, weekday: 4, hour: 13, station: 'tip', problem: 'Tip shape out of spec',
        rootCause: 'tip_die_cold', actions: ['replaced_heater_band'], respondMinutes: 7, fixMinutes: 65,
        notes: 'Catheter tips coming out short and blunt. A heater band on the tip forming die had failed, so the die ran cold.',
        cleanPoint: 'Last good tip measurement at 12:30 PM',
        holdTag: 'NC-2201', holdLocation: 'Quarantine cage at the clean room exit', holdQuantity: 900,
        disposition: 'released', dispositionHours: 19,
        dispositionNotes: 'Quality measured 32 samples against the drawing: the tips were short but in tolerance. Released after the review board signed off.'
      }
    ],
    // What quality did about stories 1 and 3 beyond the fix, laid over the history (none is
    // an issue, so no count moves): the product made while each went on is held and
    // checked, and each has a problem-solving record that reviews the lots and says what
    // changed. A plant under ISO 13485 would ask for exactly this.
    placedHolds: [
      { source: 'other', line: 'IV2', hoursAgo: 24 * 31,
        title: 'IV sets bonded on IV Cell 2 while the UV lamp check was skipped (weeks 4 to 7): pull test of each lot before release',
        product: 'IV Extension Set 20 in', amount: 9600, unit: 'sets', where: 'Quarantine cage at the clean room exit', lot: '12 lots, IV2 weeks 4 to 7', tag: 'NC-2207',
        dispositions: [['released', 8000], ['scrap', 1600]], dispositionHours: 50,
        notes: 'Pull-tested 32 sets from each of the 12 lots still in the plant. Two lots had sets under the 1.5 N minimum and were scrapped (1,600 sets); the other ten passed and were released. Lots already sterilized and shipped are reviewed in the problem-solving record.' },
      { source: 'other', line: 'IV2', hoursAgo: 24 * 22,
        title: 'IV sets passed by the leak tester while nest 2 was failing: retest on the repaired fixture',
        product: 'IV Extension Set 60 in', amount: 4800, unit: 'sets', where: 'Quarantine cage at the clean room exit', lot: '6 lots, IV2 weeks 6 to 9', tag: 'NC-2219',
        dispositions: [['released', 4800]], dispositionHours: 30,
        notes: 'Each nest was checked first with a set known to leak: all four caught it. Retested the 4,800 sets on the repaired fixture: none leaked, so the other nests had been sound. Released.' }
    ],
    problemSolving: [
      {
        kind: 'eight_d', title: 'Weak bonds on IV Cell 2 while the UV lamp check was skipped',
        problem: 'Weak bond (pull test fail)', cause: 'uv_lamp_weak', lines: ['IV2'], callDays: 40,
        owner: 'quality', team: ['tech1', 'sup1', 'manager'], daysAgo: 31, steps: { contain: 0, cause: 2 },
        hold: 'UV lamp check was skipped', holdSays: 'Every lot bonded in weeks 4 to 7 still in the plant is on hold for a pull test',
        causeSays: 'Why were bonds weak? The adhesive was under-cured. Why? The UV lamps had lost output. Why was it not seen? The weekly lamp check with the radiometer was skipped for five weeks, and nothing stopped a check being skipped without a reason.',
        changedOther: 'UV lamps replaced; the radiometer reading is recorded at every lamp check, and a skipped check needs a reason',
        actions: [
          { what: 'Review the lots shipped from IV Cell 2 in weeks 4 to 7 against the pull tests of their retained samples', owner: 'quality', due: 3 },
          { what: 'Decide with the plant manager whether a field action is needed for the shipped lots', owner: 'manager', due: 7 }
        ]
      },
      {
        kind: 'eight_d', title: 'Leak test failures on IV Cell 2 keep coming back', story: 'repeat', openedDaysBefore: 10,
        problem: 'Leak test fail', line: 'IV2', owner: 'quality', team: ['tech1', 'sup1'], confirmedBy: 'manager',
        hold: 'nest 2 was failing', holdSays: 'The sets passed on the other nests are on hold for a retest',
        causeSays: 'Why do sets fail the leak test? Only on nest 2, and good parts too. Why? Its O-ring is flattened, so the fixture leaks, not the set. Why was it missed for weeks? Each failure was put down to the connector lot, and a failed set was retested until it passed; nobody looked at which nest failed. Retesting a failed set is no longer allowed without quality.',
        changedOther: 'O-ring replaced; each nest is checked with a set known to leak at the start of every shift; a failed set goes to quality, never back on the tester',
        closeNote: 'No leak test failure on IV Cell 2 since the O-ring was replaced, and the sets passed on the other nests were retested and released.'
      }
    ],
    // Controlled documents, written in the app: the version in use, who must read it and who has
    documents: [
      { title: 'Line clearance and fixture change', category: 'sop', fromChecklist: true, versions: 2, mustRead: ['technician', 'supervisor', 'operator'], readBy: ['tech1', 'tech2', 'sup1', 'sup2', 'op1', 'op2', 'op4'], reviewInDays: 120,
        description: 'Clearing a cell of the last lot and changing its fixture.',
        overview: 'Follow these steps at every lot change. The changeover\'s checklist asks for each of them.' },
      { title: 'UV lamp check with the radiometer', category: 'maintenance', lines: ['IV2'], mustRead: ['technician', 'quality_tech'], readBy: ['tech1', 'quality'], reviewInDays: 45,
        description: 'Measuring the UV bonding lamps every week.',
        overview: 'Lamp output falls slowly, and weak bonds follow. Measure it every week and record the reading.',
        steps: [
          ['Lock out the bonder', 'Stop the cell at the end of a lot and lock out the UV bonder.'],
          ['Measure each lamp', 'Place the radiometer in each bonding nest and run one cure cycle. Read the dose.'],
          ['Record it', 'Enter each reading on the PM check. Under the minimum on the process sheet: replace the lamp.'],
          ['Tell quality', 'A lamp under the minimum: quality decides about the sets bonded since the last good reading.']
        ] },
      { title: 'Leak tester nest check', category: 'work_instruction', lines: ['IV2'], mustRead: ['operator', 'technician', 'quality_tech'], readBy: ['quality', 'tech1', 'op1', 'op2'], reviewInDays: 60,
        description: 'Proving each nest of the leak tester at the start of a shift.',
        overview: 'A nest that cannot hold pressure fails good sets, and a nest that cannot see a leak passes bad ones. Prove each one before the first set.',
        steps: [
          ['Known leak', 'Put the set marked LEAK in each nest in turn. Every nest must fail it.'],
          ['Known good', 'Put the set marked GOOD in each nest. Every nest must pass it.'],
          ['Any nest wrong', 'Stop the tester, tag it and call the technician. Sets tested since the last good check go to quality.'],
          ['A failed set', 'A set that fails goes to quality in a red bin. It is never put back on the tester.']
        ] }
    ],
    liveIssues: [
      { line: 'IV2', station: 'vision', problem: 'Vision reject', minutesAgo: 10, state: 'open' },
      { line: 'CA3', station: 'tip', problem: 'Fixture jam', minutesAgo: 30, state: 'open' },
      { line: 'EX1', station: 'puller', problem: 'Tubing kinks or flat spots', minutesAgo: 50, state: 'in_progress', waitingForParts: 'Puller belt' }
    ],
    // The next three are laid over the finished history ("States laid over the history"
    // in engine.js): they change no time, cause or count. Kept away from what Merlin's
    // recorded answers cover (weak bonds, leak tests and the seal strength hold).
    // Waits for parts inside a fix: every second puller belt and every third fuse
    partsWaits: [
      { problem: 'Tubing kinks or flat spots', cause: 'puller_belt_worn', part: 'Puller belt', every: 2 },
      { problem: 'Machine fault', cause: 'electrical_fault', part: 'Fuse', every: 3 }
    ],
    // Temporary fixes: two still in place, one made permanent three working days later
    temporaryFixes: [
      { line: 'CA3', problem: 'Fixture jam', cause: 'fixture_worn', daysAgo: 15,
        needs: 'A new locating pin for the fixture. The worn one is shimmed.',
        comment: 'The fixture locating pin is worn, so parts sit crooked and jam. Shimmed the pin until the new one comes.' },
      { line: 'EX1', problem: 'Tubing kinks or flat spots', cause: 'puller_belt_worn', daysAgo: 2,
        needs: 'A second new puller belt. Only one was in stock, so the lower belt is still the worn one.',
        comment: 'Replaced the upper puller belt. The lower one is worn too, but there was only one belt in stock.' },
      { line: 'IV2', problem: 'Machine fault', cause: 'sensor_dirty', daysAgo: 25, madePermanentAfterDays: 3,
        needs: 'A new sensor cable. The connector is loose and held with a clip.',
        comment: 'The sensor connector had worked loose. Cleaned and realigned the sensor and clipped the connector.' }
    ],
    // A fix recorded wrong and corrected the next working day; the first version stays under it
    correctedFixes: [
      { line: 'IV2', problem: 'Vision reject', cause: 'sensor_dirty', daysAgo: 4,
        wasCause: 'component_defect', wasActions: ['quarantined_components'],
        reason: 'The connectors were good. Adhesive mist on the camera lens caused the rejects.' }
    ]
  },

  // ==================== MERLIN ====================
  merlinQuestions: [
    'What fixed weak bonds on IV Cell 2 before?',
    'How did last week compare with the week before?',
    'Which cell and station had the most problems in the last 4 full weeks?',
    'Why did the leak test keep failing on IV Cell 2?',
    'Tell me about the seal strength hold on Catheter Cell 3. What happened and what was done?',
    'Who is on the maintenance team, and which shifts do they cover?'
  ],

  knowledge: [
    {
      key: 'plant_operations',
      title: 'Plant Operations Overview',
      category: 'operations',
      content: `StaySolved Medical makes single-use medical devices in an ISO 7 clean room. Extrusion 1 makes medical-grade PVC tubing (3.0 mm and 4.1 mm) for the assembly cells. IV Cell 2 builds IV extension sets: tubing is UV-bonded to connectors, every set is leak tested on a four-nest fixture, checked by a vision system, sealed in a pouch and labelled. Catheter Cell 3 builds urinary catheters: tip forming, balloon bonding, an inflation test, pouch sealing and labelling.

Sealed product goes to an outside sterilizer (ethylene oxide); product on hold must not ship to sterilization. Every changeover includes line clearance (every part and label of the last lot removed) and a first-article check against the process sheet. Process sheets hold the validated settings; a setting changed at the cell shows as a deviation until quality sets it back or makes it the standard.

The plant runs Monday to Friday on three shifts, with one maintenance technician per shift for all three cells.`
    },
    {
      key: 'org_structure',
      title: 'Organizational Structure',
      category: 'organization',
      content: `Plant manager: Helen Barker. Production supervisors: Marcus Webb (first), Nadia Rahman (second), Victor Hale (third). Maintenance technicians: Diego Ramos (first), Erin Walsh (second), Kofi Mensah (third). Quality engineer: Laura Bennett (first), who owns nonconformances and holds. Assemblers report problems on the cell's tablet; technicians respond and resolve with a root cause.`
    }
  ]
};
