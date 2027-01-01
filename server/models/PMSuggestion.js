// models/PMSuggestion.js
// What a plant did with a suggested PM task. When a root cause keeps coming back on a line,
// the app suggests a PM task for it (services/pmSuggestionService.js). This keeps the answer
// for that cause and line: dismissed (not suggested again), or added (with how often the
// cause came back before, so the app can say whether the task helped).

const mongoose = require('mongoose');

const { Schema } = mongoose;

const PMSuggestionSchema = new Schema({
  line: { type: Schema.Types.ObjectId, ref: 'Line', required: true },
  // The root cause's key (RootCause.key), as issues store it
  rootCause: { type: String, required: true, trim: true },
  status: { type: String, enum: ['dismissed', 'added'], required: true },
  by: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  at: { type: Date, default: Date.now },
  // For an added task: the PM check it was added to (a plan of the kind "pm"), and how many
  // times the cause was fixed on the line in the four weeks before
  plan: { type: Schema.Types.ObjectId, ref: 'CheckPlan', default: null },
  timesBefore: { type: Number, default: null }
}, { timestamps: true });

// One answer per cause and line
PMSuggestionSchema.index({ line: 1, rootCause: 1 }, { unique: true });

module.exports = mongoose.model('PMSuggestion', PMSuggestionSchema);
