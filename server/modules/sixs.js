// modules/sixs.js
// 6S: the areas a plant audits, the audits, and their trend.
// How a declaration is read: modules/index.js.

module.exports = {
  key: 'sixs',
  name: '6S',
  description: '6S areas and audits',
  defaultOn: false,

  api: [],

  // A 6S audit is a kind of check: what a person may do with it is the checks' permissions (the core)
  permissions: {},

  pages: [
    { path: '/6s/areas', page: 'AreaList', any: ['VIEW_CHECKS'], menu: [{ in: 'operations', section: 'workplaceOrganization', label: 'auditZones' }] },
    // (the page opens for anyone who does checks; the menu lists it for those who read the numbers)
    { path: '/6s/analysis', page: 'Analysis', any: ['VIEW_CHECKS'], menu: [{ in: 'operations', section: 'workplaceOrganization', label: '6sTrends', any: ['VIEW_ANALYTICS', 'MANAGE_CHECKS'] }] }
  ],

  collections: ['sixs_areas']
};
