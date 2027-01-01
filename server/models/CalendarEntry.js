// models/CalendarEntry.js
// The plant's calendar: its holidays and shutdowns. An entry is one day or a
// run of days, and is for the whole plant or for some crews or areas: the paint shop is
// down for a week while the rest of the plant runs; nights are off on the holiday's eve.
// A one-day holiday can come back every year on the same date.
//
// From the calendar and the crews' patterns the app says which crew is on and how many
// hours a person was due to work on a day (services/calendarService.js, crewService.js).
// It closes days; it is no roster and decides nothing about pay.

const mongoose = require('mongoose');
const softDeletePlugin = require('./plugins/softDeletePlugin');
const namesPlugin = require('./plugins/namesPlugin');
const { CALENDAR_KIND } = require('../constants/statusEnums');

const DAY = /^\d{4}-\d{2}-\d{2}$/;
// A shutdown can run for months (a rebuild), not for years
const MAX_DAYS = 366;

const CalendarEntrySchema = new mongoose.Schema({
  name: {
    type: String,
    required: true,
    trim: true,
    minlength: 1,
    maxlength: 80
  },
  kind: {
    type: String,
    enum: CALENDAR_KIND.values,
    default: CALENDAR_KIND.HOLIDAY
  },
  // The first and the last day it closes, YYYY-MM-DD in the plant (one day: the same)
  from: { type: String, required: true, match: DAY },
  to: { type: String, required: true, match: DAY },
  // A one-day entry that comes back on the same date every year, from its first year on
  everyYear: { type: Boolean, default: false },
  // Who it is for. Both empty: the whole plant.
  crews: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Crew' }],
  areas: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Asset' }],
  note: { type: String, trim: true, maxlength: 300, default: '' },
  addedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    default: null
  }
}, { timestamps: true });

CalendarEntrySchema.plugin(softDeletePlugin);
CalendarEntrySchema.plugin(namesPlugin);
CalendarEntrySchema.index({ from: 1, to: 1 });

CalendarEntrySchema.statics.MAX_DAYS = MAX_DAYS;

module.exports = mongoose.model('CalendarEntry', CalendarEntrySchema);
