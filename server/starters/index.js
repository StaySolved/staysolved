// server/starters/index.js
// The five starter sets (the five ways of running a plant
// the app serves). Each is a plant configuration file of this app (services/configFileService.js)
// that holds only what helps a new plant of that kind start: its words, a first list of
// problems, root causes and actions taken, its kinds of changeover, the checklist a
// changeover asks for, and a start-of-shift check. It is set beside what the plant has and
// brought in like any other file (Plant Settings > The configuration as a file), so it adds
// to the plant and never takes anything away. Everything in it is a starting point the plant
// changes; none of it says what a plant of that kind must do.

const { KIND, VERSION } = require('../services/configFileService');

// A word in English and Spanish: { singular, plural } each
const word = (singular, plural, esSingular, esPlural) => ({ en: { singular, plural }, es: { singular: esSingular, plural: esPlural } });
// An entry of a list, a problem, or a kind of changeover, in English and Spanish
const entry = (key, name, es) => ({ key, name, names: { es } });
// A step of a check: a pass or fail, with its minutes and the steps it waits for (by key)
const step = (key, name, es, minutes, after) => ({ key, name, names: { es }, type: 'pass_fail', required: true, ...(minutes && { minutes }), ...(after && { after }) });

/** A starter set as a configuration file */
function fileOf(set) {
  const terminology = Object.fromEntries(Object.entries(set.words).map(([key, one]) => [key, one.en]));
  const terminologyNames = { es: Object.fromEntries(Object.entries(set.words).map(([key, one]) => [key, one.es])) };
  const list = (key, name, entries) => ({ key, name, own: false, entries: entries.map((one, order) => ({ ...one, order, isActive: true })) });
  return {
    kind: KIND,
    version: VERSION,
    plantName: '',
    starter: set.key,
    settings: { terminology, terminologyNames },
    lists: [
      list('root_causes', 'Root causes', set.rootCauses),
      list('actions_taken', 'Actions taken', set.actions),
      // A kind of check of its own for the start of a shift (6S's audits and PM are kinds of their own too)
      { key: 'check_kinds', name: 'Kinds of check', own: false, entries: [{ ...entry('start_of_shift', 'Start-of-shift check', 'Chequeo de inicio de turno'), order: 10, isActive: true }] }
    ],
    problems: set.problems.map(([name, es, quality]) => ({ name, names: { es }, quality: quality === true, isActive: true })),
    changeoverKinds: set.changeoverKinds.map(([name, es, kind], order) => ({ name, names: { es }, kind, order })),
    checks: [
      { name: set.changeover.name, names: { es: set.changeover.es }, kind: 'changeover', place: '', needs: '', fields: set.changeover.steps, when: { event: 'changeover', every: null, count: 1, whileRunning: false }, roles: [], onFail: 'nothing', secondPerson: set.changeover.secondPerson === true, isActive: true },
      { name: 'Start-of-shift check', names: { es: 'Chequeo de inicio de turno' }, kind: 'start_of_shift', place: '', needs: '', fields: set.startOfShift, when: { every: 'shift', event: null, count: 1, whileRunning: true }, roles: [], onFail: 'action', isActive: true }
    ]
  };
}

