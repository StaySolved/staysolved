// server/models/SignOff.js
// A person signed off on a line or a skill (services/signOffService.js): who signed them off
// and when, until when where it lapses, and when it was taken back with why. It says who can
// run what; the cover page shows where nobody on shift is signed off.

const mongoose = require('mongoose');

if (mongoose.models.SignOff) {
  module.exports = mongoose.models.SignOff;
  return;
}

const person = { person: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }, name: { type: String } };

const SignOffSchema = new mongoose.Schema({
  person: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  // What it is on: a line of the tree, or one of the plant's skills (config/lists.js: skills)
  on: {
    kind: { type: String, enum: ['line', 'skill'], required: true },
    item: { type: mongoose.Schema.Types.ObjectId, ref: 'Asset', default: null },
    key: { type: String, default: null },
    // Its name when the sign-off was given
    name: { type: String, trim: true, maxlength: 200 }
  },
  by: person,
  at: { type: Date, default: Date.now },
  // The last day it holds, where it lapses (YYYY-MM-DD)
  until: { type: String, match: /^\d{4}-\d{2}-\d{2}$/, default: null },
  takenBack: {
    at: { type: Date },
    by: person,
    why: { type: String, trim: true, maxlength: 300 }
  }
});

SignOffSchema.index({ person: 1, 'on.kind': 1, 'on.item': 1, 'on.key': 1 });

module.exports = mongoose.model('SignOff', SignOffSchema);
