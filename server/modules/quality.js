// modules/quality.js
// Quality holds: product held on an issue, who is responsible, and its disposition.
// How a declaration is read: modules/index.js.

module.exports = {
  key: 'quality',
  name: 'Quality holds',
  description: 'Hold suspect product and record dispositions',
  defaultOn: true,

  api: [
    '/quality',
    '/lines/:lineId/issues/:issueId/quality-hold',
    '/lines/:lineId/active-quality-issues'
  ],

  // The role form shows a row per area with a level; a level holds its own permissions and
  // those of the levels before it (index.js)
  areas: [
    { key: 'quality', levels: ['see', 'place', 'decide'] }
  ],
  permissions: {
    QUALITY_HOLD_RESPONSIBLE: {
      name: 'Quality Hold Responsible',
      description: 'Required to complete product hold information when reporting quality issues',
      group: 'quality',
      level: 'quality.place'
    },
    VIEW_QUALITY_DASHBOARD: {
      name: 'View Quality Dashboard',
      description: 'Access the quality holds dashboard to view and manage quality issues',
      group: 'quality',
      level: 'quality.see'
    },
    APPROVE_QUALITY_HOLD: {
      name: 'Approve Quality Holds',
      description: 'Disposition held product (scrap, rework, release, etc.)',
      group: 'quality',
      level: 'quality.decide'
    }
  },

  pages: [
    { path: '/quality', page: 'QualityDashboard', any: ['VIEW_QUALITY_DASHBOARD'], menu: [{ in: 'operations', section: 'quality', label: 'qualityOverview' }] },
    { path: '/quality/analytics', page: 'QualityAnalytics', any: ['VIEW_QUALITY_DASHBOARD'], menu: [{ in: 'operations', section: 'quality', label: 'qualityTrends' }] },
    // One hold's whole record, to read or print (QualityManagement/HoldRecord.js)
    { path: '/quality/holds/:id', page: 'HoldRecord', any: ['VIEW_QUALITY_DASHBOARD'] }
  ],

  collections: ['quality_holds']
};
