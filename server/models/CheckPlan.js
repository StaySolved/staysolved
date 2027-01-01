// server/models/CheckPlan.js
// A check as the plant plans it: a set of questions done at a place in the
// tree (or nowhere in particular), of a kind (PM, an audit, a changeover checklist, an
// inspection: the plant's list "check_kinds"), with whether a second person confirms it.
// The questions are fields (services/fieldService.js). services/checkService.js is
// the one place that writes a plan or a check.
const mongoose = require('mongoose');
const softDeletePlugin = require('./plugins/softDeletePlugin');
const namesPlugin = require('./plugins/namesPlugin');
const { FieldSchema } = require('./schemas/field');

const CheckPlanSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, minlength: 1, maxlength: 120 },
  // The key of one of the plant's kinds of check (the list "check_kinds", config/lists.js)
  kind: { type: String, required: true, trim: true },
  // Where it is done: a line, an asset, any thing in the tree; null for nowhere in particular
  place: {
    item: { type: mongoose.Schema.Types.ObjectId, ref: 'Asset', default: null },
    name: { type: String, trim: true }
  },
  // Who does it: the roles it is for (none: anyone who does checks)
  roles: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Role' }],
  // What to bring: tools, parts, anything the person needs before starting
  needs: { type: String, trim: true, maxlength: 1000 },
  // What it asks
  fields: { type: [FieldSchema], default: [] },
  // When it is due (services/checkService.js works out the period): every shift, day, week
  // or month, or every so-many hours; `count` for every 2 weeks, every 4 hours. Null: it is
  // started by hand when someone wants it.
  when: {
    every: { type: String, enum: ['shift', 'day', 'week', 'month', 'hours', null], default: null },
    // ...or what asks for it: a changeover starting, a run starting, work starting on a call,
    // a fix (before the line runs again). A plan is due at a frequency or on an event, not both.
    event: { type: String, enum: ['changeover', 'run_start', 'before_work', 'after_fix', null], default: null },
    // Asked for by a changeover: only by one of this kind (models/ChangeoverKind.js); null: by any
    changeoverKind: { type: mongoose.Schema.Types.ObjectId, ref: 'ChangeoverKind', default: null },
    count: { type: Number, default: 1, min: 1 },
    // Only while its line is running (a run is open there)
    whileRunning: { type: Boolean, default: false },
    // From when it has been due this way: a period before this was never missed
    since: { type: Date }
  },
  // What a failed answer does when the check is finished: nothing, an action for the person
  // who finished it, or a call on the line the check is at
  onFail: { type: String, enum: ['nothing', 'action', 'call', 'hold'], default: 'nothing' },
  // The score an audit aims for, as a share of the top score (0 to 100), where it scores
  target: { type: Number, min: 0, max: 100, default: null },
  // A second person confirms the check before it counts as done
  secondPerson: { type: Boolean, default: false },
  // A first-piece check: only whoever may accept a first piece finishes it, and one a
  // changeover asked for that fails is asked again, so the changeover stays open until one passes
  firstPiece: { type: Boolean, default: false },
  addedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null }
}, { timestamps: true });

// Switched off, a plan is no longer started; the checks done with it stay
CheckPlanSchema.plugin(softDeletePlugin, { switchOff: true });
CheckPlanSchema.plugin(namesPlugin);
CheckPlanSchema.index({ kind: 1 });
CheckPlanSchema.index({ 'place.item': 1 });

module.exports = mongoose.model('CheckPlan', CheckPlanSchema);
