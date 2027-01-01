// server/models/ThingNote.js
// A note on a line, or on anything in the plant's tree, with no call behind it: a
// contractor's visit, a setting changed by hand, a guard taken off for cleaning
// (services/thingNoteService.js). It shows on the line's timeline.

const mongoose = require('mongoose');

if (mongoose.models.ThingNote) {
  module.exports = mongoose.models.ThingNote;
  return;
}

const ThingNoteSchema = new mongoose.Schema({
  // What it is about: a line, a station, a tooling, an area
  thing: { type: mongoose.Schema.Types.ObjectId, ref: 'Asset', required: true },
  // The line it is on, where it is a line or under one: the timeline reads it by this
  line: { type: mongoose.Schema.Types.ObjectId, ref: 'Asset', default: null },
  words: { type: String, required: [true, 'Say what the note is'], trim: true, maxlength: [1000, 'A note cannot exceed 1000 characters'] },
  by: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  at: { type: Date, default: Date.now }
});

ThingNoteSchema.index({ line: 1, at: -1 });
ThingNoteSchema.index({ thing: 1, at: -1 });

module.exports = mongoose.model('ThingNote', ThingNoteSchema);
