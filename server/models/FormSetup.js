// models/FormSetup.js
// What a plant changed about one of the app's forms (config/forms.js): which of the
// form's own fields it hides or makes needed, and the fields it added. One record per
// form, made the first time the plant changes it. Read and written by
// services/formService.js only.

const mongoose = require('mongoose');
const { FieldSchema } = require('./schemas/field');

const BuiltInSchema = new mongoose.Schema({
  key: { type: String, required: true },
  hidden: { type: Boolean, default: false },
  required: { type: Boolean, default: false }
}, { _id: false });

const FormSetupSchema = new mongoose.Schema({
  // The form's key in config/forms.js
  form: { type: String, required: true, unique: true },
  builtIn: { type: [BuiltInSchema], default: [] },
  // The plant's own fields on this form (services/fieldService.js)
  fields: { type: [FieldSchema], default: [] },
  lastModifiedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }
}, { timestamps: true });

module.exports = mongoose.model('FormSetup', FormSetupSchema);
