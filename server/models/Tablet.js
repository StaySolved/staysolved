// server/models/Tablet.js
// A shared tablet the plant registered (services/tabletService.js): a name, where it
// stands (a line or an area, or nowhere in particular) and the hash of the token its
// browser keeps. A registered tablet shows "tap your name, type your PIN" on its sign-in
// page. It signs nobody in by itself.

const mongoose = require('mongoose');

if (mongoose.models.Tablet) {
  module.exports = mongoose.models.Tablet;
  return;
}

const TabletSchema = new mongoose.Schema({
  name: { type: String, required: [true, 'Say what the tablet is called'], trim: true, maxlength: [100, 'A name cannot exceed 100 characters'] },
  // The line or the area it stands at: the people who work there come first
  place: { type: mongoose.Schema.Types.ObjectId, ref: 'Asset', default: null },
  // Only the hash is kept: a copy of the database cannot pass for a tablet
  tokenHash: { type: String, required: true, unique: true, select: false },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  lastSeenAt: { type: Date, default: null },
  revokedAt: { type: Date, default: null },
  revokedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null }
}, { timestamps: true });

module.exports = mongoose.model('Tablet', TabletSchema);
