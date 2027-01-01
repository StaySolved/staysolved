// server/models/Tooling.js
// A tooling: a die, a mould, a fixture, a change part. It is a node of the plant's tree
// (models/Asset.js) of role "tooling", kept in the same collection, so there is one record
// for a tooling and the tree holds it. Its name is the node's name.
//
// Where it sits says what is installed: right under a line, it is in that line. Anywhere
// else it is out, and the node's `away` says where (a status the plant names, a note, the
// date it is due back). Place and status are one fact, so they cannot disagree.
// What is here is what only a tooling has. Tooling.find() reads toolings only.

const mongoose = require('mongoose');
const Asset = require('./Asset');
const { ASSET_ROLE } = require('../constants/statusEnums');
const { CLASSIFICATION_LEVELS } = require('../config/classificationConfig');

const ToolingSchema = new mongoose.Schema({
  // The lines it fits. Its products are a look-up (services/whatRuns.js).
  associatedLines: [{
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Line'
  }],

  // Information classification (security and records)
  classification: {
    type: String,
    enum: CLASSIFICATION_LEVELS,
    default: 'internal',
    index: true
  },
  classifiedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    default: null
  },
  classifiedAt: {
    type: Date,
    default: null
  },

  // Where it is in its life: one of the plant's stages (models/Stage.js). None said: released.
  stage: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Stage',
    default: null
  }
}, {
  discriminatorKey: 'role'
});

ToolingSchema.index({ associatedLines: 1 });
// One tooling of a name, among the ones that are not removed. (Its keys are role and name,
// not name alone as the line's: two indexes of one collection cannot share their keys on
// every MongoDB version, and by default they would share their name.)
ToolingSchema.index({ role: 1, name: 1 }, { unique: true, partialFilterExpression: { role: ASSET_ROLE.TOOLING, deletedAt: null } });

module.exports = Asset.discriminator('Tooling', ToolingSchema, { value: ASSET_ROLE.TOOLING });
