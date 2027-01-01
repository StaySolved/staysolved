// modules/kaizen.js
// Kaizen: improvement ideas, their review, and who contributes.
// How a declaration is read: modules/index.js.

module.exports = {
  key: 'kaizen',
  name: 'Kaizen',
  description: 'Improvement ideas and the leaderboard',
  defaultOn: false,

  api: [
    '/kaizen'
  ],

  // The role form shows a row per area with a level; a level holds its own permissions and
  // those of the levels before it (index.js)
  areas: [
    { key: 'kaizen', levels: ['see', 'suggest', 'manage'] }
  ],
  permissions: {
    VIEW_KAIZEN: {
      name: 'View Kaizen',
      description: 'Access kaizen improvement submissions and tracking',
      group: 'kaizen',
      level: 'kaizen.see'
    },
    CREATE_KAIZEN: {
      name: 'Create Kaizen',
      description: 'Create, submit, and vote on kaizen improvement suggestions',
      group: 'kaizen',
      level: 'kaizen.suggest'
    },
    MANAGE_KAIZEN: {
      name: 'Manage Kaizen',
      description: 'Review, approve, reject, and delete kaizen submissions',
      group: 'kaizen',
      level: 'kaizen.manage'
    },
    VIEW_KAIZEN_LEADERBOARD: {
      name: 'View Kaizen Leaderboard',
      description: 'Access kaizen contributor rankings and statistics',
      group: 'kaizen',
      alone: true
    }
  },

  pages: [
    { path: '/kaizen/submit', page: 'KaizenForm', any: ['CREATE_KAIZEN'], menu: [{ in: 'operations', section: 'continuousImprovement', label: 'submitIdea' }] },
    { path: '/kaizen/list', page: 'KaizenList', any: ['VIEW_KAIZEN'], menu: [{ in: 'operations', section: 'continuousImprovement', label: 'viewSuggestions' }] },
    { path: '/kaizen', page: 'KaizenList', any: ['VIEW_KAIZEN'] },
    { path: '/kaizen/leaderboard', page: 'KaizenLeaderboard', any: ['VIEW_KAIZEN_LEADERBOARD'], menu: [{ in: 'operations', section: 'continuousImprovement', label: 'contributors' }] }
  ],

  collections: ['kaizens']
};
