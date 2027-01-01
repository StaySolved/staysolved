// models/ShiftHandover.js
// The note one shift leaves for the next: for the whole plant, and for
// an area, a line or a trade, one each per shift and date. Written on
// the Shift Report by whoever may write the handover; each save keeps the version it
// replaced, and each reader can say they have read it (services/handoverService.js).

const mongoose = require('mongoose');

const ShiftHandoverSchema = new mongoose.Schema({
  shiftDate: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ }, // the date the shift started
  // The shift's own key, and what it was called when the note was written
  shiftKey: { type: String, required: true },
  shiftName: { type: String },
  // What it is for: the whole plant (no item), an area or a line of the tree, or a trade
  about: {
    kind: { type: String, enum: ['plant', 'area', 'line', 'trade'], default: 'plant' },
    item: { type: mongoose.Schema.Types.ObjectId, default: null },
    // Its name when the note was written
    name: { type: String, trim: true, maxlength: 200, default: '' }
  },
  note: { type: String, trim: true, maxlength: 2000, default: '' },
  writtenBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  // The versions it replaced, oldest first
  history: [{
    _id: false,
    note: { type: String, maxlength: 2000 },
    by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    at: { type: Date }
  }],
  // Who has said they read it, and when (the version they read is the one before readAt)
  readBy: [{
    _id: false,
    person: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    name: { type: String },
    at: { type: Date }
  }]
}, { timestamps: true });

ShiftHandoverSchema.index({ shiftDate: 1, shiftKey: 1, 'about.kind': 1, 'about.item': 1 }, { unique: true });

module.exports = mongoose.models.ShiftHandover || mongoose.model('ShiftHandover', ShiftHandoverSchema);
