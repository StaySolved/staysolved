// models/Absence.js
// Who is absent: one tick a supervisor sets on a person for a shift, or from
// a time in it, and nothing more. No kind and no reason: the kind of an absence belongs to
// HR, where a plant switches that on. It is kept with that shift's report, by the shift's
// own key and the day the shift started, and no page adds up a person's absences.

const mongoose = require('mongoose');

const AbsenceSchema = new mongoose.Schema({
  person: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  shiftDate: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ }, // the day the shift started
  // The shift's own key, and what it was called when the tick was set
  shiftKey: { type: String, required: true },
  shiftName: { type: String },
  // Absent from this moment of the shift; none: for the whole shift
  from: { type: Date, default: null },
  markedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  // With HR on: what kind it was (a key of "absence_kinds"), and the leave it became
  kind: { type: String, trim: true, default: '' },
  leaveLines: [{ type: mongoose.Schema.Types.ObjectId, ref: 'LeaveLine' }]
}, { timestamps: true });

AbsenceSchema.index({ person: 1, shiftDate: 1, shiftKey: 1 }, { unique: true });
AbsenceSchema.index({ shiftDate: 1, shiftKey: 1 });

module.exports = mongoose.models.Absence || mongoose.model('Absence', AbsenceSchema);
