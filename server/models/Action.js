// server/models/Action.js
// One action: something to be done, with an owner, a date or an occasion,
// and a state. It hangs on anything (an issue, a line or another asset, a safety finding, an
// audit finding, a hold, a kaizen) or stands alone (the morning meeting's).
//   - Its date can be an occasion in words: "the next shutdown", "before this tool runs next".
//   - The first date is kept and each move is counted.
//   - It can be parked, with a reason and a date to look again.
//   - It can be passed up to a person, and the sender sees when that person opened it.
// Read and written through services/actionService.js only.

const mongoose = require('mongoose');

const STATES = ['open', 'done', 'parked', 'dropped'];
// What an action can hang on. null: it stands alone.
const ABOUT = ['issue', 'line', 'asset', 'safety', 'audit', 'hold', 'kaizen', 'problem_solving', 'launch'];
const DAY = /^\d{4}-\d{2}-\d{2}$/;

const person = { person: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }, name: { type: String } };
const when = {
  // A day, YYYY-MM-DD, or an occasion in words; one of the two, or neither (no date yet)
  date: { type: String, match: DAY, default: null },
  occasion: { type: String, trim: true, maxlength: 100, default: null }
};

const ActionSchema = new mongoose.Schema({
  what: { type: String, required: true, trim: true, minlength: 1, maxlength: 500 },
  owner: person,
  due: when,
  // As it was first said, and how many times it has moved since
  firstDue: when,
  moves: { type: Number, default: 0 },
  state: { type: String, enum: STATES, default: 'open' },
  parked: {
    reason: { type: String, trim: true, maxlength: 300 },
    lookAgainOn: { type: String, match: DAY },
    at: { type: Date },
    by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }
  },
  // Why it was dropped, where it was
  droppedReason: { type: String, trim: true, maxlength: 300 },
  // What it hangs on, named as it was then
  about: {
    kind: { type: String, enum: [...ABOUT, null], default: null },
    item: { type: mongoose.Schema.Types.ObjectId, default: null },
    name: { type: String, trim: true, maxlength: 200 },
    // Where the app can lead to it: the line, for an issue
    line: { type: mongoose.Schema.Types.ObjectId, ref: 'Line', default: null }
  },
  passedUp: {
    to: person,
    by: person,
    at: { type: Date },
    // When the person it was passed to first opened it
    openedAt: { type: Date }
  },
  notes: [{
    _id: false,
    text: { type: String, required: true, trim: true, maxlength: 1000 },
    by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    name: { type: String },
    at: { type: Date, default: Date.now },
    // A photo's address in the shared file storage, where the note has one
    photo: { type: String }
  }],
  doneAt: { type: Date },
  doneBy: person,
  // Where the record it hangs on asks for it (a safety incident does): done is not the end,
  // someone who manages that record says it was done and whether it worked
  check: {
    asked: { type: Boolean, default: false },
    by: person,
    at: { type: Date },
    // effective, partially_effective, ineffective
    effectiveness: { type: String, trim: true, maxlength: 40 }
  },
  createdBy: person
}, { timestamps: true });

ActionSchema.index({ state: 1, 'owner.person': 1 });
ActionSchema.index({ state: 1, 'due.date': 1 });
ActionSchema.index({ 'about.kind': 1, 'about.item': 1 });
ActionSchema.index({ 'passedUp.to.person': 1, state: 1 });

module.exports = mongoose.model('Action', ActionSchema);
module.exports.STATES = STATES;
module.exports.ABOUT = ABOUT;
