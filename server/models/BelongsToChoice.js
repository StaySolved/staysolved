// server/models/BelongsToChoice.js
// What a problem can belong to that is not a thing in the plant: the material, the weather,
// the supplier. The plant names its own, and starts with none: a plant with nothing set up
// is not asked what a problem belongs to. (A station, a tooling, a product or anything else
// in the plant's tree needs no entry here: those are picked from what the plant has.)
// An issue keeps the name of what it belongs to as it was (models/Issue.js, belongsTo), so
// an entry can be renamed or removed whatever used it.

const mongoose = require('mongoose');
const softDeletePlugin = require('./plugins/softDeletePlugin');
const namesPlugin = require('./plugins/namesPlugin');

const BelongsToChoiceSchema = new mongoose.Schema({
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

BelongsToChoiceSchema.plugin(softDeletePlugin);

// One of a name, among the ones that are not removed
BelongsToChoiceSchema.index({ name: 1 }, { unique: true, partialFilterExpression: { deletedAt: null } });

// Names in other languages
BelongsToChoiceSchema.plugin(namesPlugin);

module.exports = mongoose.model('BelongsToChoice', BelongsToChoiceSchema);
