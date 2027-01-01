// server/models/LeaveRequest.js
// Time off asked for: a leave type, the days, and the minutes
// each day costs (the hours the person was due to work then). Approved, its "taken" lines are
// written in the ledger; called off after that, "returned" lines give them back.
// services/leaveRequestService.js is the one writer.

const mongoose = require('mongoose');

const { ObjectId } = mongoose.Schema.Types;
const person = { person: { type: ObjectId, ref: 'User' }, name: { type: String, trim: true } };
const STATES = ['asked', 'approved', 'refused', 'cancel_asked', 'cancelled'];

const LeaveRequestSchema = new mongoose.Schema({
  person: { type: ObjectId, ref: 'User', required: true, index: true },
  type: { type: String, required: true, trim: true },
  from: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
  to: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
  // Each day and what it costs (0 for a day the person was not due)
  days: [{ _id: false, day: String, minutes: Number }],
  minutes: { type: Number, required: true },
  note: { type: String, trim: true, maxlength: 500, default: '' },
  state: { type: String, enum: STATES, default: 'asked', index: true },
  // Who may answer it: whom the person reports to (or their stand-in), and anyone up that line
  approvers: [{ type: ObjectId, ref: 'User' }],
  // A second approval, over the plant's length, by the first approver's own manager
  needsSecond: { type: Boolean, default: false },
  answers: [{ _id: false, by: person, at: Date, said: { type: String, enum: ['approved', 'refused'] }, why: String, over: String }],
  // Over how many of a crew or trade may be off, said with a reason
  overWhy: { type: String, trim: true, maxlength: 300, default: '' },
  cancelWhy: { type: String, trim: true, maxlength: 300, default: '' }
}, { timestamps: true });

LeaveRequestSchema.index({ state: 1, from: 1, to: 1 });

const LeaveRequest = mongoose.model('LeaveRequest', LeaveRequestSchema);
LeaveRequest.STATES = STATES;

module.exports = LeaveRequest;
