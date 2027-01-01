// modules/problemSolving.js
// Problem solving: a record for a chronic problem, or one that comes from
// outside the floor (a customer's complaint, a supplier's material), worked to its cause and
// closed once someone else confirms the fix held. Its kinds are the plant's list, each with
// its own questions and the days each step has. services/problemCaseService.js.
// How a declaration is read: modules/index.js.

module.exports = {
  key: 'problem_solving',
  name: 'Problem solving',
  description: 'A record for a problem that keeps coming back, or a complaint, worked to its cause',
  defaultOn: false,

  api: [
    '/problem-solving'
  ],

  // The role form shows a row per area with a level; a level holds its own permissions and
  // those of the levels before it (index.js)
  areas: [
    { key: 'problem_solving', levels: ['see', 'work', 'manage'] }
  ],
  permissions: {
    VIEW_PROBLEM_SOLVING: {
      name: 'View Problem Solving',
      description: 'See the problem-solving records and their steps',
      group: 'problem_solving',
      level: 'problem_solving.see'
    },
    OPEN_PROBLEM_SOLVING: {
      name: 'Open Problem Solving',
      description: 'Open a problem-solving record, work it as its owner or team, and confirm someone else\'s fix held',
      group: 'problem_solving',
      level: 'problem_solving.work'
    },
    MANAGE_PROBLEM_SOLVING: {
      name: 'Manage Problem Solving',
      description: 'Set the kinds of record with their questions and days, and work any record',
      group: 'problem_solving',
      level: 'problem_solving.manage'
    }
  },

  pages: [
    { path: '/problem-solving', page: 'ProblemSolving', any: ['VIEW_PROBLEM_SOLVING'], menu: [{ in: 'operations', section: 'continuousImprovement', label: 'problemSolving' }] },
    { path: '/problem-solving/:id', page: 'ProblemCase', any: ['VIEW_PROBLEM_SOLVING'] }
  ]
};
