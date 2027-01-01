// utils/namesRule.js
// The `names` field (names in other languages) on the routes that create and
// edit a plant's lists. Saved with doc.setNames(req.body.names) (models/plugins/namesPlugin.js).
const { body } = require('express-validator');
const { isValidNames } = require('../models/plugins/namesPlugin');

const namesRule = body('names')
  .optional({ values: 'null' })
  .custom(isValidNames)
  .withMessage('Names in other languages must be text, up to 100 characters each');

module.exports = { namesRule };
