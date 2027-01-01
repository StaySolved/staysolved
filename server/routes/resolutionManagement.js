// routes/resolutionManagement.js
// Root causes and actions taken: what a technician picks from when an issue is resolved.
// Both are lists of the plant's (config/lists.js: root_causes, actions_taken); the routes
// are the shared ones of an option list (utils/optionListRoutes.js).
const express = require('express');
const router = express.Router();
const { optionListRoutes } = require('../utils/optionListRoutes');
const { usedBy } = require('../services/optionLists');

const permission = 'MANAGE_RESOLUTION_OPTIONS';
optionListRoutes(router, { path: '/root-causes', list: 'root_causes', field: 'rootCauses', what: 'root cause', Word: 'Root cause', entity: 'RootCause', used: usedBy.rootCause, permission });
optionListRoutes(router, { path: '/actions-taken', list: 'actions_taken', field: 'actionsTaken', what: 'action', Word: 'Action', entity: 'ActionTaken', used: usedBy.actionTaken, permission });

module.exports = router;
