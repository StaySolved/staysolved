// modules/plc.js
// PLC monitoring: gateways, the signals they read, and their history.
// How a declaration is read: modules/index.js.

module.exports = {
  key: 'plc',
  name: 'PLC monitoring',
  description: 'PLC signals through the gateway',
  defaultOn: false,

  api: [
    '/plc'
  ],

  // The role form shows a row per area with a level; a level holds its own permissions and
  // those of the levels before it (index.js)
  areas: [
    { key: 'plc', levels: ['see', 'troubleshoot', 'manage'] }
  ],
  permissions: {
    VIEW_PLC_CONFIG: {
      name: 'View PLC Configuration',
      description: 'View PLC gateways, signals, and their configurations',
      group: 'plc',
      level: 'plc.troubleshoot'
    },
    MANAGE_PLC_CONFIG: {
      name: 'Manage PLC Configuration',
      description: 'Create, edit, and delete PLC gateways and signal configurations',
      group: 'plc',
      level: 'plc.manage'
    },
    VIEW_PLC_SIGNALS: {
      name: 'View PLC Signals',
      description: 'View real-time PLC signal values assigned to machines',
      group: 'plc',
      level: 'plc.see'
    },
    VIEW_PLC_HISTORY: {
      name: 'View PLC Signal History',
      description: 'Access historical signal data and timecharts for troubleshooting',
      group: 'plc',
      level: 'plc.troubleshoot'
    }
  },

  pages: [
    { path: '/plc-monitoring', page: 'PLCManagement', any: ['VIEW_PLC_CONFIG'], menu: [{ in: 'setup', section: 'plcMonitoring', label: 'plcConfiguration' }] }
  ],

  collections: ['plc_signals']
};
