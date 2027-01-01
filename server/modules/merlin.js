// modules/merlin.js
// Merlin, the AI assistant.
// How a declaration is read: modules/index.js.

module.exports = {
  key: 'merlin',
  name: 'Merlin',
  description: 'The AI assistant. Needs an AI API key',
  defaultOn: true,
  // On only when an AI provider has a key, or the plant runs its own AI server
  requiresAI: true,

  api: [
    '/ai'
  ],

  // The role form shows a row per area with a level; a level holds its own permissions and
  // those of the levels before it (index.js)
  areas: [
    { key: 'ai', levels: ['use', 'manage'] }
  ],
  permissions: {
    ACCESS_AI_CHAT: {
      name: 'Access AI Chat',
      description: 'Use Merlin AI chat, view AI-generated insights and suggestions',
      group: 'dashboard',
      level: 'ai.use'
    },
    MANAGE_AI_CHAT: {
      name: 'Manage AI Chat',
      description: 'Manage Merlin knowledge base entries, seed data, and AI configuration',
      group: 'dashboard',
      level: 'ai.manage'
    }
  },

  pages: [
    { path: '/ai-chat', page: 'AIChat', any: ['ACCESS_AI_CHAT'], menu: [{ in: 'bar', label: 'merlin' }] }
  ]
};
