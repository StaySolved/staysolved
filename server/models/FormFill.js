// models/FormFill.js
// How long one filling of a form took, from the first thing touched in it to its save
// (services/formService.js). It holds no person: the set-up page says how long a form
// takes, never who is slow. Kept for 90 days.

const mongoose = require('mongoose');

const FormFillSchema = new mongoose.Schema({
  // The form's key in config/forms.js
  form: { type: String, required: true },
  seconds: { type: Number, required: true, min: 1, max: 3600 },
  at: { type: Date, default: Date.now, expires: 90 * 24 * 60 * 60 }
});

FormFillSchema.index({ form: 1, at: -1 });

module.exports = mongoose.model('FormFill', FormFillSchema);
