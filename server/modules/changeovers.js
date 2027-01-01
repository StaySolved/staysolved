// modules/changeovers.js
// Changeovers: scheduling them and running them. A changeover's checklist is a kind of
// check (the core's): the page here is the checks' page for that kind.
// How a declaration is read: modules/index.js.

module.exports = {
  key: 'changeovers',
  name: 'Changeovers',
  description: 'Schedule and run changeovers with checklists (SMED)',
  defaultOn: true,

  api: [
    '/changeovers'
  ],

  // The role form shows a row per area with a level; a level holds its own permissions and
  // those of the levels before it (index.js)
  areas: [
    { key: 'changeovers', levels: ['see', 'do', 'manage'] }
  ],
  permissions: {
    VIEW_SMED: {
      name: 'View SMED System',
      description: 'Read-only access to changeover dashboards, analytics, templates, and execution history',
      group: 'smed',
      level: 'changeovers.see'
    },
    MANAGE_SMED: {
      name: 'Manage SMED System',
      description: 'Full administrative control - create templates, schedule changeovers, manage setup sheets, view all analytics',
      group: 'smed',
      level: 'changeovers.manage'
    },
    EXECUTE_SMED: {
      name: 'Execute SMED Operations',
      description: 'Execute assigned tasks, view templates and setup sheets for reference, monitor assigned executions',
      group: 'smed',
      level: 'changeovers.do'
    }
  },

  pages: [
    { path: '/smed', page: 'ChangeoverDashboard', any: ['MANAGE_SMED', 'EXECUTE_SMED'], menu: [{ in: 'operations', section: 'changeovers', label: 'changeoverStatus' }] },
    { path: '/changeovers', page: 'ChangeoverList', any: ['MANAGE_SMED', 'EXECUTE_SMED'], menu: [{ in: 'operations', section: 'changeovers', label: 'upcomingChangeovers' }] },
    { path: '/changeovers/schedule', page: 'ScheduleChangeover', any: ['MANAGE_SMED'], menu: [{ in: 'manage', section: 'productionPlanning', label: 'planChangeover' }] },
    { path: '/changeovers/templates', page: 'ChecklistTemplateList', any: ['MANAGE_CHECKS'], menu: [{ in: 'setup', section: 'systemConfiguration', label: 'changeoverChecklists' }] }
  ],

  collections: ['changeovers', 'checklist_templates']
};
