// server/models/LeaveLine.js
// One line in a person's leave ledger: every change to a balance is
// one of these, and the balance is their sum, so a change of rule never rewrites last year.
// Kept in minutes, signed: earned and carried add, taken and expired take away, a correction
// either way with a reason from the plant's list. services/leaveService.js is the one writer.

const mongoose = require('mongoose');

const { ObjectId } = mongoose.Schema.Types;
const KINDS = ['opening', 'earned', 'taken', 'returned', 'carried', 'expired', 'corrected'];

const LeaveLineSchema = new mongoose.Schema({
  person: { type: ObjectId, ref: 'User', required: true },
  // A key of the plant's list "leave_types"
  type: { type: String, required: true, trim: true },
  kind: { type: String, enum: KINDS, required: true },
  minutes: { type: Number, required: true },
  // The day it counts from (a leave taken on its day; an earning on the day it was earned)
  at: { type: Date, required: true },
  // A correction's reason (a key of "hr_correction_reasons") and its note
  reason: { type: String, trim: true, default: '' },
  note: { type: String, trim: true, maxlength: 500, default: '' },
  // The request it was taken by, where it was
  request: { type: ObjectId, default: null },
  // Earning: the leave year it belongs to (its first day), and what a line made by the engine
  // is ("year" earned, "carry", "carry_expiry"), so it is written once (services/earningService.js)
  year: { type: String, default: '' },
  marker: { type: String, default: '' },
  // A carry-over line: how much was carried (its own minutes are 0: nothing changes hands)
  carriedMinutes: { type: Number, default: 0 },
  // The pay period it was sent to payroll in (its first day), once that period is closed
  paidIn: { type: String, default: '' },
  by: { person: { type: ObjectId, ref: 'User' }, name: String }
}, { timestamps: true });

LeaveLineSchema.index({ person: 1, type: 1, at: 1 });
// A line the earning engine writes is written once: two runs at the same moment (the daily
// one and "Run now") collide here, and the second one's line is not written
LeaveLineSchema.index({ person: 1, type: 1, year: 1, marker: 1 }, { unique: true, partialFilterExpression: { year: { $gt: '' } } });

const LeaveLine = mongoose.model('LeaveLine', LeaveLineSchema);
LeaveLine.KINDS = KINDS;

module.exports = LeaveLine;