const SETS = [
  {
    key: 'tooling_lines',
    name: 'Lines with swapped tooling',
    names: { es: 'Líneas con herramental que se cambia' },
    says: 'Presses, moulding, die cutting, depositing: a line that runs one tool at a time and changes it between products.',
    saysEs: 'Prensas, moldeo, troquelado, dosificado: una línea que trabaja con una herramienta a la vez y la cambia entre productos.',
    words: {
      line: word('Line', 'Lines', 'Línea', 'Líneas'),
      tooling: word('Tool', 'Tools', 'Herramienta', 'Herramientas'),
      product: word('Part', 'Parts', 'Pieza', 'Piezas'),
      station: word('Station', 'Stations', 'Estación', 'Estaciones')
    },
    problems: [['Line stopped', 'Línea parada'], ['Part stuck in the tool', 'Pieza atorada en la herramienta'], ['Material jam', 'Atasco de material'], ['Sensor fault', 'Falla de sensor'], ['Part out of spec', 'Pieza fuera de especificación', true], ['Leak or spill', 'Fuga o derrame']],
    rootCauses: [entry('worn_tool', 'Worn tool', 'Herramienta desgastada'), entry('material_out_of_spec', 'Material out of spec', 'Material fuera de especificación'), entry('wrong_setting', 'Wrong setting', 'Ajuste equivocado'), entry('sensor_dirty', 'Sensor dirty or misaligned', 'Sensor sucio o desalineado'), entry('pm_not_done', 'PM not done', 'Mantenimiento preventivo no hecho')],
    actions: [entry('changed_tool', 'Changed the tool', 'Se cambió la herramienta'), entry('adjusted_setting', 'Adjusted the setting', 'Se ajustó el parámetro'), entry('cleaned', 'Cleaned it', 'Se limpió'), entry('replaced_part', 'Replaced a part', 'Se reemplazó una pieza'), entry('reset_fault', 'Reset the fault', 'Se restableció la falla')],
    changeoverKinds: [['Tool change', 'Cambio de herramienta', 'between'], ['Material change', 'Cambio de material', 'inside']],
    changeover: {
      name: 'Tool change', es: 'Cambio de herramienta',
      steps: [step('lock_out', 'Lock out the line', 'Bloquear la línea', 5), step('tool_out', 'Take the last tool out', 'Sacar la herramienta anterior', 15, ['lock_out']), step('tool_in', 'Set the next tool', 'Montar la siguiente herramienta', 20, ['tool_out']), step('settings', 'Load its settings', 'Cargar sus ajustes', 5, ['tool_in']), step('first_part', 'Check the first part', 'Revisar la primera pieza', 5, ['settings'])]
    },
    startOfShift: [step('guards', 'Guards in place', 'Guardas en su lugar'), step('tool_clean', 'Tool clean and undamaged', 'Herramienta limpia y sin daño'), step('lube', 'Lubrication level right', 'Nivel de lubricación correcto')]
  },
  {
    key: 'assembly_cells',
    name: 'Assembly lines and cells',
    names: { es: 'Líneas y celdas de ensamble' },
    says: 'People building a product station by station, with fixtures, torque tools and parts at each station.',
    saysEs: 'Personas que arman un producto estación por estación, con fijaciones, herramientas de torque y piezas en cada estación.',
    words: {
      line: word('Cell', 'Cells', 'Celda', 'Celdas'),
      tooling: word('Fixture', 'Fixtures', 'Fijación', 'Fijaciones'),
      product: word('Model', 'Models', 'Modelo', 'Modelos'),
      station: word('Station', 'Stations', 'Estación', 'Estaciones')
    },
    problems: [['Part missing at the station', 'Falta pieza en la estación'], ['Wrong part', 'Pieza equivocada'], ['Fixture jam', 'Atasco de la fijación'], ['Torque tool fault', 'Falla de la herramienta de torque'], ['Unit failed test', 'Unidad falló la prueba', true], ['Damaged part', 'Pieza dañada', true]],
    rootCauses: [entry('parts_not_replenished', 'Parts not replenished', 'No se resurtieron las piezas'), entry('wrong_part_delivered', 'Wrong part delivered', 'Se entregó la pieza equivocada'), entry('fixture_worn', 'Worn fixture', 'Fijación desgastada'), entry('tool_out_of_calibration', 'Tool out of calibration', 'Herramienta fuera de calibración'), entry('instruction_unclear', 'Work instruction unclear', 'Instrucción de trabajo poco clara')],
    actions: [entry('refilled_parts', 'Refilled the parts', 'Se resurtieron las piezas'), entry('swapped_fixture', 'Swapped the fixture', 'Se cambió la fijación'), entry('recalibrated_tool', 'Recalibrated the tool', 'Se recalibró la herramienta'), entry('reworked_unit', 'Reworked the unit', 'Se retrabajó la unidad'), entry('showed_the_step', 'Showed the operator the step', 'Se mostró el paso al operador')],
    changeoverKinds: [['Model change', 'Cambio de modelo', 'between']],
    changeover: {
      name: 'Model change', es: 'Cambio de modelo',
      steps: [step('clear', 'Clear the last model\'s parts', 'Retirar las piezas del modelo anterior', 10), step('fixtures', 'Set the fixtures', 'Montar las fijaciones', 15, ['clear']), step('instructions', 'Put up the work instructions', 'Colocar las instrucciones de trabajo', 5, ['clear']), step('first_unit', 'Check the first unit', 'Revisar la primera unidad', 10, ['fixtures', 'instructions'])]
    },
    startOfShift: [step('torque', 'Torque tools checked', 'Herramientas de torque revisadas'), step('parts', 'Parts at every station', 'Piezas en cada estación'), step('first_unit', 'First unit checked', 'Primera unidad revisada')]
  },
  {
    key: 'filling_packaging',
    name: 'Filling and packaging',
    names: { es: 'Llenado y empaque' },
    says: 'Fillers, cappers, labellers, cartoners and case packers in a row, changed over between sizes and flavours.',
    saysEs: 'Llenadoras, tapadoras, etiquetadoras, encartonadoras y empacadoras en fila, que se cambian entre tamaños y sabores.',
    words: {
      line: word('Line', 'Lines', 'Línea', 'Líneas'),
      tooling: word('Change part', 'Change parts', 'Pieza de cambio', 'Piezas de cambio'),
      product: word('SKU', 'SKUs', 'SKU', 'SKU'),
      station: word('Machine', 'Machines', 'Máquina', 'Máquinas')
    },
    problems: [['Jam at the infeed', 'Atasco en la entrada'], ['Label misfeed', 'Etiqueta mal alimentada'], ['Fill weight off', 'Peso de llenado fuera', true], ['Seal not holding', 'Sello que no sella', true], ['Film or splice break', 'Ruptura de película o empalme'], ['Date code wrong or missing', 'Código de fecha mal o ausente', true]],
    rootCauses: [entry('guide_out_of_place', 'Guide out of place', 'Guía fuera de lugar'), entry('label_roll', 'Label roll or splice', 'Rollo o empalme de etiqueta'), entry('filler_drift', 'Filler drifted', 'La llenadora se desajustó'), entry('seal_temperature', 'Seal temperature off', 'Temperatura de sellado fuera'), entry('wrong_change_part', 'Wrong change part', 'Pieza de cambio equivocada')],
    actions: [entry('cleared_jam', 'Cleared the jam', 'Se despejó el atasco'), entry('reset_guide', 'Reset the guide', 'Se reajustó la guía'), entry('recalibrated_filler', 'Recalibrated the filler', 'Se recalibró la llenadora'), entry('changed_roll', 'Changed the roll', 'Se cambió el rollo'), entry('set_temperature', 'Set the temperature', 'Se ajustó la temperatura')],
    changeoverKinds: [['Size change', 'Cambio de tamaño', 'between'], ['Flavour change', 'Cambio de sabor', 'between'], ['Wash-down', 'Lavado', 'inside']],
    changeover: {
      name: 'Size change', es: 'Cambio de tamaño',
      steps: [step('clear', 'Clear the line of the last SKU\'s packaging', 'Retirar de la línea el empaque del SKU anterior', 10), step('change_parts', 'Swap the change parts', 'Cambiar las piezas de cambio', 20, ['clear']), step('set_machines', 'Set the filler and the labeller', 'Ajustar la llenadora y la etiquetadora', 10, ['change_parts']), step('first_case', 'Check the first case', 'Revisar la primera caja', 5, ['set_machines'])]
    },
    startOfShift: [step('weights', 'Fill weights checked', 'Pesos de llenado revisados'), step('date_code', 'Date code right', 'Código de fecha correcto'), step('detector', 'Metal detector tested', 'Detector de metales probado')]
  },
  {
    key: 'batch_kitchens',
    name: 'Batch kitchens and mix rooms',
    names: { es: 'Cocinas por lotes y cuartos de mezcla' },
    says: 'Mixers, kettles and tanks that make one batch of a recipe at a time, cleaned between allergens and recipes.',
    saysEs: 'Mezcladoras, marmitas y tanques que hacen un lote de una receta a la vez, limpiados entre alérgenos y recetas.',
    words: {
      line: word('Mixer', 'Mixers', 'Mezcladora', 'Mezcladoras'),
      tooling: word('Vessel', 'Vessels', 'Recipiente', 'Recipientes'),
      product: word('Recipe', 'Recipes', 'Receta', 'Recetas'),
      station: word('Unit', 'Units', 'Unidad', 'Unidades')
    },
    problems: [['Batch out of spec', 'Lote fuera de especificación', true], ['Wrong ingredient or amount', 'Ingrediente o cantidad equivocada', true], ['Temperature off', 'Temperatura fuera'], ['Mixer stopped', 'Mezcladora parada'], ['Scale not reading right', 'Báscula que no pesa bien'], ['Pump or valve fault', 'Falla de bomba o válvula']],
    rootCauses: [entry('weighed_wrong', 'Weighed wrong', 'Se pesó mal'), entry('temperature_control', 'Temperature control off', 'Control de temperatura fuera'), entry('mixing_time', 'Mixing time off', 'Tiempo de mezclado fuera'), entry('not_clean', 'Equipment not clean', 'Equipo no limpio'), entry('scale_out_of_calibration', 'Scale out of calibration', 'Báscula fuera de calibración')],
    actions: [entry('reweighed', 'Reweighed it', 'Se volvió a pesar'), entry('adjusted_temperature', 'Adjusted the temperature', 'Se ajustó la temperatura'), entry('recleaned', 'Cleaned it again', 'Se volvió a limpiar'), entry('recalibrated_scale', 'Recalibrated the scale', 'Se recalibró la báscula'), entry('held_batch', 'Held the batch', 'Se retuvo el lote')],
    changeoverKinds: [['Allergen clean', 'Limpieza de alérgenos', 'between'], ['Recipe change', 'Cambio de receta', 'between']],
    changeover: {
      name: 'Allergen clean', es: 'Limpieza de alérgenos', secondPerson: true,
      steps: [step('remove', 'Remove the last recipe\'s ingredients', 'Retirar los ingredientes de la receta anterior', 10), step('wash', 'Wash and rinse', 'Lavar y enjuagar', 30, ['remove']), step('swab', 'Swab test passed', 'Prueba de hisopo aprobada', 10, ['wash']), step('ready', 'Area ready for the next recipe', 'Área lista para la siguiente receta', 5, ['swab'])]
    },
    startOfShift: [step('scales', 'Scales checked with a test weight', 'Básculas revisadas con una pesa de prueba'), step('thermometers', 'Thermometers checked', 'Termómetros revisados'), step('area_clean', 'Area clean', 'Área limpia')]
  },
  {
    key: 'machine_shops',
    name: 'Machine and fabrication shops',
    names: { es: 'Talleres de maquinado y fabricación' },
    says: 'CNC machines, saws, brakes and welders, each set up for a part number and run in small batches.',
    saysEs: 'Máquinas CNC, sierras, dobladoras y soldadoras, cada una preparada para un número de parte y en lotes pequeños.',
    words: {
      line: word('Machine', 'Machines', 'Máquina', 'Máquinas'),
      tooling: word('Fixture', 'Fixtures', 'Fijación', 'Fijaciones'),
      product: word('Part number', 'Part numbers', 'Número de parte', 'Números de parte'),
      station: word('Station', 'Stations', 'Estación', 'Estaciones')
    },
    problems: [['Machine alarm', 'Alarma de la máquina'], ['Part out of tolerance', 'Pieza fuera de tolerancia', true], ['Tool broke', 'Se rompió la herramienta'], ['Program will not run', 'El programa no corre'], ['Chips or coolant problem', 'Problema de viruta o refrigerante'], ['Weld defect', 'Defecto de soldadura', true]],
    rootCauses: [entry('tool_wear', 'Tool wear', 'Desgaste de herramienta'), entry('wrong_offset', 'Wrong offset', 'Compensación equivocada'), entry('program_error', 'Program error', 'Error de programa'), entry('material_hardness', 'Material out of spec', 'Material fuera de especificación'), entry('fixture_loose', 'Fixture loose', 'Fijación floja')],
    actions: [entry('changed_insert', 'Changed the insert', 'Se cambió el inserto'), entry('corrected_offset', 'Corrected the offset', 'Se corrigió la compensación'), entry('corrected_program', 'Corrected the program', 'Se corrigió el programa'), entry('reclamped', 'Clamped it again', 'Se volvió a sujetar'), entry('scrapped_part', 'Scrapped the part', 'Se desechó la pieza')],
    changeoverKinds: [['Setup', 'Preparación', 'between']],
    changeover: {
      name: 'Setup', es: 'Preparación',
      steps: [step('program', 'Load the program', 'Cargar el programa', 5), step('fixture', 'Set the fixture', 'Montar la fijación', 15, ['program']), step('tools', 'Set the tools and offsets', 'Montar las herramientas y compensaciones', 15, ['fixture']), step('first_article', 'Check the first article', 'Revisar la primera pieza', 10, ['tools'])]
    },
    startOfShift: [step('coolant', 'Coolant level right', 'Nivel de refrigerante correcto'), step('chips', 'Chip conveyor clear', 'Transportador de viruta despejado'), step('way_lube', 'Way lube level right', 'Nivel de lubricante de guías correcto')]
  }
];

/** The sets, as a person picks one: key, name, what it is for */
const list = () => SETS.map(set => ({ key: set.key, name: set.name, names: set.names, says: set.says, saysNames: { es: set.saysEs } }));

/** One set as a configuration file, or null where there is none by that key */
const file = key => {
  const set = SETS.find(one => one.key === key);
  return set ? fileOf(set) : null;
};

module.exports = { list, file, KEYS: SETS.map(set => set.key) };
