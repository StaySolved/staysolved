// server/models/AwayStatus.js
// Where a thing is when it is out of its place: on the rack, in repair, at a vendor. The
// plant names these. A tooling that is in no line has one, and so can any asset that leaves
// its place (a motor out for rewind, a gauge at the lab): the node's `away` names it, with a
// note and the date it is due back (models/Asset.js).

const mongoose = require('mongoose');
const softDeletePlugin = require('./plugins/softDeletePlugin');
const namesPlugin = require('./plugins/namesPlugin');

const AwayStatusSchema = new mongoose.Schema({
  name: {
    type: String,
    required: true,
    trim: true,
    minlength: 1,
    maxlength: 50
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

AwayStatusSchema.plugin(softDeletePlugin);
// One status of a name, among the ones that are not removed
AwayStatusSchema.index({ name: 1 }, { unique: true, partialFilterExpression: { deletedAt: null } });
// Names in other languages
AwayStatusSchema.plugin(namesPlugin);

// What a new plant starts with; it renames, removes and adds to them
AwayStatusSchema.statics.STARTERS = [
  { name: 'On the rack', names: { es: 'En el estante' } },
  { name: 'In repair', names: { es: 'En reparación' } },
  { name: 'At a vendor', names: { es: 'Con un proveedor' } }
];

module.exports = mongoose.model('AwayStatus', AwayStatusSchema);
