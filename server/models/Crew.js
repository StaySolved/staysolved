// models/Crew.js
// The plant's crews: named groups of people. A crew says when it
// works, in one of two ways:
//   shift    always on one of the plant's shifts, on the days that shift runs
//   pattern  a repeating run of days counted from a start date, each on one of the plant's
//            shifts or off: four on and four off; days this week and nights the next
// From this the app says which crew is on at a moment and how many hours a person was due
// to work on a day (services/crewService.js). An issue is stamped with the crew the pattern
// says was on (Issue.crew, with the name as it was). It does not know who was covering from
// another crew that day, and no screen says it does. There is no roster per person.

const mongoose = require('mongoose');
const softDeletePlugin = require('./plugins/softDeletePlugin');
const namesPlugin = require('./plugins/namesPlugin');

// Eight weeks: long enough for a rotation through four crews of two-week turns
const MAX_PATTERN_DAYS = 56;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

const CrewSchema = new mongoose.Schema({
  name: {
    type: String,
    required: true,
    trim: true,
    minlength: 1,
    maxlength: 50
  },
  // The key of the shift the crew is always on; null when it follows a pattern, or none
  shift: {
    type: String,
    default: null
  },
  pattern: {
    // The day the pattern's first day falls on, YYYY-MM-DD
    startsOn: { type: String, match: DAY },
    // One entry a day, repeating: a shift's key, or null for a day off
    days: { type: [String], default: undefined }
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

CrewSchema.plugin(softDeletePlugin);

// One crew of a name, among the ones that are not removed
CrewSchema.index({ name: 1 }, { unique: true, partialFilterExpression: { deletedAt: null } });

// Names in other languages
CrewSchema.plugin(namesPlugin);

CrewSchema.statics.MAX_PATTERN_DAYS = MAX_PATTERN_DAYS;

module.exports = mongoose.model('Crew', CrewSchema);
