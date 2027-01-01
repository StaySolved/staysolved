// modules/starterRoles.js
// The kinds of role the app knows how to start, each with a level for each area it works in
// (the areas and their levels are the modules', modules/<key>.js) and the single ticks it
// also holds. So a module that is switched on can be given to the people who use it, and a
// role made from a starter begins with what that kind of person does.
// A plant's own roles are its own: it renames them, changes what they hold and adds more.
// A role remembers the starter it was made from (Role.starter); an administrator holds
// every permission and is not a starter.
// startPage: where the role's people land (none: the board, where calls come in);
// above: the starter role it reports to (who answers up the line where nobody is named).

const STARTER_ROLES = {
  plant_manager: { name: 'Plant Manager', description: 'Runs the plant', startPage: '/numbers', above: null,
    levels: {
      lines: 'lead', shift: 'run', actions: 'manage', checks: 'plan', setup: 'lists', numbers: 'see',
      people: 'see', settings: 'settings', changeovers: 'manage', quality: 'decide', machine_settings: 'manage', ai: 'use',
      kaizen: 'manage', safety: 'manage', training: 'manage', documents: 'manage', diagnostic_trees: 'manage', plc: 'troubleshoot',
      purchasing: 'manage', compliance: 'see', problem_solving: 'manage', launches: 'manage', hr: 'office'
    },
    also: ['ACCEPT_FIRST_PIECE', 'APPROVE_DOCUMENTS', 'SIGN_OFF_PEOPLE', 'SIGN_LAUNCH_STAGES', 'APPROVE_PURCHASE_REQUESTS', 'VIEW_KNOWLEDGE_REPORT', 'VIEW_USER_STATS', 'VIEW_KAIZEN_LEADERBOARD', 'VIEW_SAFETY_PERSONAL_DETAILS']
  },
  supervisor: { name: 'Shift Supervisor', description: 'Leads a shift', startPage: '/shift-report', above: 'plant_manager',
    levels: {
      lines: 'lead', shift: 'run', actions: 'manage', checks: 'plan', setup: 'see', numbers: 'see',
      changeovers: 'manage', quality: 'place', machine_settings: 'change', ai: 'use', kaizen: 'suggest', safety: 'see',
      training: 'assign', documents: 'read', diagnostic_trees: 'use', plc: 'see', purchasing: 'ask', problem_solving: 'work',
      launches: 'see', hr: 'supervisor'
    },
    also: ['ACCEPT_FIRST_PIECE', 'SIGN_OFF_PEOPLE', 'SIGN_LAUNCH_STAGES', 'VIEW_KAIZEN_LEADERBOARD']
  },
  technician: { name: 'Maintenance Technician', description: 'Fixes the lines', startPage: '', above: 'supervisor',
    levels: {
      lines: 'fix', shift: 'see', checks: 'do', setup: 'see', changeovers: 'do', machine_settings: 'change',
      ai: 'use', kaizen: 'suggest', safety: 'report', training: 'take', documents: 'read', diagnostic_trees: 'use',
      plc: 'troubleshoot', purchasing: 'ask', problem_solving: 'see', launches: 'see'
    },
    also: []
  },
  quality_tech: { name: 'Quality Technician', description: 'Owns quality holds', startPage: '/quality', above: 'plant_manager',
    levels: {
      lines: 'fix', shift: 'see', actions: 'see', checks: 'do', setup: 'see', numbers: 'see',
      quality: 'decide', machine_settings: 'see', ai: 'use', kaizen: 'suggest', safety: 'report', training: 'take',
      documents: 'manage', purchasing: 'ask', problem_solving: 'work', launches: 'see'
    },
    also: ['ACCEPT_FIRST_PIECE', 'SIGN_LAUNCH_STAGES']
  },
  operator: { name: 'Operator', description: 'Runs a line', startPage: '', above: 'supervisor',
    levels: {
      lines: 'run', checks: 'do', machine_settings: 'see', ai: 'use', kaizen: 'suggest', safety: 'report',
      training: 'take', documents: 'read'
    },
    also: []
  }
};

module.exports = { STARTER_ROLES };
