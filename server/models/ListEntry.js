// server/models/ListEntry.js
// One entry of one of the plant's lists (services/listService.js is the one
// place that reads and writes it). A list is declared by the app (config/lists.js) or is
// the plant's own (models/PlantList.js). An entry has a name per language, a place in the
// list, and, where numbers depend on the list, a fixed meaning behind its name (`means`).
// Switched off, it is no longer offered and keeps its name wherever it was used.
const mongoose = require('mongoose');
const softDeletePlugin = require('./plugins/softDeletePlugin');
const namesPlugin = require('./plugins/namesPlugin');

const ListEntrySchema = new mongoose.Schema({
  // The key of the list it is in
  list: { type: String, required: true, trim: true, maxlength: 60 },
  // What records store to name it: it never changes, whatever the entry is renamed to
  key: { type: String, required: true, trim: true, maxlength: 80 },
  name: { type: String, required: true, trim: true, minlength: 1, maxlength: 80 },
  order: { type: Number, default: 0 },
  // What the entry is for, where the plant says more than a name
  description: { type: String, trim: true, maxlength: 500 },
  // One of the list's fixed meanings, where the list has them
  means: { type: String, trim: true, default: null },
  // What an entry carries beyond its name, where its list declares it (config/lists.js
  // `extra`, which checks it): a problem-solving kind's questions and step days
  extra: { type: mongoose.Schema.Types.Mixed, default: undefined },
  addedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null }
}, { timestamps: true });

ListEntrySchema.plugin(softDeletePlugin, { switchOff: true });
ListEntrySchema.plugin(namesPlugin);

ListEntrySchema.index({ list: 1, key: 1 }, { unique: true });
ListEntrySchema.index({ list: 1, order: 1 });

module.exports = mongoose.model('ListEntry', ListEntrySchema);
