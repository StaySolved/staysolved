// modules/training.js
// Training: content, who is assigned what, and the records.
// How a declaration is read: modules/index.js.

module.exports = {
  key: 'training',
  name: 'Training',
  description: 'Training content, assignments and records',
  defaultOn: false,

  api: [
    '/training',
    // Who is signed off on what (services/signOffService.js)
    '/sign-offs'
  ],

  // The role form shows a row per area with a level; a level holds its own permissions and
  // those of the levels before it (index.js)
  areas: [
    { key: 'training', levels: ['take', 'assign', 'manage'] }
  ],
  permissions: {
    VIEW_TRAINING: {
      name: 'View Training',
      description: 'Access assigned trainings, view content, and take quizzes',
      group: 'training',
      level: 'training.take'
    },
    MANAGE_TRAINING: {
      name: 'Manage Training',
      description: 'Create, edit, publish, and delete training content and quizzes',
      group: 'training',
      level: 'training.manage'
    },
    ASSIGN_TRAINING: {
      name: 'Assign Training',
      description: 'Assign trainings to users and manage training assignments',
      group: 'training',
      level: 'training.assign'
    },
    VIEW_TRAINING_REPORTS: {
      name: 'View Training Reports',
      description: 'Access training completion reports, statistics, and compliance data',
      group: 'training',
      level: 'training.assign'
    },
    SIGN_OFF_PEOPLE: {
      name: 'Sign People Off',
      description: 'Sign a person off on a line or a skill, and take a sign-off back',
      group: 'training',
      alone: true
    }
  },

  pages: [
    { path: '/training', page: 'TrainingDashboard', any: ['VIEW_TRAINING'], menu: [{ in: 'user', label: 'myTraining' }] },
    { path: '/training/:assignmentId', page: 'TrainingDetails', any: ['VIEW_TRAINING'] },
    { path: '/training/manage', page: 'TrainingManagementPage', any: ['MANAGE_TRAINING', 'ASSIGN_TRAINING', 'VIEW_TRAINING_REPORTS'], menu: [{ in: 'manage', section: 'training', label: 'trainingManagement' }] },
    { path: '/training/manage/:tab', page: 'TrainingManagementPage', any: ['MANAGE_TRAINING', 'ASSIGN_TRAINING', 'VIEW_TRAINING_REPORTS'] },
    { path: '/training/manage/assignments/:subtab', page: 'TrainingManagementPage', any: ['ASSIGN_TRAINING', 'MANAGE_TRAINING'] },
    { path: '/training/manage/new', page: 'TrainingBuilder', any: ['MANAGE_TRAINING'] },
    // Who can run what: each line and skill with who is signed off, and who of them is on shift
    { path: '/training/cover', page: 'SignOffCover', any: ['SIGN_OFF_PEOPLE', 'VIEW_TRAINING_REPORTS'], menu: [{ in: 'manage', section: 'training', label: 'signOffCover' }] },
    { path: '/training/manage/:id/edit', page: 'TrainingBuilderEdit', any: ['MANAGE_TRAINING'] }
  ],

  collections: ['training', 'training_assignments']
};
