// server/models/PayPeriod.js
// A pay period sent to payroll: closed once it is sent, so a
// later correction to a day in it shows as a change in the next period. services/payrollService.js.

const mongoose = require('mongoose');

const PayPeriodSchema = new mongoose.Schema({
  start: { type: String, required: true, unique: true, match: /^\d{4}-\d{2}-\d{2}$/ },
  end: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
  closedAt: { type: Date, required: true },
  closedBy: { person: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }, name: String },
  lines: { type: Number, default: 0 }
}, { timestamps: true });

module.exports = mongoose.model('PayPeriod', PayPeriodSchema);
