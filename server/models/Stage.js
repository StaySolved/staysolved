// server/models/Stage.js
// Where a product or a tooling is in its life before and while the plant runs it. The plant
// names its stages (a prototype, a pilot lot, released, PPAP approved) and can have several
// of a kind. The kind is the code's, and there are two:
//   introducing  it is being brought in: a product at it runs only as a trial run
//                (services/runService.js)
//   released     it is offered everywhere
// A thing with no stage said is released. (Retired is not a stage: anything can be retired
// and brought back, and that is one switch, the same for a line: models/Asset.js,
// models/Product.js.)

const mongoose = require('mongoose');
const softDeletePlugin = require('./plugins/softDeletePlugin');
const namesPlugin = require('./plugins/namesPlugin');
const { STAGE_KIND } = require('../constants/statusEnums');

const StageSchema = new mongoose.Schema({
  name: {
    type: String,
    required: true,
    trim: true,
    minlength: 1,
    maxlength: 50
  },
  kind: {
    type: String,
    enum: STAGE_KIND.values,
    required: true
  },
  // Its place in the list
  order: {
    type: Number,
    default: 0
  },
  addedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    default: null
  }
}, { timestamps: true });

StageSchema.plugin(softDeletePlugin);
// One stage of a name, among the ones that are not removed
StageSchema.index({ name: 1 }, { unique: true, partialFilterExpression: { deletedAt: null } });
// Names in other languages
StageSchema.plugin(namesPlugin);

// What a new plant starts with; it renames, removes and adds to them
StageSchema.statics.STARTERS = [
  { name: 'Being introduced', kind: STAGE_KIND.INTRODUCING, names: { es: 'En introducción' } },
  { name: 'Released', kind: STAGE_KIND.RELEASED, names: { es: 'Liberado' } }
];

module.exports = mongoose.model('Stage', StageSchema);
