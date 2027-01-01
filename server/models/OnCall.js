// models/OnCall.js
// Who is on call for a trade in one week of the plant (services/tellService.js): a rule
// that tells "whoever is on call for the electricians" reaches this person that week.
const mongoose = require('mongoose');

const OnCallSchema = new mongoose.Schema({
  trade: { type: mongoose.Schema.Types.ObjectId, ref: 'Trade', required: true },
  // The first day of the plant's week it is for: "2026-11-23"
  week: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
  person: {
    person: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    name: { type: String, required: true }
  },
  setBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null }
}, { timestamps: true });
OnCallSchema.index({ trade: 1, week: 1 }, { unique: true });

module.exports = mongoose.model('OnCall', OnCallSchema);
