// server/models/Launch.js
// A launch: something coming in or changing, with what it covers, its
// stages (taken from its kind when it opened), each with its readiness lines and a sign-off
// from each function the plant names, its two dates (the plant's and the customer's), and
// what the trial runs taught. Its open points are Actions hung on it.
// services/launchService.js is the one writer.

const mongoose = require('mongoose');
const softDelete = require('./plugins/softDeletePlugin');

const { ObjectId } = mongoose.Schema.Types;
const person = { person: { type: ObjectId, ref: 'User' }, name: { type: String, trim: true } };
const STATES = ['active', 'on_hold', 'cancelled', 'released'];
// What a readiness line can point at, so it shows how that record stands
const LINKS = ['document', 'check', 'training', null];

const dateSchema = new mongoose.Schema({
  date: { type: Date, default: null },
  // The first date said, kept; each change after it is a move, with why
  first: { type: Date, default: null },
  moves: [{ _id: false, from: Date, to: Date, why: String, by: person, at: Date }]
}, { _id: false });

const stageSchema = new mongoose.Schema({
  key: { type: String, required: true },
  name: { type: String, required: true },
  lines: [{
    says: { type: String, trim: true, maxlength: 200 },
    link: { kind: { type: String, enum: LINKS, default: null }, item: { type: ObjectId, default: null } },
    done: { type: Boolean, default: false },
    by: person,
    at: Date
  }],
  // One per function that signed it this time, with the open points it was signed with
  signoffs: [{
    _id: false,
    function: { type: String, required: true },
    by: person,
    at: Date,
    openPoints: [{ type: ObjectId, ref: 'Action' }]
  }],
  // How many times it was run (run again: its sign-offs and ticks start over; what was is kept)
  runs: { type: Number, default: 1 },
  before: [{ _id: false, at: Date, by: person, signoffs: mongoose.Schema.Types.Mixed }],
  doneAt: { type: Date, default: null }
}, { _id: true });

const LaunchSchema = new mongoose.Schema({
  number: { type: String, unique: true },
  // A key of the plant's list "launch_kinds"
  kind: { type: String, required: true, trim: true },
  title: { type: String, required: true, trim: true, maxlength: 200 },
  owner: person,
  state: { type: String, enum: STATES, default: 'active', index: true },
  stateWhy: { type: String, trim: true, maxlength: 500, default: '' },
  // What it covers: products, toolings (each being introduced until it is released) and lines
  products: [{ type: ObjectId, ref: 'Product' }],
  toolings: [{ type: ObjectId, ref: 'Tooling' }],
  lines: [{ type: ObjectId, ref: 'Asset' }],
  // The functions that sign each stage (keys of "launch_functions"), from its kind
  functions: [{ type: String }],
  stages: [stageSchema],
  // The stage it is at (an index into stages); all done: released
  at: { type: Number, default: 0 },
  plantDate: { type: dateSchema, default: () => ({}) },
  customerDate: { type: dateSchema, default: () => ({}) },
  // Everyone's comments, in one place
  comments: [{ _id: false, by: person, at: { type: Date, default: Date.now }, says: { type: String, trim: true, maxlength: 2000 } }],
  // A drawing, a customer's approval: documents attached
  documents: [{ type: ObjectId, ref: 'AssetDocument' }],
  // What a trial run taught, asked of the crew that ran it
  learned: [{ _id: false, run: { type: ObjectId, ref: 'Run' }, says: { type: String, trim: true, maxlength: 1000 }, by: person, at: { type: Date, default: Date.now } }],
  releasedAt: { type: Date, default: null },
  history: [{ _id: false, at: { type: Date, default: Date.now }, by: person, says: { type: String, trim: true, maxlength: 500 } }],
  createdBy: person
}, { timestamps: true });

LaunchSchema.index({ state: 1, createdAt: -1 });

// LA, the year, and the next that year (LA2026-0003), from the highest so far
LaunchSchema.pre('save', async function number() {
  if (!this.isNew || this.number) return;
  const prefix = `LA${new Date().getFullYear()}-`;
  const last = await this.constructor.findOne({ number: new RegExp(`^${prefix}`) }).setOptions({ includeDeleted: true })
    .sort({ number: -1 }).select('number').lean();
  this.number = `${prefix}${String(last ? Number(last.number.slice(prefix.length)) + 1 : 1).padStart(4, '0')}`;
});

LaunchSchema.plugin(softDelete);

const Launch = mongoose.model('Launch', LaunchSchema);
Object.assign(Launch, { STATES, LINKS });

module.exports = Launch;
