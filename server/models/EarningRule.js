// server/models/EarningRule.js
// How a leave type is earned by one of the plant's groups of people:
// all at the start of the leave year, or a share each month; more with years of service; a
// wait after hire; a share, all or none for a first part year; the most that can be held; how
// much carries over and when that expires; how far ahead may be advanced. One person can have
// an exception, with a reason. services/earningService.js runs it.

const mongoose = require('mongoose');

const { ObjectId } = mongoose.Schema.Types;

const EarningRuleSchema = new mongoose.Schema({
  type: { type: String, required: true, trim: true },
  group: { type: String, required: true, trim: true },
  mode: { type: String, enum: ['year_start', 'each_month'], default: 'year_start' },
  hoursPerYear: { type: Number, required: true, min: 0, max: 5000 },
  // From so many years of service, so many hours a year instead
  serviceBands: [{ _id: false, afterYears: { type: Number, min: 0, max: 60 }, hoursPerYear: { type: Number, min: 0, max: 5000 } }],
  waitDays: { type: Number, default: 0, min: 0, max: 3650 },
  firstYear: { type: String, enum: ['share', 'full', 'none'], default: 'share' },
  // Hours; none: no limit
  maxHeld: { type: Number, default: null, min: 0, max: 10000 },
  // Hours that carry into the next leave year (none: all of it), and the months after which what carried expires (0: never)
  carryOver: { type: Number, default: null, min: 0, max: 10000 },
  carryExpiresMonths: { type: Number, default: 0, min: 0, max: 24 },
  // How many hours a manager may let a person take before they have them
  advanceHours: { type: Number, default: 0, min: 0, max: 1000 },
  exceptions: [{ _id: false, person: { type: ObjectId, ref: 'User' }, hoursPerYear: { type: Number, min: 0, max: 5000 }, reason: { type: String, trim: true, maxlength: 300 } }],
  updatedBy: { type: ObjectId, ref: 'User' }
}, { timestamps: true });

EarningRuleSchema.index({ type: 1, group: 1 }, { unique: true });

module.exports = mongoose.model('EarningRule', EarningRuleSchema);
