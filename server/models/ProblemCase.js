// server/models/ProblemCase.js
// A problem-solving record: a chronic problem, or one from outside the
// floor, worked to its cause. It points at what it covers (calls, holds), at its containment
// (a temporary fix or a hold) and at what was changed (a setting, a check, a document); its
// actions are Actions hung on it. services/problemCaseService.js is the one writer.

const mongoose = require('mongoose');
const softDelete = require('./plugins/softDeletePlugin');

const { ObjectId, Mixed } = mongoose.Schema.Types;
const person = { person: { type: ObjectId, ref: 'User' }, name: { type: String, trim: true } };

// The steps it goes through: each has a day it is due by (from its kind) and when it was done
const STEPS = ['contain', 'cause', 'close'];
// Where it came from: the floor (a problem that keeps coming back), a customer, a supplier
const SOURCES = ['floor', 'customer', 'supplier'];
// What was changed to fix it, each a link to that record
const CHANGED = ['setting', 'check', 'document', 'other'];

const ProblemCaseSchema = new mongoose.Schema({
  number: { type: String, unique: true },
  // A key of the plant's list "problem_solving_kinds"
  kind: { type: String, required: true, trim: true },
  title: { type: String, required: true, trim: true, maxlength: 200 },
  source: { type: String, enum: SOURCES, default: 'floor' },
  // Who it came from, outside the floor (a customer, a supplier, their reference)
  from: { type: String, trim: true, maxlength: 200, default: '' },
  // What it is about on the floor: a problem of the plant's, on a line or the whole plant
  problem: { type: ObjectId, ref: 'Problem', default: null },
  line: { type: ObjectId, ref: 'Asset', default: null },

  owner: person,
  team: [person],

  // The calls and holds it covers; new calls of its problem join it while it is open
  calls: [{ type: ObjectId, ref: 'Issue' }],
  holds: [{ type: ObjectId, ref: 'Hold' }],
  // Its containment is a temporary fix or a hold it points at, never a second record
  containment: {
    kind: { type: String, enum: ['temporary_fix', 'hold', null], default: null },
    item: { type: ObjectId, default: null },
    says: { type: String, trim: true, maxlength: 300, default: '' }
  },

  // Each step's day (from the kind, when it was opened) and when it was done
  steps: {
    contain: { due: Date, doneAt: Date },
    cause: { due: Date, doneAt: Date },
    close: { due: Date, doneAt: Date }
  },

  // Its cause, kept here: it rewrites no fix. Optionally one of the plant's root causes.
  cause: {
    says: { type: String, trim: true, maxlength: 2000, default: '' },
    rootCause: { type: String, trim: true, default: '' }
  },
  // What was changed, each a link to that record: { kind, item, says }
  changed: [{
    _id: false,
    kind: { type: String, enum: CHANGED },
    item: { type: ObjectId, default: null },
    says: { type: String, trim: true, maxlength: 300 }
  }],
  // Waiting on an answer from outside (a customer, a supplier, a lab)
  waitingOn: {
    what: { type: String, trim: true, maxlength: 300, default: '' },
    since: { type: Date, default: null }
  },
  // The answers to its kind's own questions (services/fieldService.js)
  answers: { type: Mixed, default: [] },

  state: { type: String, enum: ['open', 'closed'], default: 'open', index: true },
  closed: {
    by: person,
    at: Date,
    // Someone other than the owner says the fix held
    confirmedBy: person,
    note: { type: String, trim: true, maxlength: 1000 }
  },
  // Each time it came back after closing and was opened again
  reopened: [{
    _id: false,
    at: Date,
    call: { type: ObjectId, ref: 'Issue' },
    was: { by: person, at: Date, confirmedBy: person }
  }],
  // What happened to it, in order
  history: [{
    _id: false,
    at: { type: Date, default: Date.now },
    by: person,
    says: { type: String, trim: true, maxlength: 500 }
  }],
  createdBy: person
}, { timestamps: true });

ProblemCaseSchema.index({ state: 1, problem: 1, line: 1 });
ProblemCaseSchema.index({ calls: 1 });

// PS, the year, and the next that year (PS2026-0007), from the highest so far
ProblemCaseSchema.pre('save', async function number() {
  if (!this.isNew || this.number) return;
  const prefix = `PS${new Date().getFullYear()}-`;
  const last = await this.constructor.findOne({ number: new RegExp(`^${prefix}`) }).setOptions({ includeDeleted: true })
    .sort({ number: -1 }).select('number').lean();
  this.number = `${prefix}${String(last ? Number(last.number.slice(prefix.length)) + 1 : 1).padStart(4, '0')}`;
});

ProblemCaseSchema.plugin(softDelete);

const ProblemCase = mongoose.model('ProblemCase', ProblemCaseSchema);
Object.assign(ProblemCase, { STEPS, SOURCES, CHANGED });

module.exports = ProblemCase;
