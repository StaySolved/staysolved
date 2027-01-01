// server/models/HrSettings.js
// HR's settings for the plant (one record): when the leave year starts (the calendar year, a
// date the plant sets, or each person's start date), and the pay period for payroll.

const mongoose = require('mongoose');

const HrSettingsSchema = new mongoose.Schema({
  _singleton: { type: Boolean, default: true, unique: true },
  leaveYear: {
    starts: { type: String, enum: ['calendar', 'date', 'hire'], default: 'calendar' },
    // MM-DD, where it starts on a date
    date: { type: String, match: /^\d{2}-\d{2}$/, default: '01-01' }
  },
  payPeriod: {
    length: { type: String, enum: ['week', 'two_weeks', 'half_month', 'month'], default: 'two_weeks' },
    // A day a period starts on (the first period), for weekly and two-weekly periods
    anchor: { type: String, match: /^\d{4}-\d{2}-\d{2}$/, default: '2026-01-05' }
  },
  // The fields of an employee record (services/fieldService.js), each with `area` ('contact'
  // or 'record') and `officeOnly` (never shown to the person themself)
  recordFields: { type: mongoose.Schema.Types.Mixed, default: [] },
  // Days nobody may take time off that needs approving (a busy season, an audit week)
  closedDays: [{ _id: false, from: { type: String, match: /^\d{4}-\d{2}-\d{2}$/ }, to: { type: String, match: /^\d{4}-\d{2}-\d{2}$/ }, why: { type: String, trim: true, maxlength: 200 } }],
  updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }
}, { timestamps: true });

HrSettingsSchema.statics.get = async function get() {
  return (await this.findOne({ _singleton: true }).lean()) || { leaveYear: { starts: 'calendar', date: '01-01' }, payPeriod: { length: 'two_weeks', anchor: '2026-01-05' }, closedDays: [] };
};

module.exports = mongoose.model('HrSettings', HrSettingsSchema);
