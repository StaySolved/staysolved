// server/models/SheetChange.js
// The history of a setup sheet (models/SetupSheet.js): one record per value that changed,
// with who, when and why. Written by services/setupSheetService.js; never changed after.
//   standard       the standard was changed
//   deviation      a value was changed at the line
//   set_back       a value changed at the line was set back to the standard
//   made_standard  a value changed at the line was made the standard
//   copied         the value came in when another sheet's values were copied to this one

const mongoose = require('mongoose');

const WHAT = ['standard', 'deviation', 'set_back', 'made_standard', 'copied'];

const SheetChangeSchema = new mongoose.Schema({
  sheet: { type: mongoose.Schema.Types.ObjectId, ref: 'SetupSheet', required: true },
  line: { type: mongoose.Schema.Types.ObjectId, ref: 'Line', required: true },
  what: { type: String, enum: WHAT, required: true },
  // The setting, by its key, and as it was named then
  field: { type: String, required: true },
  name: { type: String, required: true },
  unit: { type: String },
  // In words, as they read then (an option's name, "yes"); null where there was none
  from: { type: String, default: null },
  to: { type: String, default: null },
  reason: { type: String, default: '' },
  run: { type: mongoose.Schema.Types.ObjectId, ref: 'Run', default: null },
  by: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  at: { type: Date, default: Date.now }
});

SheetChangeSchema.index({ sheet: 1, at: -1 });
SheetChangeSchema.index({ line: 1, at: -1 });

module.exports = mongoose.model('SheetChange', SheetChangeSchema);
module.exports.WHAT = WHAT;
