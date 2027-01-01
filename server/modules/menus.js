// modules/menus.js
// The app's menus and, for the three that open as a list, their sections in the order they
// are shown. A page's menu entry names a menu and a section (modules/index.js); a section
// shows while one of its entries does. The words are in the client's wording files
// (nav: menu.<name>).

const MENUS = {
  operations: [
    'dashboard',
    'changeovers',
    'quality',
    'preventiveMaintenance',
    'continuousImprovement',
    'workplaceOrganization',
    'safety',
    'purchasing',
    'documentation'
  ],
  manage: [
    'productionPlanning',
    'training',
    'hr',
    'compliance'
  ],
  setup: [
    'assets',
    'systemConfiguration',
    'areaConfiguration',
    'usersAccess',
    'plcMonitoring',
    'helpContent'
  ],
  // Links on the bar itself
  bar: [],
  // The person's own menu, above its fixed entries (language, appearance, profile, sign out)
  user: []
};

module.exports = { MENUS };
