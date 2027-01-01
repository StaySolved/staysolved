// server/models/CallKind.js
// The kinds of call the floor can send. A call is a problem from the
// plant's list, or one of the plant's other kinds: waiting for material, need quality, need
// help. The plant names its kinds. Each has an icon and a word, never a colour (on the
// board colour means state, the same for every plant), its own count, and two rules:
//   asksFix      closing a call of this kind asks for a root cause and what was done (a
//                problem does); without it a call is closed with one tap and a note
//   countedOnly  one tap, and it closes itself: something the person already dealt with
//                (a jam the operator cleared), kept so it can be counted
// and one place: forQuality, a call quality answers, listed on the Quality Overview while it
// waits.
// One kind is the code's: "problem" (builtIn). Its calls pick from the plant's problem list
// and are what the charts about causes and fixes count. It can be renamed, never removed.
// Read through services/callKindService.js.

const mongoose = require('mongoose');
const softDeletePlugin = require('./plugins/softDeletePlugin');
const namesPlugin = require('./plugins/namesPlugin');

// The icons a kind can have (names of the client's icon set)
const ICONS = ['alert-triangle', 'package', 'clipboard-check', 'hand', 'wrench', 'truck', 'thermometer', 'droplet', 'zap', 'users', 'broom', 'help-circle'];

const CallKindSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, minlength: 1, maxlength: 50 },
  icon: { type: String, enum: ICONS, default: 'help-circle' },
  asksFix: { type: Boolean, default: false },
  countedOnly: { type: Boolean, default: false },
  // A call for quality: the Quality Overview lists it while it is open
  forQuality: { type: Boolean, default: false },
  // 'problem' for the one kind the code relies on; null for the plant's own
  builtIn: { type: String, enum: ['problem', null], default: null },
  // Its place in the list
  order: { type: Number, default: 0 },
  addedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null }
}, { timestamps: true });

// A kind can be switched off: no longer offered on the report form, kept on its calls
CallKindSchema.plugin(softDeletePlugin, { switchOff: true });
CallKindSchema.plugin(namesPlugin);

// What a plant starts with; it renames, adds and switches off from there
CallKindSchema.statics.STARTERS = [
  { name: 'Problem', icon: 'alert-triangle', asksFix: true, builtIn: 'problem' },
  { name: 'Waiting for material', icon: 'package' },
  { name: 'Need quality', icon: 'clipboard-check', forQuality: true },
  { name: 'Need help', icon: 'hand' },
  { name: 'Cleared it myself', icon: 'wrench', countedOnly: true }
];
CallKindSchema.statics.ICONS = ICONS;

module.exports = mongoose.model('CallKind', CallKindSchema);
