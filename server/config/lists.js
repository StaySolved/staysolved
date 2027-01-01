// config/lists.js
// The lists the app declares: each vocabulary a plant may put in its own
// words. services/listService.js reads this; a list is added here and nowhere else.
//
//   name       what the set-up page calls the list
//   module     the module it belongs to: the list is offered while that module is on
//   manage     the permission that changes it (default: MANAGE_PLANT_SETTINGS)
//   meanings   the fixed meanings an entry can have, where numbers depend on the list:
//              { key: 'what it counts as, in words' }. The plant names its entries; each
//              still counts as one of these. An entry of such a list must have one.
//   starter    what a new plant starts with: [{ key, name, names?, means? }]. A starter
//              entry's key is what older records and the code know it by.
//   uses       async (entry) => how many records use it (it is switched off, not removed,
//              while any does)
//   always     entries every plant has, added to a list that has entries already: the
//              plant names them and can switch them off, never remove them [{ key, name, names? }]
//
// The app's own lists are declared here. The plant's own lists are not
// declared: they are PlantList records.

const issues = filter => require('../models/Issue').countDocuments(filter);

module.exports = {
  // Why a problem happened, picked when an issue is resolved. Issues store the entry's key.
  root_causes: {
    name: 'Root causes',
    manage: 'MANAGE_RESOLUTION_OPTIONS',
    // A fix whose cause nobody knows yet: the charts count it apart from the causes, and
    // "Correct the fix" names the cause once it is found (services/issueAnalyticsService.js)
    always: [{ key: 'not_known', name: 'Not known yet', names: { es: 'Aún no se sabe' } }],
    uses: entry => issues({ $or: [{ 'resolution.rootCause': entry.key }, { 'resolution.corrections.rootCause': entry.key }] })
  },

  // What was done about it, picked when an issue is resolved (several can be)
  actions_taken: {
    name: 'Actions taken',
    manage: 'MANAGE_RESOLUTION_OPTIONS',
    uses: entry => issues({ $or: [{ 'resolution.actionsTaken': entry.key }, { 'resolution.corrections.actionsTaken': entry.key }] })
  },

  // Why an issue is set aside for a long-term action. An issue stores the entry's id.
  long_term_reasons: {
    name: 'Reasons to set an issue aside',
    manage: 'MANAGE_LINES',
    uses: entry => issues({ $or: [{ 'deferral.reason': entry._id }, { 'deferral.history.reason': entry._id }] })
  },

  // The kinds of check. PM, audits, changeover checklists and inspection checks are the
  // ones the app starts with; a plant names its own beside them (calibration).
  check_kinds: {
    name: 'Kinds of check',
    manage: 'MANAGE_CHECKS',
    // A gauge's calibration, under its own name: a check of this kind at a gauge says when the
    // gauge is due, and a check that names the gauge says when it is overdue
    always: [{ key: 'calibration', name: 'Calibration', names: { es: 'Calibración' } }],
    starter: [
      { key: 'pm', name: 'Preventive maintenance', names: { es: 'Mantenimiento preventivo' } },
      { key: 'audit', name: 'Audit', names: { es: 'Auditoría' } },
      { key: 'changeover', name: 'Changeover checklist', names: { es: 'Lista de cambio' } },
      { key: 'inspection', name: 'Inspection check', names: { es: 'Chequeo de inspección' } }
    ],
    uses: entry => require('../models/CheckPlan').countDocuments({ kind: entry.key })
  },

  // What happens to held product. A plant names its dispositions; each still counts as one
  // of the meanings, which is what the quality numbers add up.
  dispositions: {
    name: 'Dispositions',
    module: 'quality',
    manage: 'APPROVE_QUALITY_HOLD',
    meanings: {
      scrapped: 'scrapped',
      reworked: 'reworked',
      sorted: 'sorted and inspected',
      released: 'released',
      concession: 'released under a concession',
      downgraded: 'downgraded',
      returned: 'returned to the supplier'
    },
    starter: [
      { key: 'scrap', name: 'Scrap', names: { es: 'Desecho' }, means: 'scrapped' },
      { key: 'rework', name: 'Rework', names: { es: 'Retrabajo' }, means: 'reworked' },
      { key: 'sort_inspect', name: 'Sort & Inspect', names: { es: 'Seleccionar e inspeccionar' }, means: 'sorted' },
      { key: 'released', name: 'Release', names: { es: 'Liberar' }, means: 'released' },
      { key: 'returned_supplier', name: 'Return to Supplier', names: { es: 'Devolver al proveedor' }, means: 'returned' }
    ],
    uses: entry => require('../models/Hold').countDocuments({ $or: [{ 'disposition.status': entry.key }, { 'productDispositions.dispositions.status': entry.key }] })
  },

  // The units a quantity is counted in (a hold's product: 1,200 pieces, 40 cases). A hold
  // stores the entry's key.
  // What an amount is counted in: a hold's quantity, a purchase request's items
  units: {
    name: 'Units',
    starter: [
      { key: 'pieces', name: 'pieces', names: { es: 'piezas' } },
      { key: 'cases', name: 'cases', names: { es: 'cajas' } },
      { key: 'pallets', name: 'pallets', names: { es: 'tarimas' } },
      { key: 'kg', name: 'kg', names: { es: 'kg' } },
      { key: 'lb', name: 'lb', names: { es: 'lb' } },
      { key: 'each', name: 'each', names: { es: 'cada uno' } }
    ],
    uses: async entry => (await require('../models/Hold').countDocuments({ 'quantity.unit': entry.key }))
      + (await require('../models/PurchaseRequest').countDocuments({ 'items.unit': entry.key }))
  },
  // The kinds of problem-solving record (a complaint, a 5 Whys, an 8D). Each carries its own
  // questions and how many days each step has: contained, cause found, closed
  // (services/problemCaseService.js). Days of 0 mean the step has no day.
  problem_solving_kinds: {
    name: 'Kinds of problem solving',
    module: 'problem_solving',
    manage: 'MANAGE_PROBLEM_SOLVING',
    starter: [
      { key: 'five_whys', name: '5 Whys', names: { es: '5 porqués' }, extra: { fields: [], days: { contain: 1, cause: 7, close: 30 } } },
      { key: 'eight_d', name: '8D', names: { es: '8D' }, extra: { fields: [], days: { contain: 1, cause: 10, close: 60 } } },
      { key: 'complaint', name: 'Customer complaint', names: { es: 'Queja de cliente' }, extra: { fields: [], days: { contain: 1, cause: 10, close: 30 } } }
    ],
    extra: (sent, was) => {
      const days = {};
      for (const step of ['contain', 'cause', 'close']) {
        const value = sent?.days?.[step] ?? was?.days?.[step] ?? 0;
        const number = Number(value);
        if (!Number.isInteger(number) || number < 0 || number > 365) throw require('../utils/APIError').APIError.validation('A step has 0 to 365 days');
        days[step] = number;
      }
      const fields = sent?.fields !== undefined ? require('../services/fieldService').fieldsFrom(sent.fields, was?.fields || []) : (was?.fields || []);
      return { fields, days };
    },
    uses: entry => require('../models/ProblemCase').countDocuments({ kind: entry.key })
  },

  // The kinds of launch (a new product, a new tool, a tool from another plant, an engineering
  // change, a rebuilt machine). Each carries its stages, in order, each with its readiness
  // lines, and the functions that sign each stage (keys of "launch_functions")
  // (services/launchService.js)
  launch_kinds: {
    name: 'Kinds of launch',
    module: 'launches',
    manage: 'MANAGE_LAUNCHES',
    starter: [
      { key: 'new_product', name: 'A new product', names: { es: 'Un producto nuevo' }, extra: { stages: [
        { key: 'plan', name: 'Plan', lines: ['The drawing and the customer\'s requirements are attached', 'The settings are written'] },
        { key: 'trial', name: 'Trial runs', lines: ['The checks for it are written', 'The crew is trained'] },
        { key: 'release', name: 'Release', lines: ['The customer approved it'] }
      ], functions: ['production', 'quality', 'engineering'] } },
      { key: 'new_tool', name: 'A new tool', names: { es: 'Una herramienta nueva' }, extra: { stages: [
        { key: 'trial', name: 'Trial runs', lines: ['The tool is in the plant\'s tree', 'Its PM is written'] },
        { key: 'release', name: 'Release', lines: [] }
      ], functions: ['production', 'maintenance', 'quality'] } },
      { key: 'engineering_change', name: 'An engineering change', names: { es: 'Un cambio de ingeniería' }, extra: { stages: [
        { key: 'change', name: 'The change', lines: ['The documents are revised'] },
        { key: 'release', name: 'Release', lines: [] }
      ], functions: ['engineering', 'quality'] } }
    ],
    extra: (sent, was) => {
      const { APIError } = require('../utils/APIError');
      const text = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '');
      const stagesIn = sent?.stages !== undefined ? sent.stages : was?.stages || [];
      if (!Array.isArray(stagesIn) || !stagesIn.length || stagesIn.length > 12) throw APIError.validation('A kind of launch has 1 to 12 stages');
      const keys = new Set();
      const stages = stagesIn.map((stage, index) => {
        const name = text(stage?.name, 80);
        if (!name) throw APIError.validation('Each stage needs a name');
        let key = text(stage.key, 50).toLowerCase().replace(/[^a-z0-9_]/g, '_') || `stage_${index + 1}`;
        while (keys.has(key)) key = `${key}_${index + 1}`;
        keys.add(key);
        const lines = (Array.isArray(stage.lines) ? stage.lines : []).map(line => text(line, 200)).filter(Boolean).slice(0, 40);
        return { key, name, lines };
      });
      const functions = (sent?.functions !== undefined ? sent.functions : was?.functions || []).map(one => text(one, 50)).filter(Boolean);
      if (!functions.length) throw APIError.validation('Say which functions sign a stage');
      return { stages, functions };
    },
    uses: entry => require('../models/Launch').countDocuments({ kind: entry.key })
  },
  // The functions that sign a launch's stages
  launch_functions: {
    name: 'Functions that sign a launch',
    module: 'launches',
    manage: 'MANAGE_LAUNCHES',
    starter: [
      { key: 'production', name: 'Production', names: { es: 'Producción' } },
      { key: 'quality', name: 'Quality', names: { es: 'Calidad' } },
      { key: 'maintenance', name: 'Maintenance', names: { es: 'Mantenimiento' } },
      { key: 'engineering', name: 'Engineering', names: { es: 'Ingeniería' } },
      { key: 'safety', name: 'Safety', names: { es: 'Seguridad' } }
    ],
    uses: entry => require('../models/Launch').countDocuments({ 'stages.signoffs.function': entry.key })
  },

  // HR's leave types (services/leaveService.js). What each is, in its extra: paid or not;
  // counted against a balance or not; a limit by year or by event (hours); whether it needs
  // approving; the smallest piece taken (an hour, half a shift, a shift); the code payroll
  // knows it by; and whether a supervisor sees the type or only "off".
  leave_types: {
    name: 'Leave types',
    module: 'hr',
    manage: 'MANAGE_LEAVE',
    starter: [
      { key: 'vacation', name: 'Vacation', names: { es: 'Vacaciones' }, extra: { paid: true, balance: true, limit: null, approval: true, smallest: 'half_shift', payCode: 'VAC', supervisorSees: 'type' } },
      { key: 'sick', name: 'Sick', names: { es: 'Enfermedad' }, extra: { paid: true, balance: true, limit: null, approval: false, smallest: 'hour', payCode: 'SICK', supervisorSees: 'off' } },
      { key: 'personal', name: 'Personal', names: { es: 'Personal' }, extra: { paid: true, balance: true, limit: null, approval: true, smallest: 'hour', payCode: 'PERS', supervisorSees: 'off' } },
      { key: 'unpaid', name: 'Unpaid', names: { es: 'Sin goce de sueldo' }, extra: { paid: false, balance: false, limit: null, approval: true, smallest: 'shift', payCode: 'UNP', supervisorSees: 'type' } }
    ],
    extra: (sent, was) => {
      const { APIError } = require('../utils/APIError');
      const value = key => (sent && sent[key] !== undefined ? sent[key] : was?.[key]);
      const yes = key => value(key) === true;
      const smallest = value('smallest') || 'hour';
      if (!['hour', 'half_shift', 'shift'].includes(smallest)) throw APIError.validation('The smallest piece is an hour, half a shift or a shift');
      const sees = value('supervisorSees') || 'off';
      if (!['type', 'off'].includes(sees)) throw APIError.validation('A supervisor sees the type, or only "off"');
      const limit = value('limit');
      let checked = null;
      if (limit) {
        const hours = Number(limit.hours);
        if (!['year', 'event'].includes(limit.per) || !Number.isFinite(hours) || hours <= 0 || hours > 5000) throw APIError.validation('A limit is so many hours a year or an event');
        checked = { per: limit.per, hours };
      }
      const payCode = typeof value('payCode') === 'string' ? value('payCode').trim().slice(0, 20) : '';
      return { paid: yes('paid'), balance: yes('balance'), limit: checked, approval: yes('approval'), smallest, payCode, supervisorSees: sees };
    },
    uses: entry => require('../models/LeaveLine').countDocuments({ type: entry.key })
  },
  // The kinds of unplanned absence, said on the absent tick while HR is on: each becomes leave
  // of the type the plant chose for it (none: not charged), with no approval step.
  // `protected`: never scores attendance points.
  absence_kinds: {
    name: 'Kinds of unplanned absence',
    module: 'hr',
    manage: 'MANAGE_LEAVE',
    starter: [
      { key: 'called_in', name: 'Called in', names: { es: 'Avisó' }, extra: { leaveType: 'sick', protected: false, points: 1 } },
      { key: 'late', name: 'Late', names: { es: 'Llegó tarde' }, extra: { leaveType: 'unpaid', protected: false, points: 0.5 } },
      { key: 'left_early', name: 'Left early', names: { es: 'Salió temprano' }, extra: { leaveType: 'unpaid', protected: false, points: 0.5 } },
      { key: 'no_call', name: 'No call', names: { es: 'No avisó' }, extra: { leaveType: 'unpaid', protected: false, points: 2 } },
      { key: 'sent_home', name: 'Sent home', names: { es: 'Enviado a casa' }, extra: { leaveType: '', protected: true, points: 0 } }
    ],
    extra: (sent, was) => {
      const leaveType = sent?.leaveType !== undefined ? String(sent.leaveType || '').trim() : (was?.leaveType || '');
      if (leaveType && !/^[a-z0-9_]{2,80}$/.test(leaveType)) throw require('../utils/APIError').APIError.validation('That is not a leave type');
      const points = Number(sent?.points !== undefined ? sent.points : (was?.points || 0));
      if (!Number.isFinite(points) || points < 0 || points > 20) throw require('../utils/APIError').APIError.validation('A kind scores 0 to 20 points');
      return { leaveType, protected: sent?.protected !== undefined ? sent.protected === true : was?.protected === true, points };
    },
    uses: entry => require('../models/Absence').countDocuments({ kind: entry.key })
  },
  // The plant's own groups of people, for how leave is earned (hourly, salaried, a union class)
  hr_groups: {
    name: 'Groups of people',
    module: 'hr',
    manage: 'MANAGE_LEAVE',
    starter: [
      { key: 'hourly', name: 'Hourly', names: { es: 'Por hora' } },
      { key: 'salaried', name: 'Salaried', names: { es: 'Asalariado' } },
      { key: 'part_time', name: 'Part-time', names: { es: 'Medio tiempo' } }
    ],
    uses: entry => require('../models/User').countDocuments({ hrGroup: entry.key })
  },
  // Why a balance was corrected by hand
  hr_correction_reasons: {
    name: 'Reasons to correct a balance',
    module: 'hr',
    manage: 'MANAGE_LEAVE',
    starter: [
      { key: 'entered_wrong', name: 'It was entered wrong', names: { es: 'Se registró mal' } },
      { key: 'agreed', name: 'Agreed with the person', names: { es: 'Acordado con la persona' } },
      { key: 'overtime', name: 'Time owed for overtime', names: { es: 'Tiempo debido por horas extra' } },
      { key: 'other', name: 'Something else', names: { es: 'Otra cosa' } }
    ],
    uses: entry => require('../models/LeaveLine').countDocuments({ reason: entry.key })
  },

  // How soon a purchase request is needed
  purchase_urgency: {
    name: 'Urgency of a purchase',
    module: 'purchasing',
    manage: 'MANAGE_PURCHASE_REQUESTS',
    starter: [
      { key: 'when_it_can', name: 'When it can', names: { es: 'Cuando se pueda' } },
      { key: 'this_week', name: 'This week', names: { es: 'Esta semana' } },
      { key: 'urgent', name: 'Urgent', names: { es: 'Urgente' } }
    ],
    uses: entry => require('../models/PurchaseRequest').countDocuments({ urgency: entry.key })
  },

  // What work on an issue waits for (the issue stays in progress, its wait counted apart).
  // A wait stores the entry's key; "parts" is the one the app starts with and older waits had.
  wait_kinds: {
    name: 'Kinds of wait',
    manage: 'MANAGE_LINES',
    starter: [
      { key: 'parts', name: 'Parts', names: { es: 'Refacciones' } },
      { key: 'cooling', name: 'Cooling down', names: { es: 'Enfriamiento' } },
      { key: 'not_released', name: 'The line to be released', names: { es: 'Liberación de la línea' } },
      { key: 'service_engineer', name: 'A service engineer', names: { es: 'Un técnico de servicio' } }
    ],
    uses: entry => issues({ 'partsWait.waits.kind': entry.key })
  },

  // The skills a person can be signed off on beside the lines (a forklift, a wrapper's set-up,
  // first aid): the plant's own. A sign-off stores the entry's key (services/signOffService.js).
  skills: {
    name: 'Skills',
    module: 'training',
    manage: 'SIGN_OFF_PEOPLE',
    uses: entry => require('../models/SignOff').countDocuments({ 'on.kind': 'skill', 'on.key': entry.key })
  },

  // The kinds of safety incident. A plant names its own; each counts as one of the seven
  // the app knows, which decide what the form asks (an injury asks who was hurt) and what the
  // safety numbers add up. An incident stores the entry's keys.
  incident_types: {
    name: 'Kinds of safety incident',
    module: 'safety',
    manage: 'MANAGE_SAFETY_INCIDENTS',
    meanings: {
      injury: 'an injury',
      property_damage: 'damage to property',
      environmental: 'an environmental release',
      near_miss: 'a near miss',
      security: 'a security incident',
      fire: 'a fire',
      hazard: 'a hazard'
    },
    starter: [
      { key: 'injury', name: 'Injury', names: { es: 'Lesión' }, means: 'injury' },
      { key: 'property_damage', name: 'Property damage', names: { es: 'Daño a la propiedad' }, means: 'property_damage' },
      { key: 'environmental', name: 'Environmental', names: { es: 'Ambiental' }, means: 'environmental' },
      { key: 'near_miss', name: 'Near miss', names: { es: 'Casi accidente' }, means: 'near_miss' },
      { key: 'security', name: 'Security', names: { es: 'Seguridad física' }, means: 'security' },
      { key: 'fire', name: 'Fire', names: { es: 'Incendio' }, means: 'fire' },
      { key: 'hazard', name: 'Hazard', names: { es: 'Peligro' }, means: 'hazard' }
    ],
    uses: entry => require('../models/SafetyIncident').countDocuments({ incidentTypes: entry.key })
  },

  // The kinds of corrective action on a safety incident
  corrective_action_kinds: {
    name: 'Kinds of corrective action',
    module: 'safety',
    manage: 'MANAGE_SAFETY_INCIDENTS',
    starter: [
      { key: 'immediate', name: 'Immediate', names: { es: 'Inmediata' } },
      { key: 'short_term', name: 'Short Term', names: { es: 'Corto plazo' } },
      { key: 'long_term', name: 'Long Term', names: { es: 'Largo plazo' } }
    ],
    uses: entry => require('../models/SafetyIncident').countDocuments({ 'correctiveActions.type': entry.key })
  },

  // What an improvement idea is about
  kaizen_impact_areas: {
    name: 'Impact areas',
    module: 'kaizen',
    manage: 'MANAGE_KAIZEN',
    starter: [
      { key: 'cost', name: 'Cost Reduction', names: { es: 'Reducción de costos' } },
      { key: 'quality', name: 'Quality Improvement', names: { es: 'Mejora de calidad' } },
      { key: 'safety', name: 'Safety Enhancement', names: { es: 'Mejora de seguridad' } },
      { key: 'productivity', name: 'Productivity Boost', names: { es: 'Más productividad' } }
    ],
    uses: entry => require('../models/Kaizen').countDocuments({ impactArea: entry.key })
  }
};
