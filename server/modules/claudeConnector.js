// modules/claudeConnector.js
// The Claude connector (MCP): a person's Claude reads the plant's records as that person.
// What Claude reads through it leaves the plant's server (services/connectorService.js).
// Its tokens are managed on a tab of Plant Settings, so it has no page of its own.
// How a declaration is read: modules/index.js.

module.exports = {
  key: 'claude_connector',
  name: 'Claude connector (MCP)',
  description: 'Lets a person ask Claude about this plant\'s records. What Claude reads leaves this server and goes to Anthropic',
  defaultOn: false,
  // Off on the demo site whatever was saved
  neverInDemo: true,

  api: [
    '/mcp',
    '/connector'
  ],

  // The role form shows a row per area with a level; a level holds its own permissions and
  // those of the levels before it (index.js)
  areas: [
    { key: 'connector', levels: ['manage'] }
  ],
  permissions: {
    MANAGE_CONNECTOR_TOKENS: {
      name: 'Manage Connector Tokens',
      description: 'Make and revoke the tokens that let Claude read the plant\'s records as one person (the Claude connector)',
      group: 'dashboard',
      level: 'connector.manage'
    }
  },

  pages: []
};
