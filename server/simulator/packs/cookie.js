// server/simulator/packs/cookie.js
// Plant pack: StaySolved Cookie Co., a 3-line cookie bakery.
//
// Everything plant-specific lives here: lines and stations, dies, products, recipes,
// people, which modules are on, the plant's words, how things fail, and the planted
// stories. The engine (../engine.js) reads a pack and generates about 13 weeks of history
// ending now.
//
// Its stories, findable in the app:
//   1. The night shift takes about twice as long to fix things: the parts crib is locked
//      (Issue Analytics by shift; the work notes on night issues).
//   2. Monday start-up: issues cluster in the first hours of the week (Issue Analytics by
//      weekday and hour).
//   3. The Line 2 oven breaks down for weeks while its PM is skipped, then recovers
//      (Issue Analytics by week and station; PM).
//   4. A metal detector reject on Line 1 puts product on hold: a chipped mixer blade
//      (Quality; the issue's root cause and actions).
//   5. The allergen changeover on Line 3 gets about twice as fast (Changeover Dashboard).
//   6. Film breaks on Line 3 are blamed on the film for weeks, until someone realigns the
//      splice table (repeat issues, work notes).
//   7. Several problems share one root cause, a worn infeed guide (Issue Analytics by
//      problem, then by root cause).
//
// Weeks are numbered 0 (oldest) to 12 (the current, partial week).
// Times are minutes. "median" values feed a log-normal spread in the engine.

const { roles, longTermReasons } = require('./shared');

const MODULES = { parameters: true, problem_solving: true, kaizen: true, documents: true };

