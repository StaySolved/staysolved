// modules/launches.js
// Launches: a record for something coming in or changing (a new product,
// a new tool, an engineering change), with the products, toolings and lines it covers, its
// stages with their readiness lines, signed by each function the plant names, its dates and
// trial runs; released, what it covers is released. services/launchService.js.
// How a declaration is read: modules/index.js.

module.exports = {
  key: 'launches',
  name: 'Launches',
  description: 'Bringing in a new product, tool or change, stage by stage, signed by each function',
  defaultOn: false,

  api: [
    '/launches'
  ],

  // The role form shows a row per area with a level; a level holds its own permissions and
  // those of the levels before it (index.js)
  areas: [
    { key: 'launches', levels: ['see', 'manage'] }
  ],
  permissions: {
    VIEW_LAUNCHES: {
      name: 'View Launches',
      description: 'See the launches, their stages, dates and open points',
      group: 'launches',
      level: 'launches.see'
    },
    MANAGE_LAUNCHES: {
      name: 'Manage Launches',
      description: 'Open a launch, change what it covers and its dates, run a stage again, put it on hold or cancel it; set the kinds of launch',
      group: 'launches',
      level: 'launches.manage'
    },
    SIGN_LAUNCH_STAGES: {
      name: 'Sign Launch Stages',
      description: 'Sign a stage of a launch for a function, with open points where there are any',
      group: 'launches',
      alone: true
    }
  },

  pages: [
    { path: '/launches', page: 'Launches', any: ['VIEW_LAUNCHES'], menu: [{ in: 'manage', section: 'productionPlanning', label: 'launches' }] },
    { path: '/launches/:id', page: 'LaunchRecord', any: ['VIEW_LAUNCHES'] }
  ]
};
