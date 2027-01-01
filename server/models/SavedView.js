// models/SavedView.js
// A view of a page (services/viewService.js): the page and the filters it was looked at
// with, as the page's own address query ("range=90&line=..."). Three kinds:
//   named: a person's own saved view, with a name
//   last:  how a person left the page (one per person and page)
//   role:  the view a role opens the page on (one per role and page)
const mongoose = require('mongoose');

const KINDS = ['named', 'last', 'role'];

const SavedViewSchema = new mongoose.Schema({
  kind: { type: String, enum: KINDS, required: true },
  // A page a module declares ("/issue-analytics")
  page: { type: String, required: true, maxlength: 100 },
  owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  role: { type: mongoose.Schema.Types.ObjectId, ref: 'Role', default: null },
  name: { type: String, trim: true, maxlength: 60, default: '' },
  query: { type: String, default: '', maxlength: 1000 },
  // A named view can be sent to its owner on a schedule (services/viewService.js: sendDue):
  // every day or every week on a weekday (0 is Sunday), at an hour of the plant's clock
  send: {
    every: { type: String, enum: ['day', 'week', null], default: null },
    weekday: { type: Number, min: 0, max: 6, default: 1 },
    hour: { type: Number, min: 0, max: 23, default: 7 },
    // The plant's day it was last sent on, so it goes once a day at most
    lastSentOn: { type: String, default: '' }
  }
}, { timestamps: true });

SavedViewSchema.index({ owner: 1, page: 1, kind: 1 });
SavedViewSchema.index({ role: 1, page: 1, kind: 1 });

module.exports = mongoose.model('SavedView', SavedViewSchema);
module.exports.KINDS = KINDS;
