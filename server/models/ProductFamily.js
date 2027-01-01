// server/models/ProductFamily.js
// A family of products: twelve flavours in one bottle, the left and right hand of one part.
// A product can sit in one family (Product.family). What follows a product (its settings,
// the limits of a check) can follow its family instead, so it is written once.

const mongoose = require('mongoose');
const softDeletePlugin = require('./plugins/softDeletePlugin');
const namesPlugin = require('./plugins/namesPlugin');

const ProductFamilySchema = new mongoose.Schema({
  name: {
    type: String,
    required: true,
    trim: true,
    minlength: 1,
    maxlength: 50
  },
  addedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  }
}, { timestamps: true });

ProductFamilySchema.plugin(softDeletePlugin);
// One family of a name, among the ones that are not removed
ProductFamilySchema.index({ name: 1 }, { unique: true, partialFilterExpression: { deletedAt: null } });
// Names in other languages
ProductFamilySchema.plugin(namesPlugin);

module.exports = mongoose.model('ProductFamily', ProductFamilySchema);
