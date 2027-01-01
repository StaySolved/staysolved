// modules/compliance.js
// Security and records, for plants that are audited on them: access
// reviews (people, tokens, tablets), password status and sign-in history, labels on records
// (a label marks a record; it blocks nothing), security events and incidents, and how long
// records are kept, with the rules whose words it uses. Writing the audit log, sign-ins and
// security events is part of the core and runs whatever this switch says, so switching it on
// later shows the past. The audit log's reader is in the core (/audit-log).
// How a declaration is read: modules/index.js.

module.exports = {
  key: 'compliance',
  name: 'Security and records',
  defaultOn: false,

  api: [
    '/compliance',
    '/data-classification',
    '/security-events',
    '/access-reviews',
    '/security-incidents'
  ],

  // The role form shows a row per area with a level; a level holds its own permissions and
  // those of the levels before it (index.js)
  areas: [
    { key: 'compliance', levels: ['see', 'manage'] }
  ],
  permissions: {
    VIEW_COMPLIANCE_REPORTS: {
      name: 'View Compliance Reports',
      description: 'Access audit logs, user access reports, password expiry reports, and login history',
      group: 'compliance',
      level: 'compliance.see'
    },
    EXPORT_COMPLIANCE_DATA: {
      name: 'Export Compliance Data',
      description: 'Export audit logs and compliance reports as CSV/JSON for regulatory review',
      group: 'compliance',
      level: 'compliance.manage'
    },
    MANAGE_COMPLIANCE: {
      name: 'Manage Compliance Settings',
      description: 'Manage retention policies, compliance configurations, and regulatory settings',
      group: 'compliance',
      level: 'compliance.manage'
    },
    VIEW_CLASSIFICATIONS: {
      name: 'View Data Classifications',
      description: 'See the labels that say how sensitive products, tooling, documents and the plant\'s tree are',
      group: 'compliance',
      level: 'compliance.see'
    },
    MANAGE_CLASSIFICATIONS: {
      name: 'Manage Data Classifications',
      description: 'Set or change the label that says how sensitive a record is (it marks the record; it blocks nothing)',
      group: 'compliance',
      level: 'compliance.manage'
    },
    VIEW_ACCESS_REVIEWS: {
      name: 'View Access Reviews',
      description: 'View periodic user access review history and status',
      group: 'compliance',
      level: 'compliance.see'
    },
    CONDUCT_ACCESS_REVIEWS: {
      name: 'Conduct Access Reviews',
      description: 'Perform periodic user access reviews and sign off on access decisions',
      group: 'compliance',
      level: 'compliance.manage'
    },
    VIEW_SECURITY_INCIDENTS: {
      name: 'View Security Incidents',
      description: 'View security incident reports, status, SLA tracking, and escalation history',
      group: 'compliance',
      level: 'compliance.see'
    },
    MANAGE_SECURITY_INCIDENTS: {
      name: 'Manage Security Incidents',
      description: 'Acknowledge, assign, investigate, resolve, and close security incidents',
      group: 'compliance',
      level: 'compliance.manage'
    }
  },

  pages: [
    { path: '/compliance/*', page: 'ComplianceReporting', any: ['VIEW_COMPLIANCE_REPORTS', 'EXPORT_COMPLIANCE_DATA'], menu: [{ in: 'manage', section: 'compliance', label: 'auditReports', to: '/compliance', any: ['VIEW_COMPLIANCE_REPORTS'] }] }
  ]
};
