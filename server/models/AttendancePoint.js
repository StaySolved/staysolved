// server/models/AttendancePoint.js
// An attendance point: scored by an unplanned
// absence of a kind that scores, while the plant has points switched on. It drops off after the
// plant's time. It is taken back only by a correction that keeps it as it was, with who and why.
// services/attendancePointService.js is the one writer.

const mongoose = require('mongoose');

const { ObjectId } = mongoose.Schema.Types;

const AttendancePointSchema = new mongoose.Schema({
  person: { type: ObjectId, ref: 'User', required: true, index: true },
  absence: { type: ObjectId, ref: 'Absence', default: null },
  // The kind of absence it came from, and its day
  kind: { type: String, required: true },
  day: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
  points: { type: Number, required: true },
  dropsOffAt: { type: Date, required: true },
  takenBack: {
    by: { person: { type: ObjectId, ref: 'User' }, name: String },
    at: Date,
    why: { type: String, trim: true, maxlength: 300 }
  }
}, { timestamps: true });

module.exports = mongoose.model('AttendancePoint', AttendancePointSchema);
