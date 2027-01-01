// server/models/Line.js
// A line: where the plant's problems are reported. It is a node of the plant's tree
// (models/Asset.js) of role "line", kept in the same collection, so there is one record for
// a line and the tree holds it: its name, its kind (its type), its area (the node above it),
// its stations (the nodes below it) and its place in the plant's order are the node's own.
// What is here is what only a line has. Line.find() reads lines only.

const mongoose = require('mongoose');
const Asset = require('./Asset');
const { ASSET_ROLE } = require('../constants/statusEnums');

// A line keeps nothing about itself. Everything is read from the record that owns it: the
// toolings in the line from the plant's tree (services/whatRuns.js), what it is making from
// its run (services/runService.js), its changeovers from the changeovers, its settings from
// its setup sheet (services/setupSheetService.js), its calls from the issues.
const LineSchema = new mongoose.Schema({}, {
  discriminatorKey: 'role'
});

// One line of a name. (The tree's own index keeps every node's key apart.)
LineSchema.index({ name: 1 }, { unique: true, partialFilterExpression: { role: ASSET_ROLE.LINE, deletedAt: null } });

LineSchema.statics.findByLineName = function(lineName) {
  return this.findOne({
    name: lineName.trim(),
    deletedAt: null
  });
};

module.exports = Asset.discriminator('Line', LineSchema, { value: ASSET_ROLE.LINE });
