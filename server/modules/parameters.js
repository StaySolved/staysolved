// modules/parameters.js
// Setup sheets: the settings of each kind of line, the sheet a line is on, and what was
// changed at the line (services/setupSheetService.js). The key stays "parameters".
// How a declaration is read: modules/index.js.

module.exports = {
  key: 'parameters',
  name: 'Setup sheets',
  description: 'The settings of each machine: the standard for what it is running, and what was changed at the machine',
  defaultOn: true,

  api: [
    '/setup-sheets',
    '/lines/:lineId/setup-sheet'
  ],

  // The role form shows a row per area with a level; a level holds its own permissions and
  // those of the levels before it (index.js)
  areas: [
    { key: 'machine_settings', levels: ['see', 'change', 'manage'] }
  ],
  permissions: {
    VIEW_PARAMETERS: {
      name: 'View Settings',
      description: 'See a machine\'s settings: the standard and what is set now',
      group: 'lines',
      level: 'machine_settings.see'
    },
    EDIT_PARAMETERS: {
      name: 'Change Settings at the Machine',
      description: 'Change a setting at the machine, with a reason, and set it back. The standard stays as it is',
      group: 'lines',
      level: 'machine_settings.change'
    },
    MANAGE_PARAMETERS: {
      name: 'Keep the Standard Settings',
      description: 'Keep the list of settings for each kind of machine, change a setup sheet\'s standard, make a change at the machine the standard, and copy one sheet to another',
      group: 'lines',
      level: 'machine_settings.manage'
    }
  },

  pages: [
    { path: '/parameters', page: 'SettingsSetup', any: ['MANAGE_PARAMETERS'], menu: [{ in: 'setup', section: 'systemConfiguration', label: 'settingsSetup' }] }
  ]
};
