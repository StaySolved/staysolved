// models/TellMark.js
// That a rule has told of one thing that was in a state (services/tellService.js: sweep),
// so the same rule does not tell of it again each minute. Kept as long as the notices are.
const mongoose = require('mongoose');

const TellMarkSchema = new mongoose.Schema({
  rule: { type: mongoose.Schema.Types.ObjectId, ref: 'TellRule', required: true },
  // The thing: an id, or an id and a period ("<plan>:<period key>")
  item: { type: String, required: true },
  at: { type: Date, default: Date.now }
});
TellMarkSchema.index({ rule: 1, item: 1 }, { unique: true });
TellMarkSchema.index({ at: 1 }, { expireAfterSeconds: 90 * 24 * 3600 });

module.exports = mongoose.model('TellMark', TellMarkSchema);
