// server/models/ChangeoverKind.js
// The kinds of changeover a plant has, in its own words: a changeover to the next product, a
// die change, a wash-down, a coil change. A kind says one thing the code relies on:
//   between  the changeover is between two runs: what the line makes changes
//   inside   it happens inside a run, which carries on after it (a wash-down, a coil change)
// and can carry a target time. A changeover keeps its kind's name and meaning as they were
// (models/ChangeoverExecution.js), so a kind can be renamed or removed without touching
// the changeovers that were done.

const mongoose = require('mongoose');
const softDeletePlugin = require('./plugins/softDeletePlugin');
const namesPlugin = require('./plugins/namesPlugin');
const { CHANGEOVER_KIND } = require('../constants/statusEnums');

const MAX_TARGET_MINUTES = 24 * 60;

const ChangeoverKindSchema = new mongoose.Schema({
  name: {
    type: String,
    required: true,
    trim: true,
    minlength: 1,
    maxlength: 50
  },
  kind: {
    type: String,
    enum: CHANGEOVER_KIND.values,
    required: true
  },
  // How long a changeover of this kind should take, in minutes; none said: no target
  targetMinutes: {
    type: Number,
    min: 1,
    max: MAX_TARGET_MINUTES,
    default: null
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

ChangeoverKindSchema.plugin(softDeletePlugin);

// One kind of a name, among the ones that are not removed
ChangeoverKindSchema.index({ name: 1 }, { unique: true, partialFilterExpression: { deletedAt: null } });

// Names in other languages
ChangeoverKindSchema.plugin(namesPlugin);

// What a new plant starts with; it renames, removes and adds to them
ChangeoverKindSchema.statics.STARTERS = [
  { name: 'Changeover', kind: CHANGEOVER_KIND.BETWEEN, names: { es: 'Cambio' } },
  { name: 'Cleaning', kind: CHANGEOVER_KIND.INSIDE, names: { es: 'Limpieza' } }
];
ChangeoverKindSchema.statics.MAX_TARGET_MINUTES = MAX_TARGET_MINUTES;

module.exports = mongoose.model('ChangeoverKind', ChangeoverKindSchema);
