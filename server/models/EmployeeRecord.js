// server/models/EmployeeRecord.js
// A person's employee record: the answers to the plant's own
// record fields (HrSettings.recordFields). Kept apart from the person, so nothing that reads
// people (the AI, the Claude connector, a token) ever reads it. services/employeeRecordService.js.

const mongoose = require('mongoose');

const EmployeeRecordSchema = new mongoose.Schema({
  person: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
  answers: { type: mongoose.Schema.Types.Mixed, default: [] },
  updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }
}, { timestamps: true });

module.exports = mongoose.model('EmployeeRecord', EmployeeRecordSchema);
