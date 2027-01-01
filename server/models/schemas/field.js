// models/schemas/field.js
// The two shapes of "questions the plant writes" (services/fieldService.js), for any model
// that holds them: a field's definition, and an answer. A model stores what the service
// hands it and never builds either by hand.

const mongoose = require('mongoose');

const TYPES = ['text', 'number', 'choice', 'list', 'yes_no', 'pass_fail', 'score', 'reading', 'date', 'person', 'thing', 'photo'];

const OptionSchema = new mongoose.Schema({
  key: { type: String, required: true },
  name: { type: String, required: true, trim: true },
  names: { type: mongoose.Schema.Types.Mixed, default: {} },
  retired: { type: Boolean }
}, { _id: false });

const FieldSchema = new mongoose.Schema({
  // Never changes: answers name their field by it
  key: { type: String, required: true, match: /^[a-z0-9_]{1,40}$/ },
  name: { type: String, required: true, trim: true },
  names: { type: mongoose.Schema.Types.Mixed, default: {} },
  type: { type: String, required: true, enum: TYPES },
  required: { type: Boolean, default: false },
  order: { type: Number, default: 0 },
  help: { type: String, default: '' },
  // A heading it sits under, where a form groups its fields
  group: { type: String },
  // Retired: no longer asked, kept so that old answers still have their question
  retired: { type: Boolean, default: false },
  unit: { type: String },
  min: { type: Number },
  max: { type: Number },
  options: { type: [OptionSchema], default: undefined },
  // The key of the plant's list it chooses from (type "list"; services/listService.js)
  list: { type: String },
  // A step of a checklist: how many minutes it is expected to take, and the keys of the
  // steps that come first (it is not answered before they are)
  minutes: { type: Number },
  after: { type: [String], default: undefined },
  // A reading: a warning limit inside the limit (outside it the answer still passes, and
  // asks for an adjustment); how many pieces are measured each time (a sample); and the
  // limit it watches in place of its own ("product:weight": the limit of that name on the
  // product that is running, services/limitService.js)
  warnMin: { type: Number },
  warnMax: { type: Number },
  pieces: { type: Number },
  watch: { type: String },
  // On a check that was started: the product whose limit the question took (its name)
  limitsOf: { type: String }
}, { _id: false });

const AnswerSchema = new mongoose.Schema({
  field: { type: String, required: true },
  // As the question read when it was answered
  name: { type: String, required: true },
  type: { type: String, required: true, enum: TYPES },
  value: { type: mongoose.Schema.Types.Mixed, required: true },
  // The answer in words where the value is a key or an id (an option, a person, a thing)
  says: { type: String },
  // What the person adds to the answer in their own words (an audit's comment on a score)
  note: { type: String, trim: true, maxlength: 500 },
  unit: { type: String },
  min: { type: Number },
  max: { type: Number },
  // Inside the limit and outside the warning limit: it passes, and asks for an adjustment
  warn: { type: Boolean },
  // What was answered before this, oldest first (fail, adjust, check again; a wrong entry
  // corrected): [{ value, ok, by, at }]
  tries: { type: [mongoose.Schema.Types.Mixed], default: undefined },
  // The answer's own verdict (a reading inside its limits, a pass); null where the type has none
  ok: { type: Boolean, default: null },
  // Typed by a person, or sent by a device
  source: { type: String, enum: ['person', 'device'], default: 'person' },
  by: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  at: { type: Date }
}, { _id: false });

module.exports = { FieldSchema, AnswerSchema, OptionSchema };
