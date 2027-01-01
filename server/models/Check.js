// server/models/Check.js
// One time a check was done. It keeps
// the plan's questions as they read when it was started, so the record still says what was
// asked after the plant changes the plan. Each answer keeps who gave it and when (the shape
// of an answer is services/fieldService.js's), so a check can stay open across a shift change.
const mongoose = require('mongoose');
const { FieldSchema, AnswerSchema } = require('./schemas/field');

// missed: nobody did it in its period, and someone said why
const STATES = ['open', 'done', 'missed'];
const person = { person: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }, name: { type: String } };

const CheckSchema = new mongoose.Schema({
  plan: { type: mongoose.Schema.Types.ObjectId, ref: 'CheckPlan', required: true },
  // As the plan read when the check was started
  name: { type: String, required: true },
  kind: { type: String, required: true },
  place: {
    item: { type: mongoose.Schema.Types.ObjectId, ref: 'Asset', default: null },
    name: { type: String }
  },
  // The period it was due in, where its plan has one: { key, every, date, shift, fromHour, toHour }
  period: { type: mongoose.Schema.Types.Mixed, default: undefined },
  // Finished after its period ended, and why; or never done in it, and why
  late: { type: Boolean, default: false },
  lateReason: { type: String, trim: true, maxlength: 300 },
  missedReason: { type: String, trim: true, maxlength: 300 },
  // What asked for it, where an event did: { event, issue?, run?, changeover?, says }
  askedBy: { type: mongoose.Schema.Types.Mixed, default: undefined },
  asked: { type: [FieldSchema], default: [] },
  // The steps someone has started, where the check times them: { [field key]: { at, by: { person, name } } }
  started: { type: mongoose.Schema.Types.Mixed, default: undefined },
  // What to bring, as the plan said when it was started
  needs: { type: String },
  answers: { type: [AnswerSchema], default: [] },
  state: { type: String, enum: STATES, default: 'open' },
  startedBy: person,
  startedAt: { type: Date, default: Date.now },
  doneBy: person,
  doneAt: { type: Date },
  // Answers corrected after the check was done: the original is kept here, and the answer
  // above is the right one (services/checkService.js, correct)
  corrections: [{
    _id: false,
    field: { type: String },
    name: { type: String },
    was: { type: String },
    now: { type: String },
    reason: { type: String, trim: true, maxlength: 300 },
    by: person,
    at: { type: Date }
  }],
  // The gauge used, where the check named one: as it stood then (overdue: its calibration was late)
  gauge: {
    item: { type: mongoose.Schema.Types.ObjectId, ref: 'Asset' },
    name: { type: String },
    overdue: { type: Boolean },
    lastCalibrated: { type: Date }
  },
  // The key the finish came with (utils/clientKey.js): a finish sent twice is done once
  doneKey: { type: String, default: null },
  // A second person confirms it, where the plan asks for one
  // A first-piece check, as its plan said when it was started
  firstPiece: { type: Boolean, default: false },
  secondPerson: {
    needed: { type: Boolean, default: false },
    by: person,
    at: { type: Date }
  },
  // What its failed answers raised, where the plan says they raise something: { kind: 'action' | 'call' | 'hold', item }
  raised: { type: mongoose.Schema.Types.Mixed, default: undefined },
  // Once done: how many answers have a verdict of their own (a pass, a reading inside its
  // limits) and how many of those failed
  result: {
    judged: { type: Number },
    failed: { type: Number },
    // Answers that passed outside their warning limit
    warned: { type: Number },
    // Where it has score questions: the score as a share of the top (0 to 100), and the
    // same under each heading: { [heading]: 0..100 }
    score: { type: Number },
    scores: { type: mongoose.Schema.Types.Mixed }
  },
  // The score its plan aimed for when it was done (0 to 100)
  target: { type: Number }
}, {
  timestamps: true,
  // Two people saving the same check at once (both finishing it): the second is refused
  // (409), so its failed answers raise nothing twice
  optimisticConcurrency: true
});

CheckSchema.index({ state: 1, 'place.item': 1 });
CheckSchema.index({ plan: 1, startedAt: -1 });
CheckSchema.index({ plan: 1, 'period.key': 1 });
CheckSchema.index({ kind: 1, doneAt: -1 });
// One open check of a plan at a place (and per changeover that asked for it): two people
// starting it at the same moment get the same check (services/checkService.js)
CheckSchema.index({ plan: 1, 'place.item': 1, 'askedBy.changeover': 1 }, { unique: true, partialFilterExpression: { state: 'open' } });

module.exports = mongoose.model('Check', CheckSchema);
module.exports.STATES = STATES;
