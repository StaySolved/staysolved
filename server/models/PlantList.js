// server/models/PlantList.js
// A list the plant adds for itself (suppliers, customers), for its own fields to choose
// from. Its entries are ListEntry records under `own_<id>`; services/listService.js.
const mongoose = require('mongoose');
const softDeletePlugin = require('./plugins/softDeletePlugin');
const namesPlugin = require('./plugins/namesPlugin');

const PlantListSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, minlength: 1, maxlength: 60 },
  addedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null }
}, { timestamps: true });

PlantListSchema.plugin(softDeletePlugin);
PlantListSchema.plugin(namesPlugin);
PlantListSchema.index({ name: 1 }, { unique: true, partialFilterExpression: { deletedAt: null } });

module.exports = mongoose.model('PlantList', PlantListSchema);
