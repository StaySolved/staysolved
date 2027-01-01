// server/models/Trade.js
// The plant's trades, in its own words: electrician, mechanic, die setter, quality inspector.
// A person may have one or several (User.trades), beside their role: the role says what they
// may do in the app, a trade says what they can be asked for on the floor. Nothing here is a
// permission.
const mongoose = require('mongoose');
const softDeletePlugin = require('./plugins/softDeletePlugin');
const namesPlugin = require('./plugins/namesPlugin');

const TradeSchema = new mongoose.Schema({
  name: {
    type: String,
    required: true,
    trim: true,
    minlength: 1,
    maxlength: 50
  },
  // Its place in the list
  order: {
    type: Number,
    default: 0
  },
  addedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    default: null
  }
}, { timestamps: true });

TradeSchema.plugin(softDeletePlugin);

// One trade of a name, among the ones that are not removed
TradeSchema.index({ name: 1 }, { unique: true, partialFilterExpression: { deletedAt: null } });

// Names in other languages
TradeSchema.plugin(namesPlugin);

module.exports = mongoose.model('Trade', TradeSchema);
