// modules/pm.js
// Preventive maintenance: PM areas, their tasks and schedules, and completions.
// How a declaration is read: modules/index.js.

module.exports = {
  key: 'pm',
  name: 'Preventive maintenance',
  description: 'PM areas, schedules and completions',
  defaultOn: true,

  api: [
    '/pm'
  ],

  // PM is a kind of check: what a person may do with it is the checks' permissions (the core)
  permissions: {},

  pages: [
    { path: '/pm', page: 'PMDashboard', any: ['VIEW_CHECKS'], menu: [{ in: 'operations', section: 'preventiveMaintenance', label: 'pmOverview' }] },
    // (the page opens for anyone who does checks; the menu lists it for those who read the numbers)
    { path: '/pm/analytics', page: 'PMAnalytics', any: ['VIEW_CHECKS'], menu: [{ in: 'operations', section: 'preventiveMaintenance', label: 'pmTrends', any: ['VIEW_ANALYTICS', 'MANAGE_CHECKS'] }] }
  ],

  collections: ['pm_tasks']
};
