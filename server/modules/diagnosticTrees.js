// modules/diagnosticTrees.js
// Diagnostic trees: step-by-step troubleshooting guides.
// How a declaration is read: modules/index.js.

module.exports = {
  key: 'diagnostic_trees',
  name: 'Diagnostic trees',
  description: 'Step-by-step troubleshooting guides',
  defaultOn: false,

  api: [
    '/diagnostic-trees'
  ],

  // The role form shows a row per area with a level; a level holds its own permissions and
  // those of the levels before it (index.js)
  areas: [
    { key: 'diagnostic_trees', levels: ['use', 'manage'] }
  ],
  permissions: {
    VIEW_DIAGNOSTIC_TREES: {
      name: 'View Diagnostic Trees',
      description: 'View diagnostic decision trees for troubleshooting guidance',
      group: 'diagnostics',
      level: 'diagnostic_trees.use'
    },
    MANAGE_DIAGNOSTIC_TREES: {
      name: 'Manage Diagnostic Trees',
      description: 'Create, edit, and delete diagnostic decision trees',
      group: 'diagnostics',
      level: 'diagnostic_trees.manage'
    }
  },

  pages: [
    { path: '/diagnostic-trees', page: 'DiagnosticTreeManagement', any: ['VIEW_DIAGNOSTIC_TREES'], menu: [{ in: 'setup', section: 'systemConfiguration', label: 'diagnosticTrees' }] }
  ]
};
