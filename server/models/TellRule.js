// models/TellRule.js
// A rule the plant writes for who is told (services/tellService.js): for this event, in
// this area, on this shift, tell these roles, trades or people, by these channels.
const mongoose = require('mongoose');
const softDeletePlugin = require('./plugins/softDeletePlugin');

// app: a notice for the person in the app. email: to the person's address.
// plant: the plant's own channels (Telegram, Slack, Teams, a webhook), once for the event.
const CHANNELS = ['app', 'email', 'plant'];

const TellRuleSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 120 },
  // One of config/events.js
  event: { type: String, required: true },
  // Only what happens in this area of the plant's tree (null: anywhere), named as it was
  area: {
    item: { type: mongoose.Schema.Types.ObjectId, ref: 'Asset', default: null },
    name: { type: String, default: '' }
  },
  // Only on this shift, by its key (null: any)
  shift: { type: String, default: null },
  // For something that has been in a state: after how many minutes in it
  after: { type: Number, min: 0, max: 60 * 24 * 60, default: null },
  // Only an urgent call
  urgentOnly: { type: Boolean, default: false },
  // Who is told
  roles: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Role' }],
  trades: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Trade' }],
  people: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
  // ...or whoever is on call this week for these trades (models/OnCall.js)
  onCall: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Trade' }],
  channels: { type: [{ type: String, enum: CHANNELS }], default: ['app'] },
  addedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null }
}, { timestamps: true });

// Switched off, a rule tells nobody and stays in the list
TellRuleSchema.plugin(softDeletePlugin, { switchOff: true });
TellRuleSchema.index({ event: 1 });

module.exports = mongoose.model('TellRule', TellRuleSchema);
module.exports.CHANNELS = CHANNELS;