module.exports = {
  key: 'cookie',
  name: 'StaySolved Cookie Co.',
  description: 'A 3-line cookie bakery: chocolate chip, sandwich and peanut butter cookies.',
  weeks: 13,
  seed: 20261115,
  // The plant runs Monday to Friday, all three shifts; weekends are off
  workingDays: [1, 2, 3, 4, 5],

  terminology: {
    line: { singular: 'Line', plural: 'Lines' },
    tooling: { singular: 'Die', plural: 'Dies' },
    product: { singular: 'Product', plural: 'Products' },
    setupSheet: { singular: 'Recipe', plural: 'Recipes' }
  },

  // Changes from the default modules: recipes are shown through Parameters; problem solving,
  // kaizen and document control are on for the engineers and quality people who look at it
  modules: MODULES,

  // ==================== PEOPLE ====================
  roles: roles({}, MODULES),

  // shift: the shift the person works ('first' 8-16, 'second' 16-24, 'third' 0-8 by default)
  users: [
    { key: 'admin', name: 'Demo Admin', role: 'admin' },
    { key: 'manager', name: 'Maria Lopez', role: 'plant_manager' },
    { key: 'sup1', name: 'Dan Brooks', role: 'supervisor', shift: 'first' },
    { key: 'sup2', name: 'Priya Shah', role: 'supervisor', shift: 'second' },
    { key: 'sup3', name: 'Tom Ward', role: 'supervisor', shift: 'third' },
    { key: 'tech1', name: 'Luis Ortega', role: 'technician', shift: 'first' },
    { key: 'tech2', name: 'Grace Kim', role: 'technician', shift: 'first' },
    { key: 'tech3', name: 'Sam Patel', role: 'technician', shift: 'second' },
    { key: 'tech4', name: 'Ray Nolan', role: 'technician', shift: 'third' },
    { key: 'quality', name: 'Ana Silva', role: 'quality_tech', shift: 'first' },
    { key: 'op1', name: 'Jo Carter', role: 'operator', shift: 'first' },
    { key: 'op2', name: 'Ben Ito', role: 'operator', shift: 'first' },
    { key: 'op3', name: 'Mia Novak', role: 'operator', shift: 'first' },
    { key: 'op4', name: 'Eli Grant', role: 'operator', shift: 'second' },
    { key: 'op5', name: 'Zoe Park', role: 'operator', shift: 'second' },
    { key: 'op6', name: 'Max Reyes', role: 'operator', shift: 'second' },
    { key: 'op7', name: 'Ivy Chen', role: 'operator', shift: 'third' },
    { key: 'op8', name: 'Owen Hart', role: 'operator', shift: 'third' },
    { key: 'op9', name: 'Lena Fox', role: 'operator', shift: 'third' }
  ],

  // ==================== EQUIPMENT ====================
  // Station asset types come from server/seeds/assetTypes.js
  lines: [
    {
      key: 'L1', name: 'Line 1',
      description: 'Chocolate chip cookies',
      stations: [
        { key: 'mixer', name: 'Mixer', type: 'production_machine' },
        { key: 'depositor', name: 'Depositor', type: 'production_machine' },
        { key: 'oven', name: 'Oven', type: 'production_machine' },
        { key: 'cooler', name: 'Cooling Conveyor', type: 'conveyor' },
        { key: 'metal', name: 'Metal Detector', type: 'vision_system' },
        { key: 'wrapper', name: 'Wrapper', type: 'production_machine' },
        { key: 'checkweigher', name: 'Checkweigher', type: 'production_machine' }
      ],
      dies: ['Choc Chip Die 1', 'Double Choc Die']
    },
    {
      key: 'L2', name: 'Line 2',
      description: 'Sandwich cookies',
      stations: [
        { key: 'mixer', name: 'Mixer', type: 'production_machine' },
        { key: 'depositor', name: 'Depositor', type: 'production_machine' },
        { key: 'oven', name: 'Oven', type: 'production_machine' },
        { key: 'cooler', name: 'Cooling Conveyor', type: 'conveyor' },
        { key: 'creamer', name: 'Creamer', type: 'production_machine' },
        { key: 'metal', name: 'Metal Detector', type: 'vision_system' },
        { key: 'wrapper', name: 'Wrapper', type: 'production_machine' },
        { key: 'checkweigher', name: 'Checkweigher', type: 'production_machine' }
      ],
      dies: ['Vanilla Sandwich Die', 'Choc Sandwich Die']
    },
    {
      key: 'L3', name: 'Line 3',
      description: 'Peanut butter and chocolate chip cookies (allergen line)',
      stations: [
        { key: 'mixer', name: 'Mixer', type: 'production_machine' },
        { key: 'depositor', name: 'Depositor', type: 'production_machine' },
        { key: 'oven', name: 'Oven', type: 'production_machine' },
        { key: 'cooler', name: 'Cooling Conveyor', type: 'conveyor' },
        { key: 'metal', name: 'Metal Detector', type: 'vision_system' },
        { key: 'wrapper', name: 'Wrapper', type: 'production_machine' },
        { key: 'checkweigher', name: 'Checkweigher', type: 'production_machine' }
      ],
      dies: ['PB Die', 'Choc Chip Die 3']
    }
  ],

  // Each die makes one product
  products: [
    { name: 'Chocolate Chip Cookie', dies: ['Choc Chip Die 1', 'Choc Chip Die 3'] },
    { name: 'Double Chocolate Cookie', dies: ['Double Choc Die'] },
    { name: 'Vanilla Sandwich Cookie', dies: ['Vanilla Sandwich Die'] },
    { name: 'Chocolate Sandwich Cookie', dies: ['Choc Sandwich Die'] },
    { name: 'Peanut Butter Cookie', dies: ['PB Die'] }
  ],

  // Recipes (setup sheets): one per line and die
  recipeGroup: { key: 'baking', name: 'Baking' },
  recipeParameters: [
    { key: 'oven_temp', name: 'Oven temperature', type: 'temperature', unit: 'fahrenheit', min: 300, max: 450 },
    { key: 'bake_time', name: 'Bake time', type: 'time', unit: 'minutes', min: 5, max: 20 },
    { key: 'dough_weight', name: 'Dough piece weight', type: 'weight', unit: 'g', min: 10, max: 40 },
    { key: 'belt_speed', name: 'Oven belt speed', type: 'speed', unit: 'mm/s', min: 20, max: 120 }
  ],
  recipes: {
    'Choc Chip Die 1': { oven_temp: 375, bake_time: 11, dough_weight: 22, belt_speed: 60 },
    'Double Choc Die': { oven_temp: 360, bake_time: 12, dough_weight: 24, belt_speed: 55 },
    'Vanilla Sandwich Die': { oven_temp: 350, bake_time: 9, dough_weight: 14, belt_speed: 70 },
    'Choc Sandwich Die': { oven_temp: 350, bake_time: 9, dough_weight: 14, belt_speed: 70 },
    'PB Die': { oven_temp: 350, bake_time: 12, dough_weight: 22, belt_speed: 58 },
    'Choc Chip Die 3': { oven_temp: 375, bake_time: 11, dough_weight: 22, belt_speed: 60 }
  },

  // Changeovers: each line switches die every few days. medianMinutes by "from -> to";
  // the allergen changeover's time changes over the weeks (story 5)
  changeovers: {
    everyDays: [2, 4],
    defaultMinutes: 30,
    minutes: {
      'PB Die -> Choc Chip Die 3': { before: 110, after: 55, fromWeek: 7 },
      'Choc Chip Die 3 -> PB Die': 35,
      'Choc Chip Die 1 -> Double Choc Die': 25,
      'Double Choc Die -> Choc Chip Die 1': 30,
      'Vanilla Sandwich Die -> Choc Sandwich Die': 28,
      'Choc Sandwich Die -> Vanilla Sandwich Die': 40
    }
  },

  // ==================== HOW THINGS FAIL ====================
  rootCauses: [
    { key: 'worn_infeed_guide', label: 'Worn infeed guide' },
    { key: 'sensor_dirty', label: 'Dirty or misaligned sensor' },
    { key: 'dough_consistency', label: 'Dough consistency out of spec' },
    { key: 'cold_start', label: 'Cold start after the weekend' },
    { key: 'oven_belt_wear', label: 'Oven belt worn or out of tension' },
    { key: 'burner_fault', label: 'Burner or igniter fault' },
    { key: 'worn_mixer_blade', label: 'Worn mixer blade' },
    { key: 'film_roll_defect', label: 'Film roll defect' },
    { key: 'film_splice_misaligned', label: 'Misaligned film splice' },
    { key: 'scale_drift', label: 'Checkweigher scale drift' },
    { key: 'operator_setup', label: 'Setup not to recipe' },
    { key: 'electrical_fault', label: 'Electrical fault' },
    { key: 'seal_jaw_heater', label: 'Seal jaw heater failed' },
    { key: 'oven_thermocouple', label: 'Oven thermocouple reading low' },
    { key: 'coder_head_clogged', label: 'Date coder print head clogged' },
    { key: 'creamer_pump_wear', label: 'Worn creamer pump' }
  ],
  actions: [
    { key: 'cleared_jam', label: 'Cleared the jam' },
    // What technicians really do again and again to a worn guide (nobody
    // replaces the same guide 40 times)
    { key: 'adjusted_guide', label: 'Adjusted the infeed guide' },
    { key: 'cleaned_sensor', label: 'Cleaned and realigned the sensor' },
    { key: 'adjusted_dough', label: 'Adjusted the dough (water or rest time)' },
    { key: 'preheated', label: 'Waited for the oven to reach temperature' },
    { key: 'tensioned_belt', label: 'Tensioned and tracked the oven belt' },
    { key: 'replaced_igniter', label: 'Replaced the igniter' },
    { key: 'replaced_blade', label: 'Replaced the mixer blade' },
    { key: 'added_pm_check', label: 'Added a check to the PM' },
    { key: 'changed_film', label: 'Changed the film roll' },
    { key: 'realigned_splice', label: 'Realigned the splice table' },
    { key: 'calibrated_scale', label: 'Calibrated the scale' },
    { key: 'reset_to_recipe', label: 'Reset the line to the recipe' },
    { key: 'replaced_fuse', label: 'Replaced a fuse or relay' },
    { key: 'replaced_heater', label: 'Replaced the seal jaw heater' },
    { key: 'replaced_thermocouple', label: 'Replaced the thermocouple' },
    { key: 'cleaned_coder', label: 'Cleaned the coder print head' },
    { key: 'rebuilt_pump', label: 'Rebuilt the creamer pump' }
  ],

  // Problems people pick on the issue form. causes: [rootCause, weight, actions[]]
  // fixMinutes: median time to fix in the day; night repairs are slower (story 1)
  problems: [
    { name: 'Product jam', stations: ['depositor', 'cooler', 'wrapper'], weight: 10, fixMinutes: 25,
      causes: [['worn_infeed_guide', 6, ['cleared_jam', 'adjusted_guide']], ['sensor_dirty', 2, ['cleared_jam', 'cleaned_sensor']], ['dough_consistency', 1, ['cleared_jam', 'adjusted_dough']]] },
    { name: 'Crooked cookies', stations: ['cooler', 'wrapper'], weight: 5, fixMinutes: 30,
      causes: [['worn_infeed_guide', 5, ['adjusted_guide']], ['operator_setup', 1, ['reset_to_recipe']]] },
    { name: 'Wrapper misfeed', stations: ['wrapper'], weight: 5, fixMinutes: 30,
      causes: [['worn_infeed_guide', 4, ['adjusted_guide']], ['sensor_dirty', 2, ['cleaned_sensor']]] },
    { name: 'Dough too stiff', stations: ['mixer', 'depositor'], weight: 3, fixMinutes: 35,
      causes: [['dough_consistency', 3, ['adjusted_dough']], ['operator_setup', 1, ['reset_to_recipe']]] },
    { name: 'Oven temperature low', stations: ['oven'], weight: 2, fixMinutes: 40,
      causes: [['burner_fault', 2, ['replaced_igniter']], ['operator_setup', 1, ['reset_to_recipe']]] },
    { name: 'Oven belt tracking off', stations: ['oven'], weight: 0.4, fixMinutes: 60,
      causes: [['oven_belt_wear', 1, ['tensioned_belt']]] },
    { name: 'Burner flame out', stations: ['oven'], weight: 0.4, fixMinutes: 75,
      causes: [['burner_fault', 1, ['replaced_igniter']]] },
    { name: 'Underweight pack', stations: ['checkweigher'], weight: 3, fixMinutes: 20,
      causes: [['scale_drift', 2, ['calibrated_scale']], ['dough_consistency', 1, ['adjusted_dough']]] },
    { name: 'Sensor fault', stations: ['metal', 'checkweigher', 'wrapper'], weight: 2, fixMinutes: 20,
      causes: [['sensor_dirty', 3, ['cleaned_sensor']], ['electrical_fault', 1, ['replaced_fuse']]] },
    { name: 'Conveyor stopped', stations: ['cooler'], weight: 2, fixMinutes: 35,
      causes: [['electrical_fault', 2, ['replaced_fuse']], ['worn_infeed_guide', 1, ['adjusted_guide']]] },
    { name: 'Film break', stations: ['wrapper'], weight: 1, fixMinutes: 15,
      causes: [['film_roll_defect', 1, ['changed_film']]] },
    { name: 'Metal detector reject', stations: ['metal'], weight: 0, quality: true, fixMinutes: 60,
      causes: [['sensor_dirty', 1, ['cleaned_sensor']]] },
    // Quality problems for the other holds (stories.otherHolds)
    { name: 'Seal leak', stations: ['wrapper'], weight: 0, quality: true, fixMinutes: 50,
      causes: [['seal_jaw_heater', 1, ['replaced_heater']]] },
    { name: 'Overbaked cookies', stations: ['oven'], weight: 0, quality: true, fixMinutes: 60,
      causes: [['oven_thermocouple', 1, ['replaced_thermocouple']]] },
    { name: 'Date code missing', stations: ['wrapper'], weight: 0, quality: true, fixMinutes: 25,
      causes: [['coder_head_clogged', 1, ['cleaned_coder']]] },
    { name: 'Filling weight low', stations: ['creamer'], weight: 0, quality: true, fixMinutes: 60,
      causes: [['creamer_pump_wear', 1, ['rebuilt_pump']]] }
  ],

  // Issues per line per shift on a normal day (Poisson mean)
  baseIssuesPerShift: 0.85,

  // Time to respond and fix by shift (multiplies the medians). Story 1: nights are slow.
  shiftFactors: {
    first: { respondMinutes: 7, fix: 1.0 },
    second: { respondMinutes: 9, fix: 1.1 },
    third: { respondMinutes: 22, fix: 2.0 }
  },
  nightWaitNote: 'Waiting for parts: the parts crib is locked at night, called the on-call supervisor for the key.',

  longTermReasons,

  // ==================== PREVENTIVE MAINTENANCE ====================
  // doneOn: weekday the task is done (1 = Monday). skipWeeks: weeks with no completion
  // (story 3, and one ordinary task left two weeks behind so the PM page has something overdue)
  pmAreas: [
    { name: 'Line 1 Oven', tasks: [{ key: 'l1_oven_belt', description: 'Oven belt tension and burner check', frequency: 'weekly', doneOn: 1 }] },
    {
      name: 'Line 2 Oven',
      tasks: [{ key: 'l2_oven_belt', description: 'Oven belt tension and burner check', frequency: 'weekly', doneOn: 2, skipWeeks: [5, 6, 7, 8, 9, 10] }]
    },
    { name: 'Line 3 Oven', tasks: [{ key: 'l3_oven_belt', description: 'Oven belt tension and burner check', frequency: 'weekly', doneOn: 3 }] },
    {
      name: 'Mixers',
      tasks: [
        { key: 'mixer_lube', description: 'Lubricate mixer bearings', frequency: 'monthly', doneOn: 4 },
        // Added after the metal detector reject (story 4)
        { key: 'mixer_blade', description: 'Check mixer blades for wear and nicks', frequency: 'weekly', doneOn: 5, fromWeek: 10 }
      ]
    },
    { name: 'Wrappers', tasks: [{ key: 'wrapper_clean', description: 'Clean wrapper jaws and sensors', frequency: 'weekly', doneOn: 4, skipWeeks: [11, 12] }] },
    { name: 'Metal Detectors', tasks: [{ key: 'metal_test', description: 'Metal detector sensitivity check by maintenance (ferrous, non-ferrous and stainless wands)', frequency: 'weekly', doneOn: 5 }] }
  ],

  // ==================== 6S AND SAFETY ====================
  // Sample records so the 6S and Safety modules have something to show when an admin
  // switches them on (both are off by default). Not part of the planted stories.
  sixS: {
    // Audited every `everyWeeks` by a supervisor; scores (0-5) start at `start` and
    // move by `trend` per audit
    areas: [
      { name: 'Line 1 mixing room', description: 'Mixer, ingredient staging and the scale bench for Line 1.', everyWeeks: 2, start: 3.2, trend: 0.15 },
      { name: 'Packing hall', description: 'Wrappers, checkweighers and case packing for all three lines.', everyWeeks: 2, start: 3.6, trend: 0.05 },
      { name: 'Maintenance workshop', description: 'Workbenches, the parts crib and the tool wall.', everyWeeks: 2, start: 2.4, trend: 0.2 }
    ],
    // One question per category, asked in every area
    questions: [
      ['sort', 'Only the tools and materials needed for the current run are in the area.'],
      ['set_in_order', 'Every tool has a marked home and is in it.'],
      ['shine', 'Floors, guards and machine surfaces are free of dough, flour and oil.'],
      ['standardize', 'Cleaning and setup checklists are posted and up to date.'],
      ['sustain', 'Last audit\'s actions are closed.'],
      ['safety', 'Walkways and exits are clear and guards are in place.']
    ],
    recommendations: [
      'Shadow board for the mixer tools; flour bags off the floor.',
      'Re-post the wrapper changeover checklist; clear the pallet in the walkway.',
      'Label the parts crib shelves; return the loaner tools.'
    ]
  },

  // Safety incidents: [week, weekday, hour] in plant time, then the record
  safetyIncidents: [
    {
      when: [1, 2, 10], type: 'near_miss', status: 'closed', area: 'Line 2', location: 'Oven exit',
      description: 'A tray slid off the oven exit conveyor and fell next to an operator. Nobody was hurt.',
      immediateActions: 'Stopped the line and cleared the trays.', reporter: 'sup1',
      causes: ['struck_by'], rootCause: 'unsafe_condition', factors: ['equipment_maintenance'],
      findings: 'The side guide at the oven exit was loose.',
      actions: [['Tighten and pin the oven exit side guide', 'immediate', 'verified'], ['Add the side guide to the weekly oven PM', 'short_term', 'verified']],
      lesson: 'Check guides after every belt change.'
    },
    {
      when: [3, 1, 8], type: 'injury', status: 'closed', area: 'Line 1', location: 'Wrapper', individual: 'op1',
      description: 'Operator cut a finger on the wrapper film knife while clearing a misfeed.',
      immediateActions: 'First aid, line locked out, knife guard checked.', reporter: 'sup1',
      injury: { bodyParts: ['finger'], injuryTypes: ['laceration'], treatmentProvided: 'First aid in the plant', injurySide: 'right' },
      causes: ['caught_on'], rootCause: 'procedure_violation', factors: ['time_pressure'],
      findings: 'The misfeed was cleared without locking out the wrapper. The knife guard was in place.',
      actions: [['Refresher on lockout for clearing wrapper misfeeds', 'short_term', 'verified'], ['Add a misfeed clearing tool at each wrapper', 'long_term', 'completed']],
      witnesses: [['Ben Ito', true]], lesson: 'Lock out before reaching into the wrapper, even for a quick misfeed.'
    },
    {
      when: [5, 3, 22], type: 'hazard', status: 'closed', area: 'Packing hall', location: 'East exit',
      description: 'Pallets of film rolls stored in front of the east emergency exit.',
      immediateActions: 'Moved the pallets.', reporter: 'sup3',
      hazard: 'blocked_exit', causes: ['blocked_emergency_route'], rootCause: 'inadequate_procedure', factors: ['workplace_organization'],
      findings: 'No marked storage spot for film deliveries on night shift.',
      actions: [['Mark a film storage area away from the exit', 'short_term', 'verified']]
    },
    {
      when: [7, 4, 15], type: 'property_damage', status: 'action_required', area: 'Warehouse', location: 'Rack row C',
      description: 'A forklift clipped the end of rack row C while turning with a full pallet.',
      immediateActions: 'Unloaded the damaged bay and taped it off.', reporter: 'manager',
      damage: { equipmentInvolved: 'Rack row C, upright 4', damageExtent: 'moderate', productionImpact: 'None; one bay out of use.' },
      causes: ['collision'], rootCause: 'environmental_factor', factors: ['inadequate_lighting'],
      findings: 'The turn at the end of row C is dark since a light failed.',
      actions: [['Replace the failed light at row C', 'immediate', 'completed'], ['Install a rack end protector', 'short_term', 'in_progress'], ['Rack inspection by the supplier', 'long_term', 'pending']]
    },
    {
      when: [9, 2, 13], type: 'injury', status: 'monitored', area: 'Line 2', location: 'Oven', individual: 'tech3',
      description: 'Technician burned a forearm on the oven casing while adjusting the belt tracking.',
      immediateActions: 'Cooled the burn, first aid, reported to the supervisor.', reporter: 'tech3', sameAsReporter: true,
      injury: { bodyParts: ['arm'], injuryTypes: ['heat_burn'], treatmentProvided: 'First aid in the plant', injurySide: 'left' },
      causes: ['struck_against'], exposures: ['heat'], rootCause: 'ppe_issue', factors: ['equipment_maintenance'],
      findings: 'Heat sleeves were not at the oven. Belt tracking adjustments happen often while the oven belt is worn (see the Line 2 oven PM).',
      actions: [['Heat sleeves stored at each oven', 'immediate', 'verified'], ['Replace the Line 2 oven belt', 'short_term', 'completed']],
      witnesses: [['Priya Shah', false]]
    },
    {
      when: [10, 3, 9], type: 'environmental', status: 'closed', area: 'Maintenance workshop', location: 'Oil store',
      description: 'About 5 litres of hydraulic oil leaked from a drum onto the workshop floor.',
      immediateActions: 'Contained with spill pads; drum moved to the bunded store.', reporter: 'tech1',
      causes: ['storage_failure'], rootCause: 'inadequate_procedure', factors: ['workplace_organization'],
      findings: 'The drum was stored outside the bunded area.',
      actions: [['Keep all oil drums in the bunded store', 'immediate', 'verified']]
    },
    {
      when: [11, 1, 17], type: 'near_miss', status: 'under_investigation', area: 'Line 3', location: 'Mixer',
      description: 'The mixer bowl started to tilt while an operator was scraping it. The interlock should have stopped it.',
      immediateActions: 'Mixer locked out until the interlock is checked.', reporter: 'sup2',
      causes: ['malfunctioning_safety_device'], witnesses: [['Max Reyes', true], ['Zoe Park', true]]
    },
    {
      when: [12, 2, 11], type: 'hazard', status: 'reported', area: 'Line 2', location: 'Sink by the creamer',
      description: 'Water pooling on the floor by the creamer sink during sanitation.', reporter: 'op5',
      hazard: 'slip_hazard'
    }
  ],

  // ==================== PLANTED STORIES ====================
  // The engine adds these on top of the normal issues.
    // The checklist each changeover asks for as it starts (a check plan, services/checkService.js):
    // each step with its minutes and the steps it waits for
    changeoverChecklist: {
      name: 'Die change',
      steps: [
        { uid: 'stop', name: 'Stop the line and lock it out', minutes: 5 },
        { uid: 'clean', name: 'Clean the depositor and the belt', minutes: 15, after: ['stop'] },
        { uid: 'die', name: 'Swap the die', minutes: 15, after: ['stop'] },
        { uid: 'recipe', name: 'Set the recipe for the next product', minutes: 5, after: ['die'] },
        { uid: 'first', name: 'Check the first tray off the oven', minutes: 5, after: ['clean', 'recipe'] }
      ]
    },
  stories: {
    // A product being introduced, with a trial run of it planned next on one line
    introducing: { product: 'Oat Raisin Cookie', line: 'L1', number: 'TRIAL-01' },
    // The notes the shift that just ended handed over (models/ShiftHandover.js): for the
    // plant, for a line and for a trade, written by that shift's supervisor and technician
    handover: {
      plant: 'Line 2 ran slow for an hour after the oven alarm. Watch the first trays at start-up.',
      line: { line: 'L3', note: 'Choc Chip Die 3 is in. The first trays looked good.' },
      trade: { trade: 'Mechanical', note: 'The worn infeed guide on Line 2 is still in. Spares are on order.' }
    },
    // Actions open on the plant now (services/actionService.js), laid over the history.
    // due: days from today (negative is late); line: the line it hangs on, or none
    actions: [
      { what: 'Order two spare infeed guides for Line 2', owner: 'tech1', line: 'L2', due: 3 },
      { what: 'Walk third shift through the parts crib key procedure', owner: 'sup3', due: -2 },
      { what: 'Write the oven start-up steps for the first hour of a shift', owner: 'sup1', line: 'L2', due: 7 },
      { what: 'Label the allergen cleaning kit on Line 3', owner: 'quality', line: 'L3', doneDaysAgo: 5 },
      { what: 'Agree night access to the parts crib with the stores lead', owner: 'manager', due: -1 }
    ],
    // Each technician's trade: three mechanics, and one electrician who is on call every week
    trades: { tech1: 'Mechanical', tech2: 'Electrical', tech3: 'Mechanical', tech4: 'Mechanical' },
    // A problem one person fixes ("Who can fix what"): the Line 2 burner, Grace's, called in
    // from other shifts; one fix in six is someone else's
    oneFixer: { line: 'L2', problem: 'Burner flame out', person: 'tech2', keepEvery: 6 },
    // The worn infeed guide (the one-cause story) taken up as a PM task two days ago, on every line: the
    // PM Overview shows it added, and in four weeks whether the guide came back less
    pmTaken: {
      cause: 'worn_infeed_guide', lines: ['L1', 'L2', 'L3'], daysAgo: 2, by: 'manager',
      check: 'Infeed guides, weekly', task: 'measure the infeed guide for wear, replace it if grooved'
    },
    // Holds placed with no issue (a supplier's material, stock, a customer's complaint): two
    // still wait for a decision; the rest were dispositioned. They are not issues, so no
    // count of problems moves.
    placedHolds: [
      { source: 'supplier', hoursAgo: 26, title: 'Chocolate chips, supplier lot CC-2291: pieces of blue plastic found at goods-in',
        product: 'Chocolate chips (raw material)', amount: 40, unit: 'cases', where: 'Raw materials cage', lot: 'CC-2291', tag: 'QH-0931' },
      { source: 'other', line: 'L2', hoursAgo: 1, title: 'Line 2 packs since the last good checkweigher test: the scale may be reading high',
        product: 'Vanilla Sandwich Cookie', amount: 6, unit: 'pallets', where: 'Line 2 end of line', lot: 'L2-0604', tag: 'QH-0932' },
      { source: 'customer', hoursAgo: 24 * 16, title: 'Customer complaint: broken cookies in cases at the retailer\'s warehouse (ref RC-5531)',
        product: 'Double Chocolate Cookie', amount: 600, unit: 'cases', where: 'Finished goods cage, bay 3', lot: 'DC-1118', tag: 'QH-0924',
        dispositions: [['released', 552], ['scrap', 48]], dispositionHours: 30,
        notes: 'Opened 60 cases: breakage only in the bottom layer of pallets stacked four high. 48 cases scrapped; the rest released. Stacking limited to three high.' },
      { source: 'stock', hoursAgo: 24 * 33, title: 'Cases in the warehouse with last week\'s allergen label',
        product: 'Peanut Butter Cookie', amount: 120, unit: 'cases', where: 'Warehouse, aisle 4', lot: 'PB-1032', tag: 'QH-0911',
        dispositions: [['rework', 120]], dispositionHours: 20, notes: 'Relabelled all 120 cases with the current allergen label and checked each.' },
      { source: 'supplier', hoursAgo: 24 * 47, title: 'Flour, supplier lot FL-7710: moisture above the specification',
        product: 'Flour (raw material)', amount: 900, unit: 'kg', where: 'Raw materials cage', lot: 'FL-7710', tag: 'QH-0903',
        dispositions: [['returned_supplier', 900]], dispositionHours: 52, notes: 'Lab moisture 15.8% against 14.5% maximum. Returned to the supplier, who sent a replacement lot.' }
    ],
    // Problem-solving records (services/problemCaseService.js), laid over the history: none
    // is an issue. daysAgo counts back from now; steps say how many days after opening each
    // was done. calls: the fixes with this root cause (on these lines) in the window it
    // covers, or the issues of its problem on its line.
    problemSolving: [
      {
        kind: 'five_whys', title: 'The worn infeed guide is behind jams, misfeeds and crooked cookies on every line',
        problem: 'Product jam', cause: 'worn_infeed_guide', lines: ['L1', 'L2', 'L3'], callDays: 28,
        owner: 'manager', team: ['tech1', 'sup1', 'tech2'], daysAgo: 6, steps: { contain: 1, cause: 4 },
        containment: 'Guides adjusted at every jam; two spare guides on order for Line 2.',
        causeSays: 'Why do the products jam and drift? The infeed guide lets them turn. Why? Its face is grooved. Why? It is plastic and the trays rub it on every pass. Why is it not replaced? Nothing asks anyone to look at it until it fails, so it is adjusted at each jam instead.',
        changedCheck: 'Weekly infeed guide check on every line',
        actions: [
          { what: 'Try a hardened steel infeed guide on Line 3 and compare its wear after four weeks', owner: 'tech1', due: 10 },
          { what: 'Check whether the weekly guide check brought the jams down', owner: 'manager', due: 26 }
        ]
      },
      {
        kind: 'eight_d', title: 'Film break on the Line 3 wrapper keeps coming back', story: 'repeat', openedDaysBefore: 9,
        problem: 'Film break', line: 'L3', owner: 'sup2', team: ['tech3', 'op5'], confirmedBy: 'manager',
        causeSays: 'Why does the film break? It tears at the splice. Why there? The splice table sits about 3 mm out of line, so the splice reaches the wrapper skewed. Changing the roll hid it until the next splice.',
        changedOther: 'Splice table realigned and pinned; its alignment added to the wrapper changeover',
        closeNote: 'No film break on Line 3 since the splice table was realigned.'
      },
      {
        kind: 'eight_d', title: 'Customer complaint RC-5531: broken cookies in cases at the retailer', source: 'customer',
        from: 'Retailer distribution centre, ref RC-5531', hold: 'RC-5531', owner: 'quality', team: ['manager', 'sup1'],
        daysAgo: 16, steps: { contain: 1, cause: 6 },
        causeSays: 'Breakage only in the bottom layer of pallets stacked four high in our warehouse; the cases are rated for three.',
        changedOther: 'Finished goods stacked no more than three high; the warehouse layout marked',
        waitingOn: 'The retailer to confirm no more broken cases in their next two deliveries', waitingDays: 5
      }
    ],
    // Kaizens (models/Kaizen.js): one done with what it saved, one being put in place, one
    // approved and one idea. weeksAgo: when it was put forward.
    kaizens: [
      { title: 'Stage the die and the wash kit before the Line 3 allergen changeover', by: 'sup1', area: 'productivity', priority: 'high', weeksAgo: 7, status: 'completed',
        description: 'The PB to Choc Chip changeover on Line 3 waited on the die and the cleaning kit. Stage both at the line during the last hour of the PB run, and wash the depositor while the oven cools.',
        outcome: 'The allergen changeover from about 110 minutes to about 55.', saved: { what: 'About 55 minutes on each allergen changeover on Line 3', amount: 55, unit: 'minutes a changeover' }, votes: ['manager', 'sup1', 'tech1', 'op7'] },
      { title: 'A shadow board for the Line 2 wrapper change parts', by: 'op4', area: 'productivity', weeksAgo: 3, status: 'in_progress', owner: 'tech3', due: 12,
        description: 'The wrapper change parts sit in a box under the line, and some go missing. A shadow board by the wrapper shows what is there and what is not.',
        outcome: 'No searching for change parts at a wrapper changeover.', votes: ['sup2', 'op5'] },
      { title: 'Keep a spare igniter at each oven', by: 'tech4', area: 'cost', weeksAgo: 2, status: 'approved',
        description: 'Every second burner flame out waits while an igniter is fetched from stores. One sealed spare at each oven, logged when used.',
        outcome: 'Burner flame outs fixed without a trip to the stores.', votes: ['tech2', 'sup3'] },
      { title: 'Colour-code film rolls by width', by: 'op7', area: 'quality', weeksAgo: 0, status: 'pending',
        description: 'Two film widths look the same on the rack. A coloured core for each width, so the wrong roll is never loaded.',
        outcome: 'No wrong roll loaded on a wrapper.', votes: ['op8'] }
    ],
    // Controlled documents, written in the app (no file to store): the version in use, an
    // older one where there is, who must read it and who has
    documents: [
      { title: 'Die change standard work', category: 'sop', fromChecklist: true, versions: 2, mustRead: ['technician', 'supervisor'], readBy: ['tech1', 'tech2', 'tech3', 'sup1', 'sup2'], reviewInDays: 150,
        description: 'The steps of a die change on any line, in order, with their minutes.',
        overview: 'Follow these steps at every die change. The changeover\'s checklist asks for each of them.' },
      { title: 'Allergen changeover, Line 3', category: 'sop', lines: ['L3'], mustRead: ['technician', 'supervisor', 'quality_tech', 'operator'], readBy: ['quality', 'sup3', 'tech4', 'op7', 'op8'], reviewInDays: 60,
        description: 'Peanut butter to any other cookie on Line 3.',
        overview: 'Peanut butter is an allergen. Nothing else runs on Line 3 until quality releases the line.',
        steps: [
          ['Stage the next die and the wash kit', 'During the last hour of the PB run, bring the next die and the allergen wash kit to the line.'],
          ['Stop, lock out and empty the line', 'Run the line empty, stop it and lock it out. Bag the last PB product and label it.'],
          ['Full wash', 'Wash the mixer, depositor, belt and wrapper with the allergen kit. Nothing is blown down with air.'],
          ['Swab test', 'Swab the six marked points. Any positive swab: wash again.'],
          ['Quality release', 'Quality checks the swabs and signs the line off before the first tray.']
        ] },
      { title: 'Checkweigher calibration', category: 'maintenance', lines: ['L1', 'L2', 'L3'], mustRead: ['technician'], readBy: ['tech1', 'tech3'], reviewInDays: 20,
        description: 'Calibrating a checkweigher with the test weights.',
        overview: 'Calibrate at the start of each week, and whenever the scale is suspected of drifting.',
        steps: [
          ['Clean the scale', 'Stop the belt, clear crumbs from the weigh table and let it settle.'],
          ['Zero it', 'Zero the scale with nothing on it.'],
          ['Test weights', 'Run the 100 g and 200 g test weights through three times each. Each reading within 0.5 g.'],
          ['Record it', 'Note the readings on the line\'s PM check. Out of limits: calibrate, run again, and call quality if packs since the last good test may be wrong.']
        ] }
    ],
    // The plant's targets for its numbers (Operations > The plant's numbers)
    targets: { callsPerDay: 6, respondMedian: 12, fixMedian: 45, repeatPct: 10, heldPct: 60, openCalls: 5, tempFixes: 2, actionsLate: 0, holdsOpen: 2, pmOnTime: 90, changeoverMedian: 45 },
    // Story 2: Monday start-up. Extra issues (Poisson mean per line) in these hours of the
    // first shift on this weekday; problems are [problem, station, root cause, actions]
    startup: {
      weekday: 1, lines: ['L1', 'L2'], hours: [8, 9], extraIssues: 1.4,
      problems: [['Oven temperature low', 'oven', 'cold_start', ['preheated']], ['Dough too stiff', 'mixer', 'cold_start', ['adjusted_dough']]]
    },
    // Story 3: Line 2 oven breaks down while its PM is skipped (pmAreas skipWeeks); recovers
    // after the PM in week 11. perWeek: breakdowns per week; problems: [problem, cause, actions]
    pmBreakdowns: {
      line: 'L2', station: 'oven', perWeek: { 7: 4, 8: 6, 9: 7, 10: 9 },
      problems: [['Oven belt tracking off', 'oven_belt_wear', ['tensioned_belt']], ['Burner flame out', 'burner_fault', ['replaced_igniter']]]
    },
    // Story 4: metal detector reject and quality hold on Line 1, Tuesday of week 9
    qualityHold: {
      line: 'L1', week: 9, weekday: 2, hour: 10, station: 'metal', problem: 'Metal detector reject',
      product: 'Chocolate Chip Cookie', rootCause: 'worn_mixer_blade', actions: ['replaced_blade', 'added_pm_check'],
      respondMinutes: 4, fixMinutes: 95,
      cleanPoint: 'Last good metal detector test at 8:00 AM',
      holdTag: 'QH-0917', holdLocation: 'Finished goods cage, bay 2', holdQuantity: 1800,
      disposition: 'scrap', dispositionNotes: 'Scrapped: fragments found in 2 of 40 opened packs.',
      notes: 'Metal detector rejected 6 packs in 20 minutes. Fragments matched the Line 1 mixer blade, which had a chipped edge.'
    },
    // Smaller quality holds, so Quality Trends shows a trend and every kind of disposition.
    // Kept to Lines 2 and 3 and weeks 1 to 6, away from what Merlin's recorded answers
    // cover (Line 1's hold, weeks 8 to 11, underweight packs and film breaks). Ana works
    // days, so dispositionHours land her sign-off on a morning
    otherHolds: [
      {
        line: 'L2', week: 1, weekday: 3, hour: 14, station: 'wrapper', problem: 'Seal leak',
        rootCause: 'seal_jaw_heater', actions: ['replaced_heater'], respondMinutes: 6, fixMinutes: 50,
        notes: 'Packs leaking at the end seal. One heater in the end-seal jaw had failed, so the jaw ran about 25 °F cold.',
        cleanPoint: 'Last good seal squeeze test at 1:00 PM',
        holdTag: 'QH-0871', holdLocation: 'Finished goods cage, bay 1', holdQuantity: 2400,
        disposition: 'rework', dispositionHours: 18, dispositionNotes: 'Re-wrapped all 2,400 packs in new film overnight. Seal checks passed.'
      },
      {
        line: 'L3', week: 3, weekday: 4, hour: 11, station: 'oven', problem: 'Overbaked cookies',
        rootCause: 'oven_thermocouple', actions: ['replaced_thermocouple'], respondMinutes: 5, fixMinutes: 70,
        notes: 'Cookies coming out dark on the left of the belt. The zone 2 thermocouple read 20 °F low, so the burner ran hot.',
        cleanPoint: 'Last good color check at 10:00 AM',
        holdTag: 'QH-0882', holdLocation: 'Finished goods cage, bay 3', holdQuantity: 900,
        dispositions: [['released', 820], ['scrap', 80]], dispositionHours: 20,
        dispositionNotes: 'Sorted against the color standard: 820 packs released, 80 too dark were scrapped.'
      },
      {
        line: 'L3', week: 5, weekday: 2, hour: 13, station: 'wrapper', problem: 'Date code missing',
        rootCause: 'coder_head_clogged', actions: ['cleaned_coder'], respondMinutes: 8, fixMinutes: 25,
        notes: 'Blank date codes on the Line 3 wrapper. The coder print head was clogged with dried ink.',
        cleanPoint: 'Last pack with a good code about 30 packs back',
        notOnHold: 'Caught at the wrapper within about 30 packs. They were pulled and re-coded before casing, so nothing left the line.'
      },
      {
        line: 'L2', week: 6, weekday: 3, hour: 15, station: 'creamer', problem: 'Filling weight low',
        rootCause: 'creamer_pump_wear', actions: ['rebuilt_pump'], respondMinutes: 7, fixMinutes: 85,
        notes: 'Sandwich filling running light. The creamer pump seals were worn and it lost pressure.',
        cleanPoint: 'Last good filling weight check at 2:00 PM',
        holdTag: 'QH-0898', holdLocation: 'Finished goods cage, bay 2', holdQuantity: 1500,
        disposition: 'released', dispositionHours: 41,
        dispositionNotes: 'The lab re-weighed 60 samples. The filling was light, but every pack met its label weight. Released.'
      }
    ],
    // Issues happening as the plant loads, so the board has something going on
    liveIssues: [
      { line: 'L1', station: 'wrapper', problem: 'Wrapper misfeed', minutesAgo: 12, state: 'open' },
      { line: 'L3', station: 'depositor', problem: 'Product jam', minutesAgo: 25, state: 'open' },
      { line: 'L2', station: 'checkweigher', problem: 'Underweight pack', minutesAgo: 45, state: 'in_progress' },
      { line: 'L1', station: 'cooler', problem: 'Conveyor stopped', minutesAgo: 70, state: 'in_progress', waitingForParts: 'Conveyor motor fuse' }
    ],
    // The next three are laid over the finished history ("States laid over the history"
    // in engine.js): they change no time, cause or count.
    // Waits for parts inside a fix. On nights it is story 1's own wait: the parts crib is
    // locked, so every issue with the night note is waiting from that note on. On any
    // shift, every second igniter has to be fetched.
    partsWaits: [
      { nightWait: true },
      { problem: 'Burner flame out', cause: 'burner_fault', part: 'Igniter', every: 2 }
    ],
    // Temporary fixes, each on the latest fix on that line with that cause (and of that
    // problem, where one is named) at least daysAgo days old. Two are still in place (one
    // for about three weeks, one from the last few days), so the board, the Shift Report
    // and the line's history show them; one was made permanent the next working day.
    // Kept away from the worn infeed guide, the Line 2 oven and what Merlin's recorded
    // answers cover.
    temporaryFixes: [
      { line: 'L2', cause: 'sensor_dirty', daysAgo: 18,
        needs: 'A new sensor bracket. The cracked one is held with a cable tie.',
        comment: 'The sensor kept dropping out of line because its bracket is cracked. Cleaned and realigned it, and tied the bracket for now.' },
      { line: 'L3', problem: 'Product jam', cause: 'sensor_dirty', daysAgo: 1,
        needs: 'A new cable for the jam sensor. Its connector is cracked and taped.',
        comment: 'The jam sensor kept cutting out: its connector is cracked. Cleaned the sensor and taped the connector to get running.' },
      { line: 'L2', cause: 'sensor_dirty', daysAgo: 1, madePermanentAfterDays: 1,
        needs: 'A new sensor. Its lens is scratched and it only reads through one clean spot.',
        comment: 'The sensor lens is scratched. Cleaned it and turned the sensor so it reads through the good part of the lens.' }
    ],
    // A fix recorded wrong and corrected the next working day; the first version stays
    // under it. The latest fix of the worn guide on Line 1, so it is near the top of that
    // line's history: the technician first put it down to the sensor
    correctedFixes: [
      { line: 'L1', cause: 'worn_infeed_guide', daysAgo: 1,
        wasCause: 'sensor_dirty', wasActions: ['cleaned_sensor'],
        reason: 'The sensor was clean. The infeed guide is worn again and let the product drift.' }
    ],
    // Story 6: film break on the Line 3 wrapper keeps coming back until week 10. Its
    // everyday issues on that line come only from here.
    repeatProblem: {
      line: 'L3', station: 'wrapper', problem: 'Film break', everyDays: 4, untilWeek: 10,
      fixMinutes: 15, finalFixMinutes: 90, againNote: 'Film broke again',
      wrongCause: 'film_roll_defect', wrongActions: ['changed_film'], wrongFix: 'Changed the film roll',
      rightCause: 'film_splice_misaligned', rightActions: ['realigned_splice'], rightFix: 'Realigned the splice table',
      finalNote: 'The break is always at the splice. The splice table is out of line by about 3 mm.'
    }
  },

  // ==================== MERLIN ====================
  // The demo site never calls an AI. Its Merlin page offers these questions with answers
  // recorded once by simulator/recordMerlin.js (saved in cookie.merlin.json). Visitors
  // share the plant, so each question is about something they can't change: completed
  // weeks, past fixes, the team and the stories, not what's open or due right now.
  merlinQuestions: [
    'Line 2 has an underweight pack on the checkweigher. What fixed it before?',
    'How did last week compare with the week before?',
    'Which line and station had the most problems in the last 4 full weeks?',
    'Why does the film break on Line 3 keep coming back?',
    'Tell me about the quality hold on Line 1. What happened and what was done?',
    'Who is on the maintenance team, and which shifts do they cover?'
  ],

  knowledge: [
    {
      key: 'plant_operations',
      title: 'Plant Operations Overview',
      category: 'operations',
      content: `StaySolved Cookie Co. is a cookie bakery with three lines. Each line runs: mixer, depositor (forms the dough pieces with a die), tunnel oven, cooling conveyor, metal detector, flow wrapper and checkweigher. Line 2 also has a creamer for sandwich cookies.

Line 1 makes chocolate chip and double chocolate cookies. Line 2 makes vanilla and chocolate sandwich cookies. Line 3 makes peanut butter and chocolate chip cookies; peanut is an allergen, so a change from peanut butter to anything else needs a full wet clean and a swab test before restart.

The plant runs Monday to Friday on three shifts. Nights have one maintenance technician for all three lines. The parts crib is locked at night.

A recipe is the saved oven temperature, bake time, dough piece weight and oven belt speed for one line and die.`
    },
    {
      key: 'org_structure',
      title: 'Organizational Structure',
      category: 'organization',
      content: `Plant manager: Maria Lopez. Shift supervisors: Dan Brooks (first), Priya Shah (second), Tom Ward (third). Maintenance technicians: Luis Ortega and Grace Kim (first), Sam Patel (second), Ray Nolan (third). Quality technician: Ana Silva (first). Operators report problems on the line's tablet; technicians respond and resolve with a root cause.`
    }
  ]
};
