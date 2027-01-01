// modules/safety.js
// Safety: incidents anyone can report, and their investigation.
// How a declaration is read: modules/index.js.

module.exports = {
  key: 'safety',
  name: 'Safety',
  description: 'Safety incidents and investigations',
  defaultOn: false,

  api: [
    '/safety'
  ],

  // The role form shows a row per area with a level; a level holds its own permissions and
  // those of the levels before it (index.js)
  areas: [
    { key: 'safety', levels: ['report', 'see', 'manage'] }
  ],
  permissions: {
    VIEW_SAFETY_INCIDENTS: {
      name: 'View Safety Incidents',
      description: 'Access safety incident reports and tracking',
      group: 'safety',
      level: 'safety.see'
    },
    CREATE_SAFETY_INCIDENTS: {
      name: 'Create Safety Incidents',
      description: 'Submit new safety incident reports',
      group: 'safety',
      level: 'safety.report'
    },
    MANAGE_SAFETY_INCIDENTS: {
      name: 'Manage Safety Incidents',
      description: 'Investigate, add actions, and close safety incidents',
      group: 'safety',
      level: 'safety.manage'
    },
    VIEW_SAFETY_PERSONAL_DETAILS: {
      name: 'See Names in Safety Incidents',
      description: 'See the injured person\'s and witnesses\' names (health information); others see the incident without them',
      group: 'safety',
      alone: true
    }
  },

  pages: [
    // Anyone signed in can report an incident while the module is on
    { path: '/safety/incidents/new', page: 'IncidentForm', menu: [{ in: 'operations', section: 'safety', label: 'reportSafetyIncident' }] },
    { path: '/safety', page: 'SafetyDashboard', any: ['VIEW_SAFETY_INCIDENTS'], menu: [{ in: 'operations', section: 'safety', label: 'safetyOverview' }] },
    { path: '/safety/incidents', page: 'SafetyIncidentList', any: ['VIEW_SAFETY_INCIDENTS'], menu: [{ in: 'operations', section: 'safety', label: 'incidentLog' }] },
    { path: '/safety/incidents/:id', page: 'SafetyIncidentDetails', any: ['VIEW_SAFETY_INCIDENTS'] }
  ],

  collections: ['safety_incidents']
};
