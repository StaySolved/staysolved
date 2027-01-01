// models/Notice.js
// One thing that was sent to tell someone (services/tellService.js): what, to whom, by
// which channel, and whether it failed. A notice by the channel "app" is what the person
// reads in the app; the rest are the list of what went out.
const mongoose = require('mongoose');

const NoticeSchema = new mongoose.Schema({
  event: { type: String, required: true },
  rule: { type: mongoose.Schema.Types.ObjectId, ref: 'TellRule', default: null },
  // The person told (null: the plant's own channels)
  to: {
    person: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    name: { type: String, default: '' }
  },
  channel: { type: String, required: true },
  title: { type: String, required: true, maxlength: 300 },
  body: { type: String, default: '', maxlength: 1000 },
  // Where it leads in the app ("/dashboard")
  link: { type: String, default: '' },
  // What it is about: { kind: 'issue' | 'hold' | 'check' | 'action' | 'purchase', item, line? }
  about: { type: mongoose.Schema.Types.Mixed, default: undefined },
  state: { type: String, enum: ['sent', 'failed'], default: 'sent' },
  error: { type: String, default: '' },
  // When the person read it in the app
  readAt: { type: Date, default: null },
  at: { type: Date, default: Date.now }
});

NoticeSchema.index({ 'to.person': 1, channel: 1, at: -1 });
// The list is kept for 90 days
NoticeSchema.index({ at: 1 }, { expireAfterSeconds: 90 * 24 * 3600 });

module.exports = mongoose.model('Notice', NoticeSchema);
