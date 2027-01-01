//server/models/Problem.js

const mongoose = require('mongoose');
const softDeletePlugin = require('./plugins/softDeletePlugin');
const namesPlugin = require('./plugins/namesPlugin');

// Check if model exists first
if (mongoose.models.Problem) {
  module.exports = mongoose.models.Problem;
  return;
}

const ProblemSchema = new mongoose.Schema({
  problemName: {
    type: String,
    required: [true, 'Problem name is required'],
    trim: true,
    minlength: [1, 'Problem name must be at least 1 character long'],
    maxlength: [100, 'Problem name cannot exceed 100 characters']
  },
  // Quality-related flag - when true, triggers quality hold workflow
  isQualityRelated: {
    type: Boolean,
    default: false
  },
  addedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  createdAt: {
    type: Date,
    default: Date.now
  }
});

// Index for performance
ProblemSchema.index({ problemName: 1 });

// Soft delete plugin (records stay traceable).
// A problem can also be deactivated: no longer offered on the report form, still in the
// plant's list and in its history (services/optionLists.js).
ProblemSchema.plugin(softDeletePlugin, { switchOff: true });

// Names in other languages
ProblemSchema.plugin(namesPlugin);

module.exports = mongoose.model('Problem', ProblemSchema);
